/**
 * Renders the real artwork frame by frame and writes real files. It runs its own
 * converter, composer and video element, so the preview is never disturbed.
 */
import GifWorker from '../workers/gifWorker?worker&inline';
import type { GifRequest, GifResponse } from '../workers/gifWorker';
import type { Project } from '../types';
import { baseName } from '../utils/format';
import {
  canEncodeAudio,
  decodeAudioClip,
  encodeAudio,
  type AudioCodecId,
  type EncodedAudio,
  type EncodedPacket,
  type PcmClip,
} from './audioProcessor';
import { buildConvertParams, glyphSetFor } from './conversion';
import type { ConvertParams } from './asciiRenderer';
import type { GlyphSet } from './charsets';
import { Converter } from './converter';
import { activeEffects, EFFECT_BY_ID } from './effectDefs';
import { FrameComposer } from './frameComposer';
import { GifSession, type Dither, type GifOptions } from './gifEncoder';
import { ASPECTS, computeGrid, computeLayout, type Layout } from './layout';
import { sourceSize, type LoadedMedia } from './media';
import { muxMp4 } from './muxers/mp4Muxer';
import { addWebmDuration, muxWebm } from './muxers/webmMuxer';
import type { Timeline } from './overlays';
import { gridToHtml, gridToText } from './textExport';
import { createVideoElement, destroyVideoElement, seekTo, waitForVideoData } from './videoProcessor';

export type VideoFormat = 'mp4' | 'webm';
export type ExportFormat = VideoFormat | 'gif' | 'png' | 'jpg' | 'txt' | 'html';
export type ExportQuality = 'low' | 'medium' | 'high';

export const isAnimated = (format: ExportFormat): boolean =>
  format === 'mp4' || format === 'webm' || format === 'gif';

export interface ExportOptions {
  format: ExportFormat;
  /** Longest side in pixels; ignored when `exact` is set. */
  longSide: number;
  exact: { width: number; height: number } | null;
  fps: number;
  /** Clip length for still images, seconds. */
  duration: number;
  /** Trim range for video, seconds. */
  start: number;
  end: number;
  quality: ExportQuality;
  audio: boolean;
  /** PNG only. */
  transparent: boolean;
  gifColors: 32 | 64 | 128 | 256;
  gifDither: Dither;
  gifLoop: boolean;
  /** Record in real time instead of encoding frame by frame. */
  recorder: boolean;
}

export function defaultExportOptions(): ExportOptions {
  return {
    format: 'png',
    longSide: 1920,
    exact: null,
    fps: 30,
    duration: 6,
    start: 0,
    end: 0,
    quality: 'medium',
    audio: true,
    transparent: false,
    gifColors: 128,
    gifDither: 'none',
    gifLoop: true,
    recorder: false,
  };
}

export interface ExportProgress {
  stage: string;
  /** 0 … 1 */
  fraction: number;
  detail?: string;
  /** The canvas being rendered, for a live thumbnail. */
  canvas?: HTMLCanvasElement;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  format: ExportFormat;
  width: number;
  height: number;
  fps: number | null;
  duration: number | null;
  frames: number;
  codecs: string;
  notes: string[];
}

export interface ExportJob {
  media: LoadedMedia;
  project: Project;
  options: ExportOptions;
  /** What is on screen now; used by single-frame formats. */
  time: number;
  signal: AbortSignal;
  onProgress: (progress: ExportProgress) => void;
}

export interface ExportPlan {
  layout: Layout;
  start: number;
  duration: number;
  frames: number;
  /** Rough size for video and GIF; null otherwise. */
  estimatedBytes: number | null;
  /** Output pixels per character. */
  cellWidth: number;
}

export interface ExportSupport {
  mp4: 'encoder' | 'recorder' | null;
  webm: 'encoder' | 'recorder' | null;
  /** The audio codec the frame-by-frame encoder would put in MP4. */
  mp4Audio: AudioCodecId | null;
  webmAudio: boolean;
}

const MAX_GIF_FRAMES = 900;
const BITS_PER_PIXEL: Record<ExportQuality, number> = { low: 0.08, medium: 0.15, high: 0.26 };

export const bitrateFor = (width: number, height: number, fps: number, quality: ExportQuality): number =>
  Math.round(Math.max(600_000, width * height * fps * BITS_PER_PIXEL[quality]));

const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);

/** Output pixels for a "longest side" choice, keeping the source's shape exactly where possible. */
function outputSize(media: LoadedMedia, project: Project, longSide: number): { width: number; height: number } {
  const size = sourceSize(media);
  const { settings, frame } = project;
  let aspect: number;
  if (frame.aspect !== 'source') {
    aspect = ASPECTS[frame.aspect];
  } else {
    // Rows are whole numbers, so the grid is slightly off the source shape.
    // Stretch that away; keep the grid's shape only when it was changed on purpose.
    const grid = computeGrid(size.width, size.height, settings, frame).aspect;
    const source = size.width / size.height;
    aspect = Math.abs(grid / source - 1) <= 0.03 ? source : grid;
  }
  return aspect >= 1
    ? { width: even(longSide), height: even(longSide / aspect) }
    : { width: even(longSide * aspect), height: even(longSide) };
}

export function planExport(media: LoadedMedia, project: Project, options: ExportOptions): ExportPlan {
  const size = sourceSize(media);
  const target = options.exact ?? outputSize(media, project, options.longSide);
  const layout = computeLayout(size.width, size.height, project.settings, project.frame, target);
  const start = media.video ? options.start : 0;
  const end = media.video ? options.end : options.duration;
  const duration = Math.max(1 / options.fps, end - start);
  const frames = isAnimated(options.format) ? Math.max(1, Math.round(duration * options.fps)) : 1;
  let estimatedBytes: number | null = null;
  if (options.format === 'mp4' || options.format === 'webm') {
    estimatedBytes = (bitrateFor(layout.width, layout.height, options.fps, options.quality) * duration) / 8;
  } else if (options.format === 'gif') {
    estimatedBytes = frames * layout.width * layout.height * 0.3;
  }
  return { layout, start, duration, frames, estimatedBytes, cellWidth: layout.content.w / layout.cols };
}

/* ── capability checks ──────────────────────────────────────────────────── */

/** level_idc, macroblocks per second, macroblocks per frame, kbit/s */
const AVC_LEVELS = [
  [30, 40500, 1620, 10000],
  [31, 108000, 3600, 14000],
  [32, 216000, 5120, 20000],
  [40, 245760, 8192, 20000],
  [42, 522240, 8704, 50000],
  [50, 589824, 22080, 135000],
  [51, 983040, 36864, 240000],
  [52, 2073600, 36864, 240000],
] as const;

function videoConfigs(
  format: VideoFormat,
  width: number,
  height: number,
  fps: number,
  quality: ExportQuality,
): VideoEncoderConfig[] {
  const bitrate = bitrateFor(width, height, fps, quality);
  const base = { width, height, bitrate, framerate: fps, latencyMode: 'quality' as const };
  if (format === 'mp4') {
    const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
    const level =
      AVC_LEVELS.find(([, perSecond, perFrame, kbps]) => blocks <= perFrame && blocks * fps <= perSecond && bitrate <= kbps * 1000) ??
      AVC_LEVELS[AVC_LEVELS.length - 1]!;
    const hex = level[0].toString(16).padStart(2, '0');
    // High, then Main, then Constrained Baseline.
    return ['6400', '4d00', '42e0'].map((profile) => ({
      ...base,
      bitrate: Math.min(bitrate, level[3] * 1000),
      codec: `avc1.${profile}${hex}`,
      avc: { format: 'avc' as const },
    }));
  }
  const pixels = width * height;
  const vp9 = pixels <= 2_228_224 ? (pixels * fps <= 83_558_400 ? '40' : '41') : pixels * fps <= 311_951_360 ? '50' : '51';
  return [
    { ...base, codec: `vp09.00.${vp9}.08` },
    { ...base, codec: 'vp8' },
  ];
}

async function pickVideoConfig(
  format: VideoFormat,
  width: number,
  height: number,
  fps: number,
  quality: ExportQuality,
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  for (const config of videoConfigs(format, width, height, fps, quality)) {
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch {
      // An unknown codec string throws; try the next one.
    }
  }
  return null;
}

export function pickRecorderType(format: VideoFormat, audio: boolean): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
  const types =
    format === 'mp4'
      ? audio
        ? [
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/mp4;codecs=avc1,opus',
            'video/mp4;codecs=avc1.42E01E,opus',
            'video/mp4',
          ]
        : ['video/mp4;codecs=avc1', 'video/mp4;codecs=avc1.42E01E', 'video/mp4']
      : audio
        ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
        : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export async function detectExportSupport(): Promise<ExportSupport> {
  const check = async (format: VideoFormat) =>
    (await pickVideoConfig(format, 1280, 720, 30, 'medium'))
      ? ('encoder' as const)
      : pickRecorderType(format, false)
        ? ('recorder' as const)
        : null;
  const [mp4, webm, aac, opus] = await Promise.all([
    check('mp4'),
    check('webm'),
    canEncodeAudio('aac'),
    canEncodeAudio('opus'),
  ]);
  return { mp4, webm, mp4Audio: aac ? 'aac' : opus ? 'opus' : null, webmAudio: opus };
}

/* ── rendering session ──────────────────────────────────────────────────── */

/** Lets the browser paint and handle input without the throttling timers get. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

class Session {
  readonly canvas = document.createElement('canvas');
  readonly composer = new FrameComposer();
  readonly glyphs: GlyphSet;
  private converter = new Converter();
  private params: ConvertParams;
  private video: HTMLVideoElement | null = null;
  private cached: { index: number; grid: Uint8Array } | null = null;

  constructor(
    readonly media: LoadedMedia,
    readonly project: Project,
    readonly layout: Layout,
  ) {
    this.glyphs = glyphSetFor(project.settings);
    this.params = buildConvertParams(project.settings, layout.cols, layout.rows, this.glyphs);
  }

  async open(): Promise<void> {
    await document.fonts?.ready;
    if (this.media.video) {
      this.video = createVideoElement(this.media.url!);
      await waitForVideoData(this.video);
    }
  }

  /** The character grid for media time `time` (ignored for stills). */
  async grid(time: number): Promise<Uint8Array> {
    const { fps, duration } = this.media.info;
    let index = 0;
    if (this.video) {
      const last = Math.max(0, Math.ceil(duration * fps - 0.001) - 1);
      index = Math.max(0, Math.min(last, Math.floor(time * fps + 0.001)));
    }
    if (this.cached?.index === index) return this.cached.grid;
    if (this.video) await seekTo(this.video, (index + 0.5) / fps);
    const grid = await this.converter.convert(this.video ?? this.media.source, this.layout.crop, this.params);
    this.cached = { index, grid };
    return grid;
  }

  private input(grid: Uint8Array, time: number, timeline: Timeline | null, transparent: boolean) {
    return {
      grid,
      layout: this.layout,
      settings: this.project.settings,
      glyphs: this.glyphs,
      time,
      frame: this.project.frame,
      timeline,
      transparent,
    };
  }

  draw(grid: Uint8Array, time: number, timeline: Timeline | null, transparent = false): void {
    this.composer.compose(this.canvas, this.input(grid, time, timeline, transparent));
  }

  resolve(grid: Uint8Array, time: number): Uint8Array {
    return this.composer.resolveGrid(this.input(grid, time, null, false));
  }

  close(): void {
    this.converter.dispose();
    this.composer.dispose();
    if (this.video) destroyVideoElement(this.video);
    this.video = null;
  }
}

/* ── shared bits ────────────────────────────────────────────────────────── */

function filename(job: ExportJob, extension: string): string {
  const tag = job.project.frame.reels ? 'ascii-reel' : 'ascii';
  return `${baseName(job.media.info.name)}-${tag}.${extension}`;
}

function pixelEffectNames(project: Project): string[] {
  return activeEffects(project.settings.effects)
    .filter((id) => EFFECT_BY_ID[id].stage === 'pixel')
    .map((id) => EFFECT_BY_ID[id].name);
}

function rendererNotes(session: Session): string[] {
  const names = pixelEffectNames(session.project);
  if (session.composer.backend.pixelEffects || !names.length) return [];
  return [`WebGL 2 isn't available, so these effects weren't rendered: ${names.join(', ')}.`];
}

const CODEC_LABELS: [RegExp, string][] = [
  [/^(avc1|avc3|h264)/i, 'H.264'],
  [/^(vp09|vp9)/i, 'VP9'],
  [/^vp8/i, 'VP8'],
  [/^av01/i, 'AV1'],
  [/^(mp4a|aac)/i, 'AAC'],
  [/^opus/i, 'Opus'],
];

const codecLabel = (codec: string) => CODEC_LABELS.find(([re]) => re.test(codec))?.[1] ?? codec;

function copyBytes(source: AllowSharedBufferSource): Uint8Array {
  if (ArrayBuffer.isView(source)) {
    return new Uint8Array(source.buffer, source.byteOffset, source.byteLength).slice();
  }
  return new Uint8Array(source).slice();
}

const sourceHasAudio = (job: ExportJob) => Boolean(job.media.video && job.media.info.hasAudio);

/** Never drops sound quietly: if it can't be kept, the export stops and says so. */
async function audioClip(job: ExportJob, plan: ExportPlan): Promise<PcmClip> {
  try {
    return await decodeAudioClip(job.media.file, plan.start, plan.start + plan.duration);
  } catch (error) {
    throw new Error(
      `Couldn't include the audio: ${(error as Error).message}. Turn off "Include audio" to export a silent video.`,
    );
  }
}

const SILENT_BY_CHOICE = 'Audio was left out because "Include audio" is off.';

/** MP4 is only widely portable with H.264 and AAC, so say when it isn't that. */
function mp4Note(codecs: string): string[] {
  if (codecs === 'H.264' || codecs === 'H.264 + AAC') return [];
  const players = "Chrome, Edge, Firefox and VLC play it; some phone galleries, editors and QuickTime don't.";
  if (codecs === 'H.264 + Opus') {
    return [
      `This browser can't encode AAC, so the audio is Opus inside the MP4. ${players} Export from Chrome or Edge on Windows or macOS if you need AAC.`,
    ];
  }
  return [`This browser could only put ${codecs} inside the MP4. ${players}`];
}

/* ── video: frame by frame ──────────────────────────────────────────────── */

async function encodeVideo(
  job: ExportJob,
  plan: ExportPlan,
  session: Session,
  config: VideoEncoderConfig,
  format: VideoFormat,
): Promise<ExportResult> {
  const { options, signal, onProgress } = job;
  const { fps } = options;
  const { width, height } = plan.layout;
  const notes: string[] = [...rendererNotes(session)];

  let audio: EncodedAudio | null = null;
  if (sourceHasAudio(job) && options.audio) {
    onProgress({ stage: 'Encoding audio', fraction: 0 });
    const clip = await audioClip(job, plan);
    const channels = clip.channels.length;
    let codec: AudioCodecId | null = null;
    if (format === 'mp4' && (await canEncodeAudio('aac', channels))) codec = 'aac';
    else if (await canEncodeAudio('opus', channels)) codec = 'opus';
    if (!codec) {
      throw new Error(
        `This browser can't encode audio for ${format.toUpperCase()}. Turn off "Include audio" to export a silent video.`,
      );
    }
    audio = await encodeAudio(clip, codec, signal);
  } else if (sourceHasAudio(job)) {
    notes.push(SILENT_BY_CHOICE);
  }

  const packets: EncodedPacket[] = [];
  let description: Uint8Array | null = null;
  let colorSpace: VideoColorSpaceInit | null = null;
  let failure: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      packets.push({
        data,
        timestamp: chunk.timestamp,
        duration: chunk.duration ?? Math.round(1e6 / fps),
        key: chunk.type === 'key',
      });
      const decoder = metadata?.decoderConfig;
      if (decoder?.description && !description) description = copyBytes(decoder.description);
      if (decoder?.colorSpace && !colorSpace) {
        const { primaries, transfer, matrix, fullRange } = decoder.colorSpace;
        colorSpace = { primaries, transfer, matrix, fullRange };
      }
    },
    error: (error) => (failure = error),
  });

  const drain = () =>
    new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        encoder.removeEventListener('dequeue', done);
        resolve();
      };
      const timer = setTimeout(done, 100);
      encoder.addEventListener('dequeue', done);
    });

  try {
    encoder.configure(config);
    const keyEvery = Math.max(1, Math.round(fps * 2));
    for (let i = 0; i < plan.frames; i++) {
      signal.throwIfAborted();
      if (failure) throw failure;
      const time = plan.start + i / fps;
      const grid = await session.grid(time);
      session.draw(grid, time, { time: i / fps, duration: plan.duration });
      const timestamp = Math.round((i * 1e6) / fps);
      const frame = new VideoFrame(session.canvas, {
        timestamp,
        duration: Math.round(((i + 1) * 1e6) / fps) - timestamp,
        alpha: 'discard',
      });
      encoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 6 && !failure) await drain();
      onProgress({
        stage: 'Rendering frames',
        fraction: ((i + 1) / plan.frames) * 0.96,
        detail: `${i + 1} of ${plan.frames}`,
        canvas: session.canvas,
      });
      await breathe();
    }
    await encoder.flush();
    if (failure) throw failure;
  } catch (error) {
    if (failure) {
      throw new Error(`The video encoder failed: ${(failure as Error).message}. Try a smaller size or the other format.`);
    }
    throw error;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  signal.throwIfAborted();
  onProgress({ stage: 'Writing the file', fraction: 0.98 });
  await breathe();

  let blob: Blob;
  if (format === 'mp4') {
    if (!description) throw new Error('The encoder gave no H.264 configuration, so no MP4 could be written.');
    blob = muxMp4({ width, height, description, colorSpace, packets }, audio);
  } else {
    const codec = config.codec.startsWith('vp09') ? 'V_VP9' : 'V_VP8';
    blob = muxWebm({ width, height, codec, fps, colorSpace, packets }, audio);
  }
  const codecs = [codecLabel(config.codec), audio ? codecLabel(audio.codec) : null].filter(Boolean).join(' + ');
  if (format === 'mp4') notes.push(...mp4Note(codecs));
  return {
    blob,
    filename: filename(job, format),
    format,
    width,
    height,
    fps,
    duration: plan.frames / fps,
    frames: plan.frames,
    codecs,
    notes,
  };
}

/* ── video: real-time recording ─────────────────────────────────────────── */

async function recordVideo(
  job: ExportJob,
  plan: ExportPlan,
  session: Session,
  format: VideoFormat,
): Promise<ExportResult> {
  const { options, signal, onProgress } = job;
  const { fps } = options;
  const { width, height } = plan.layout;
  const withAudio = sourceHasAudio(job) && options.audio;
  const mimeType = pickRecorderType(format, withAudio);
  if (!mimeType) {
    throw new Error(
      `This browser can't create ${format.toUpperCase()} files. Try ${format === 'mp4' ? 'WebM or GIF' : 'MP4 or GIF'}, or a current version of Chrome or Edge.`,
    );
  }
  const notes: string[] = [
    "Recorded in real time with the browser's media recorder.",
    ...rendererNotes(session),
  ];
  if (sourceHasAudio(job) && !options.audio) notes.push(SILENT_BY_CHOICE);

  // Convert everything first so that recording only has to draw.
  const grids: Uint8Array[] = [];
  for (let i = 0; i < plan.frames; i++) {
    signal.throwIfAborted();
    grids.push(await session.grid(plan.start + i / fps));
    onProgress({ stage: 'Converting frames', fraction: ((i + 1) / plan.frames) * 0.4 });
    await breathe();
  }

  let context: AudioContext | null = null;
  let source: AudioBufferSourceNode | null = null;
  let audioTracks: MediaStreamTrack[] = [];
  if (withAudio) {
    const clip = await audioClip(job, plan);
    context = new AudioContext({ sampleRate: 48000 });
    const buffer = context.createBuffer(clip.channels.length, clip.frames, 48000);
    clip.channels.forEach((plane, i) => buffer.copyToChannel(plane as Float32Array<ArrayBuffer>, i));
    source = context.createBufferSource();
    source.buffer = buffer;
    const destination = context.createMediaStreamDestination();
    source.connect(destination);
    audioTracks = destination.stream.getAudioTracks();
  }

  const draw = (i: number) =>
    session.draw(grids[i]!, plan.start + i / fps, { time: i / fps, duration: plan.duration });
  session.composer.backend.reset();
  draw(0);

  let stream = session.canvas.captureStream(0);
  let track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  const manual = typeof track.requestFrame === 'function';
  if (!manual) {
    track.stop();
    stream = session.canvas.captureStream(fps);
    track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  }
  for (const t of audioTracks) stream.addTrack(t);

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: bitrateFor(width, height, fps, options.quality),
    audioBitsPerSecond: 160_000,
  });
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('The media recorder failed. Try a smaller size.'));
  });
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  let dropped = 0;
  try {
    await context?.resume();
    recorder.start(500);
    source?.start();
    const began = performance.now();
    let drawn = -1;
    for (;;) {
      signal.throwIfAborted();
      const elapsed = (performance.now() - began) / 1000;
      if (elapsed >= plan.duration) break;
      const i = Math.min(plan.frames - 1, Math.floor(elapsed * fps));
      if (i !== drawn) {
        dropped += Math.max(0, i - drawn - 1);
        drawn = i;
        draw(i);
        if (manual) track.requestFrame();
        onProgress({
          stage: 'Recording, keep this tab in front',
          fraction: 0.4 + (elapsed / plan.duration) * 0.57,
          detail: `${i + 1} of ${plan.frames}`,
          canvas: session.canvas,
        });
      }
      await wait(Math.max(2, ((drawn + 1) / fps - (performance.now() - began) / 1000) * 1000));
    }
    if (manual) track.requestFrame();
    recorder.stop();
    await stopped;
  } finally {
    if (recorder.state !== 'inactive') recorder.stop();
    for (const t of stream.getTracks()) t.stop();
    void context?.close();
  }
  signal.throwIfAborted();
  if (!chunks.length) throw new Error('The recorder returned no data.');
  if (dropped > plan.frames * 0.02) {
    notes.push(`${dropped} frames were skipped to keep up. A smaller size or lower frame rate will fix that.`);
  }

  const actual = recorder.mimeType || mimeType;
  let blob = new Blob(chunks, { type: actual.split(';')[0] });
  if (format === 'webm') blob = await addWebmDuration(blob, plan.duration);
  const codecs =
    /codecs="?([^";]+)/
      .exec(actual)?.[1]
      ?.split(',')
      .map((c) => codecLabel(c.trim()))
      .join(' + ') ?? format.toUpperCase();
  if (format === 'mp4') notes.push(...mp4Note(codecs));
  return {
    blob,
    filename: filename(job, format),
    format,
    width,
    height,
    fps,
    duration: plan.duration,
    frames: plan.frames - dropped,
    codecs,
    notes,
  };
}

/* ── GIF ────────────────────────────────────────────────────────────────── */

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

interface GifPipe {
  sample(rgba: Uint8Array): Promise<void>;
  frame(rgba: Uint8Array, delay: number): Promise<void>;
  finish(): Promise<Uint8Array>;
  dispose(): void;
}

async function gifPipe(options: GifOptions): Promise<GifPipe> {
  let seq = 0;
  const pending = new Map<number, { resolve: (r: GifResponse) => void; reject: (e: Error) => void }>();
  try {
    const worker = new GifWorker();
    worker.onmessage = (e: MessageEvent<GifResponse>) => {
      pending.get(e.data.id)?.resolve(e.data);
      pending.delete(e.data.id);
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new Error('The GIF worker stopped.'));
      pending.clear();
    };
    const send = async (message: WithoutId<GifRequest>, transfer: Transferable[] = []) => {
      const id = ++seq;
      const reply = await new Promise<GifResponse>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ ...message, id }, transfer);
      });
      if (!reply.ok) throw new Error(reply.error);
      return reply.bytes;
    };
    await Promise.race([
      send({ type: 'init', options }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
    ]);
    return {
      sample: async (rgba) => void (await send({ type: 'sample', rgba }, [rgba.buffer as ArrayBuffer])),
      frame: async (rgba, delay) => void (await send({ type: 'frame', rgba, delay }, [rgba.buffer as ArrayBuffer])),
      finish: async () => (await send({ type: 'finish' }))!,
      dispose: () => worker.terminate(),
    };
  } catch {
    // No workers here: encode on the main thread, yielding between frames.
    const session = new GifSession(options);
    return {
      sample: async (rgba) => session.sample(rgba),
      frame: async (rgba, delay) => {
        session.frame(rgba, delay);
        await breathe();
      },
      finish: async () => session.finish(),
      dispose: () => undefined,
    };
  }
}

async function encodeGif(job: ExportJob, plan: ExportPlan, session: Session): Promise<ExportResult> {
  const { options, signal, onProgress } = job;
  const { fps } = options;
  const { width, height } = plan.layout;
  if (plan.frames > MAX_GIF_FRAMES) {
    throw new Error(
      `That's ${plan.frames} frames, which makes an enormous GIF. Keep it under ${Math.floor(MAX_GIF_FRAMES / fps)} seconds at ${fps} fps, or export MP4 or WebM.`,
    );
  }
  const ctx = session.canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is not available.');
  const pipe = await gifPipe({
    width,
    height,
    colors: options.gifColors,
    dither: options.gifDither,
    loop: options.gifLoop,
  });
  const read = () => new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
  const render = async (i: number) => {
    const time = plan.start + i / fps;
    session.draw(await session.grid(time), time, { time: i / fps, duration: plan.duration });
  };
  try {
    const samples = Math.min(8, plan.frames);
    for (let k = 0; k < samples; k++) {
      signal.throwIfAborted();
      await render(Math.floor(((k + 0.5) * plan.frames) / samples));
      await pipe.sample(read());
      onProgress({ stage: 'Choosing colors', fraction: ((k + 1) / samples) * 0.1 });
    }
    session.composer.backend.reset();
    for (let i = 0; i < plan.frames; i++) {
      signal.throwIfAborted();
      await render(i);
      // Delays are whole hundredths, so carry the remainder to avoid drift.
      const delay = Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps);
      await pipe.frame(read(), delay);
      onProgress({
        stage: 'Encoding GIF',
        fraction: 0.1 + ((i + 1) / plan.frames) * 0.89,
        detail: `${i + 1} of ${plan.frames}`,
        canvas: session.canvas,
      });
    }
    const bytes = await pipe.finish();
    const notes = [...rendererNotes(session)];
    if (sourceHasAudio(job)) notes.push("GIF files can't carry sound, so the audio isn't included.");
    return {
      blob: new Blob([bytes as BlobPart], { type: 'image/gif' }),
      filename: filename(job, 'gif'),
      format: 'gif',
      width,
      height,
      fps,
      duration: plan.frames / fps,
      frames: plan.frames,
      codecs: `GIF, ${options.gifColors} colors`,
      notes,
    };
  } finally {
    pipe.dispose();
  }
}

/* ── single frames ──────────────────────────────────────────────────────── */

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The browser could not encode the image. Try a smaller size.'))),
      type,
      quality,
    );
  });
}

async function exportFrame(job: ExportJob, plan: ExportPlan, session: Session): Promise<ExportResult> {
  const { options, onProgress, project, media } = job;
  const format = options.format as 'png' | 'jpg' | 'txt' | 'html';
  const time = Math.max(0, job.time);
  const timeline = { time: Math.max(0, time - plan.start), duration: plan.duration };
  onProgress({ stage: 'Rendering', fraction: 0.2 });
  const grid = await session.grid(time);
  job.signal.throwIfAborted();
  const { layout } = plan;
  const base = { format, fps: null, duration: null, frames: 1 };

  if (format === 'txt' || format === 'html') {
    const cells = session.resolve(grid, time);
    const text =
      format === 'txt'
        ? gridToText(cells, layout.cols, layout.rows, session.glyphs)
        : gridToHtml(cells, layout.cols, layout.rows, session.glyphs, project.settings, baseName(media.info.name));
    const skipped = pixelEffectNames(project);
    return {
      ...base,
      blob: new Blob([text], { type: format === 'txt' ? 'text/plain' : 'text/html' }),
      filename: filename(job, format),
      width: layout.cols,
      height: layout.rows,
      codecs: format === 'txt' ? 'Plain text' : 'HTML with colored characters',
      notes: skipped.length ? [`Shader effects can't be written as text and were left out: ${skipped.join(', ')}.`] : [],
    };
  }

  session.draw(grid, time, timeline, format === 'png' && options.transparent);
  const quality = { low: 0.8, medium: 0.9, high: 0.95 }[options.quality];
  const blob = await toBlob(session.canvas, format === 'png' ? 'image/png' : 'image/jpeg', quality);
  return {
    ...base,
    blob,
    filename: filename(job, format),
    width: layout.width,
    height: layout.height,
    codecs: format === 'png' ? 'PNG' : 'JPEG',
    notes: rendererNotes(session),
  };
}

/* ── entry point ────────────────────────────────────────────────────────── */

export async function runExport(job: ExportJob): Promise<ExportResult> {
  const { media, project, options, signal, onProgress } = job;
  signal.throwIfAborted();
  const plan = planExport(media, project, options);
  const session = new Session(media, project, plan.layout);
  try {
    onProgress({ stage: 'Preparing', fraction: 0 });
    await session.open();
    signal.throwIfAborted();
    let result: ExportResult;
    if (options.format === 'mp4' || options.format === 'webm') {
      const { width, height } = plan.layout;
      const config = options.recorder
        ? null
        : await pickVideoConfig(options.format, width, height, options.fps, options.quality);
      if (config) result = await encodeVideo(job, plan, session, config, options.format);
      else if (pickRecorderType(options.format, false)) {
        result = await recordVideo(job, plan, session, options.format);
      } else {
        throw new Error(
          `This browser can't create ${options.format.toUpperCase()} at ${width} × ${height}. Try a smaller size, the other video format, or GIF.`,
        );
      }
    } else if (options.format === 'gif') {
      result = await encodeGif(job, plan, session);
    } else {
      result = await exportFrame(job, plan, session);
    }
    onProgress({ stage: 'Done', fraction: 1 });
    return result;
  } finally {
    session.close();
  }
}
