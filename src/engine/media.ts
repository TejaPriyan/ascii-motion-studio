/** Turns a chosen file into something the engine can draw. Nothing leaves the browser. */
import type { MediaInfo, MediaKind } from '../types';
import { codecName, probeContainer } from '../utils/containerProbe';
import { extensionOf, LIMITS } from '../utils/fileUtils';
import { formatBytes } from '../utils/format';
import {
  createVideoElement,
  destroyVideoElement,
  measureFps,
  resolveDuration,
  seekTo,
  waitForVideoData,
} from './videoProcessor';

export interface LoadedMedia {
  info: MediaInfo;
  /** What the converter samples: a bitmap for stills, the video element for video. */
  source: CanvasImageSource;
  video: HTMLVideoElement | null;
  url: string | null;
  file: Blob;
}

export type LoadProgress = (stage: string, fraction: number) => void;

const MAX_WORKING_SIDE = 2600;
let counter = 0;

function thumbnail(source: CanvasImageSource, width: number, height: number): string {
  const scale = 180 / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function readWithProgress(file: Blob, onProgress: (f: number) => void): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("Couldn't read the file from disk."));
    reader.readAsArrayBuffer(file);
  });
}

export async function loadImage(
  file: Blob,
  name: string,
  progress: LoadProgress,
  isDemo = false,
): Promise<LoadedMedia> {
  progress('Reading file', 0.05);
  const buffer = await readWithProgress(file, (f) => progress('Reading file', 0.05 + f * 0.4));
  progress('Decoding image', 0.5);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([buffer], { type: file.type }));
  } catch {
    throw new Error(
      `Couldn't decode "${name}". The file may be damaged, or its contents don't match its extension.`,
    );
  }
  const { width, height } = bitmap;
  if (width * height > LIMITS.imagePixels) {
    bitmap.close();
    throw new Error(
      `"${name}" is ${width} × ${height}. Images above ${LIMITS.imagePixels / 1e6} megapixels can exhaust browser memory.`,
    );
  }
  const warnings: string[] = [];
  const longest = Math.max(width, height);
  if (longest > MAX_WORKING_SIDE) {
    progress('Preparing a working copy', 0.75);
    const scale = MAX_WORKING_SIDE / longest;
    const smaller = await createImageBitmap(bitmap, {
      resizeWidth: Math.round(width * scale),
      resizeHeight: Math.round(height * scale),
      resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = smaller;
  }
  progress('Converting to ASCII', 0.9);
  return {
    info: {
      id: `m${Date.now()}-${++counter}`,
      kind: 'image',
      name,
      size: file.size,
      width,
      height,
      duration: 0,
      fps: 0,
      fpsSource: 'none',
      hasAudio: false,
      codec: extensionOf(name).toUpperCase(),
      isDemo,
      thumbnail: thumbnail(bitmap, bitmap.width, bitmap.height),
      warnings,
    },
    source: bitmap,
    video: null,
    url: null,
    file,
  };
}

export async function loadVideo(
  file: Blob,
  name: string,
  progress: LoadProgress,
  isDemo = false,
): Promise<LoadedMedia> {
  progress('Inspecting container', 0.08);
  const probe = await probeContainer(file);
  const codec = codecName(probe.videoCodec);
  // QuickTime and MP4 share a layout; browsers only accept the MP4 label.
  const playable = extensionOf(name) === 'mov' || file.type === 'video/quicktime'
    ? new Blob([file], { type: 'video/mp4' })
    : file;
  const url = URL.createObjectURL(playable);
  const video = createVideoElement(url);
  const fail = (message: string): never => {
    destroyVideoElement(video);
    URL.revokeObjectURL(url);
    throw new Error(message);
  };
  const undecodable = `Your browser can't decode "${name}"${codec ? ` (video codec: ${codec})` : ''}. Convert it to H.264 MP4 or VP9 WEBM and try again.`;

  progress('Loading video', 0.3);
  try {
    await waitForVideoData(video);
  } catch {
    fail(undecodable);
  }
  if (!video.videoWidth || !video.videoHeight) fail(undecodable);

  progress('Reading timing', 0.6);
  const duration = await resolveDuration(video);
  if (!(duration > 0)) fail(`"${name}" has no playable frames.`);

  let fps = probe.fps;
  let fpsSource: MediaInfo['fpsSource'] = 'container';
  if (!fps) {
    progress('Measuring frame rate', 0.7);
    fps = await measureFps(video);
    fpsSource = 'measured';
  }
  if (!fps) {
    fps = 30;
    fpsSource = 'assumed';
  }
  // Container timebases give values like 23.999999808; show and seek with 24.
  fps = Math.round(fps * 1000) / 1000;

  progress('Extracting first frame', 0.82);
  await seekTo(video, Math.min(0.4, duration * 0.1)).catch(() => undefined);
  const thumb = thumbnail(video, video.videoWidth, video.videoHeight);
  await seekTo(video, 0).catch(() => undefined);

  const legacy = video as HTMLVideoElement & {
    mozHasAudio?: boolean;
    audioTracks?: { length: number };
    webkitAudioDecodedByteCount?: number;
  };
  const hasAudio =
    probe.hasAudio ??
    Boolean(legacy.mozHasAudio || legacy.audioTracks?.length || legacy.webkitAudioDecodedByteCount);

  const warnings: string[] = [];
  if (file.size > LIMITS.warnVideoBytes) warnings.push(`Large file (${formatBytes(file.size)}).`);
  if (duration > LIMITS.warnVideoSeconds) {
    warnings.push(`Long clip (${Math.round(duration / 60)} min): export will take a while and use a lot of memory.`);
  }
  if (video.videoWidth * video.videoHeight > LIMITS.warnVideoPixels) {
    warnings.push(`High resolution (${video.videoWidth} × ${video.videoHeight}) slows live preview.`);
  }

  progress('Converting to ASCII', 0.92);
  return {
    info: {
      id: `m${Date.now()}-${++counter}`,
      kind: 'video',
      name,
      size: file.size,
      width: video.videoWidth,
      height: video.videoHeight,
      duration,
      fps,
      fpsSource,
      hasAudio,
      codec: codec || extensionOf(name).toUpperCase(),
      isDemo,
      thumbnail: thumb,
      warnings,
    },
    source: video,
    video,
    url,
    file,
  };
}

export function loadMedia(
  file: Blob,
  name: string,
  kind: MediaKind,
  progress: LoadProgress,
  isDemo = false,
): Promise<LoadedMedia> {
  return kind === 'image'
    ? loadImage(file, name, progress, isDemo)
    : loadVideo(file, name, progress, isDemo);
}

/** Pixel size of the drawable (an image's working copy can be smaller than the file). */
export function sourceSize(media: LoadedMedia): { width: number; height: number } {
  if (media.video) return { width: media.video.videoWidth, height: media.video.videoHeight };
  const bitmap = media.source as ImageBitmap | HTMLCanvasElement;
  return { width: bitmap.width, height: bitmap.height };
}

export function releaseMedia(media: LoadedMedia): void {
  if (media.video) destroyVideoElement(media.video);
  if (media.url) URL.revokeObjectURL(media.url);
  if (typeof ImageBitmap !== 'undefined' && media.source instanceof ImageBitmap) media.source.close();
}
