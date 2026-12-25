/**
 * The live loop. Converts only when the source frame or conversion settings change,
 * redraws only when something visible changes, and never queues more than one
 * conversion at a time.
 */
import type { Project } from '../types';
import { buildConvertParams, glyphSetFor } from './conversion';
import type { GlyphSet } from './charsets';
import { Converter, type ConverterMode } from './converter';
import { activeEffects } from './effectDefs';
import { FrameCache } from './frameCache';
import { FrameComposer } from './frameComposer';
import { ASPECTS, computeGrid, computeLayout, type Layout } from './layout';
import { sourceSize, type LoadedMedia } from './media';
import type { Transport } from './transport';
import { createVideoElement, destroyVideoElement, seekTo, waitForVideoData } from './videoProcessor';

export interface PreviewStats {
  cols: number;
  rows: number;
  width: number;
  height: number;
  convertMs: number;
  renderMs: number;
  fps: number;
  /** True while frames are being produced continuously (a playing clip, or a still with moving effects). */
  animating: boolean;
  mode: ConverterMode;
  pixelEffects: boolean;
  /** The chosen column count when the preview is running below it. */
  reducedFrom: number | null;
  cachedFrames: number;
}

export interface PreviewOptions {
  /** CSS pixels available for the artwork. */
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  zoom: number;
  transparent: boolean;
  wantsOriginal: boolean;
  adaptive: boolean;
}

interface GridState {
  grid: Uint8Array;
  layout: Layout;
  glyphs: GlyphSet;
  signature: string;
  stamp: number;
  /** Media time of the frame (0 for stills). */
  time: number;
}

const COLUMN_CAPS = { low: 96, medium: 150, high: Infinity, auto: 220 };
const SIZE_CAPS = { low: 640, medium: 1100, high: 2200, auto: 1600 };

export class PreviewController {
  readonly cache = new FrameCache();
  private converter = new Converter();
  private composer = new FrameComposer();
  private canvas: HTMLCanvasElement | null = null;
  private originalCanvas: HTMLCanvasElement | null = null;
  private originalBuffer = document.createElement('canvas');
  private media: LoadedMedia | null = null;
  private transport: Transport | null = null;
  private project: Project;
  private options: PreviewOptions = {
    viewportWidth: 800,
    viewportHeight: 600,
    dpr: 1,
    zoom: 1,
    transparent: false,
    wantsOriginal: false,
    adaptive: true,
  };
  private current: GridState | null = null;
  private converting = false;
  private generation = 0;
  private dirty = true;
  private failedKey = '';
  private raf = 0;
  private videoStamp = 0;
  private videoTime = 0;
  private videoFrame = 0;
  private lastFrameCallback = 0;
  private lastPolled = -1;
  private unwatch: (() => void) | null = null;
  private lastRenderTime = Number.NaN;
  private convertMs = 0;
  private renderMs = 0;
  private renders = 0;
  private fps = 0;
  private statsAt = performance.now();
  private adaptiveScale = 1;
  private adaptiveAt = 0;
  private cacheLocked = false;
  private disposed = false;

  onStats: ((stats: PreviewStats) => void) | null = null;
  onError: ((message: string) => void) | null = null;

  constructor(project: Project) {
    this.project = project;
    this.raf = requestAnimationFrame(this.loop);
  }

  get pixelEffects(): boolean {
    return this.composer.backend.pixelEffects;
  }

  setCanvases(canvas: HTMLCanvasElement | null, original: HTMLCanvasElement | null): void {
    this.canvas = canvas;
    this.originalCanvas = original;
    this.invalidate();
  }

  setProject(project: Project): void {
    if (project === this.project) return;
    this.project = project;
    this.dirty = true;
    this.failedKey = '';
  }

  setOptions(patch: Partial<PreviewOptions>): void {
    const next = { ...this.options, ...patch };
    const originalTurnedOn = next.wantsOriginal && !this.options.wantsOriginal;
    this.options = next;
    this.dirty = true;
    if (originalTurnedOn) this.invalidate();
  }

  setMedia(media: LoadedMedia | null, transport: Transport | null): void {
    this.unwatch?.();
    this.unwatch = null;
    this.generation++;
    this.media = media;
    this.transport = transport;
    this.current = null;
    this.converting = false;
    this.failedKey = '';
    this.adaptiveScale = 1;
    this.cacheLocked = false;
    this.cache.clear();
    this.composer.backend.reset();
    this.lastRenderTime = Number.NaN;
    if (media?.video) this.unwatch = this.watch(media.video);
    this.dirty = true;
  }

  /** Force a fresh conversion on the next tick. */
  invalidate(): void {
    this.current = this.current ? { ...this.current, signature: '' } : null;
    this.failedKey = '';
    this.dirty = true;
  }

  private watch(video: HTMLVideoElement): () => void {
    let alive = true;
    const fps = () => this.transport?.fps ?? 30;
    const onFrame = (_: number, meta: VideoFrameCallbackMetadata) => {
      if (!alive) return;
      this.videoTime = meta.mediaTime;
      this.videoFrame = Math.floor(meta.mediaTime * fps() + 0.25);
      this.videoStamp++;
      this.lastFrameCallback = performance.now();
      video.requestVideoFrameCallback(onFrame);
    };
    const onSeeked = () => {
      this.videoTime = video.currentTime;
      this.videoFrame = Math.floor(video.currentTime * fps() + 0.001);
      this.videoStamp++;
    };
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(onFrame);
    video.addEventListener('seeked', onSeeked);
    video.addEventListener('loadeddata', onSeeked);
    onSeeked();
    return () => {
      alive = false;
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('loadeddata', onSeeked);
    };
  }

  private previewColumns(): { cols: number; reduced: boolean } {
    const { settings } = this.project;
    const capped = Math.min(settings.columns, COLUMN_CAPS[settings.quality]);
    const cols = this.adaptiveScale < 1 ? Math.max(60, Math.round(capped * this.adaptiveScale)) : capped;
    return { cols, reduced: cols < settings.columns };
  }

  private outputSize(aspect: number): number {
    const { viewportWidth, viewportHeight, dpr, zoom } = this.options;
    const vw = Math.max(160, viewportWidth);
    const vh = Math.max(160, viewportHeight);
    const width = aspect > vw / vh ? vw : vh * aspect;
    const long = Math.max(width, width / aspect) * Math.min(2, dpr) * Math.max(1, zoom);
    const quality = this.project.settings.quality;
    const playing = Boolean(this.media?.video && this.transport?.snapshot.playing);
    const cap = quality === 'auto' && playing ? 1200 : SIZE_CAPS[quality];
    return Math.round(Math.max(240, Math.min(cap, long)));
  }

  private layoutFor(columns: number): Layout | null {
    if (!this.media) return null;
    const { width, height } = sourceSize(this.media);
    const { settings, frame } = this.project;
    const grid = computeGrid(width, height, settings, frame, columns);
    const aspect = frame.aspect === 'source' ? grid.aspect : ASPECTS[frame.aspect];
    return computeLayout(width, height, settings, frame, { longSide: this.outputSize(aspect), snap: true }, columns);
  }

  private plan() {
    const { cols } = this.previewColumns();
    const layout = this.layoutFor(cols);
    if (!layout) return null;
    const glyphs = glyphSetFor(this.project.settings);
    const params = buildConvertParams(this.project.settings, layout.cols, layout.rows, glyphs);
    const signature = JSON.stringify([this.media!.info.id, layout.crop, params, glyphs.key]);
    return { layout, glyphs, params, signature };
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const { media, transport } = this;
    if (!media || !transport) return;
    transport.tick(now);
    if (!this.canvas) return;

    try {
      const video = media.video;
      if (video) {
        const playing = !video.paused;
        const stale = now - this.lastFrameCallback > 250;
        if (playing && stale && video.currentTime !== this.lastPolled) {
          // No frame callbacks in this browser: poll the clock instead.
          this.lastPolled = video.currentTime;
          this.videoTime = video.currentTime;
          this.videoFrame = Math.floor(video.currentTime * transport.fps + 0.001);
          this.videoStamp++;
        }
      }

      const plan = this.plan();
      if (!plan) return;
      const stamp = video ? this.videoStamp : 0;
      const current = this.current;
      const key = `${plan.signature}#${stamp}`;
      if (
        !this.converting &&
        key !== this.failedKey &&
        (!current || current.signature !== plan.signature || current.stamp !== stamp) &&
        (!video || video.readyState >= 2)
      ) {
        void this.convert(plan, stamp, key);
      }

      if (this.current) this.maybeRender();
      this.report(now);
      this.adapt(now);
    } catch (error) {
      this.onError?.(`Preview failed: ${(error as Error).message}`);
      cancelAnimationFrame(this.raf);
    }
  };

  private async convert(plan: NonNullable<ReturnType<PreviewController['plan']>>, stamp: number, key: string) {
    const media = this.media!;
    const generation = this.generation;
    this.converting = true;
    const started = performance.now();
    const time = media.video ? this.videoTime : 0;
    const frame = this.videoFrame;
    try {
      let grid: Uint8Array | undefined;
      if (media.video) {
        this.cache.use(plan.signature);
        grid = this.cache.get(frame);
      }
      if (this.options.wantsOriginal) this.snapshotOriginal(plan.layout);
      if (!grid) {
        grid = await this.converter.convert(media.source, plan.layout.crop, plan.params);
        if (generation !== this.generation) return;
        if (media.video) {
          this.cache.use(plan.signature);
          this.cache.set(frame, grid);
        }
        const took = performance.now() - started;
        this.convertMs = this.convertMs ? this.convertMs * 0.8 + took * 0.2 : took;
      }
      this.current = { grid, layout: plan.layout, glyphs: plan.glyphs, signature: plan.signature, stamp, time };
      if (this.options.wantsOriginal) this.presentOriginal();
      this.dirty = true;
    } catch (error) {
      if (generation === this.generation) {
        this.failedKey = key;
        this.onError?.(`Couldn't convert this frame: ${(error as Error).message}`);
      }
    } finally {
      if (generation === this.generation) this.converting = false;
    }
  }

  private snapshotOriginal(layout: Layout): void {
    const buffer = this.originalBuffer;
    if (buffer.width !== layout.width) buffer.width = layout.width;
    if (buffer.height !== layout.height) buffer.height = layout.height;
    const ctx = buffer.getContext('2d');
    if (!ctx || !this.media) return;
    ctx.fillStyle = this.project.settings.background;
    ctx.fillRect(0, 0, layout.width, layout.height);
    ctx.imageSmoothingQuality = 'high';
    const { crop, content } = layout;
    ctx.drawImage(this.media.source, crop.x, crop.y, crop.w, crop.h, content.x, content.y, content.w, content.h);
  }

  private presentOriginal(): void {
    const target = this.originalCanvas;
    if (!target) return;
    if (target.width !== this.originalBuffer.width) target.width = this.originalBuffer.width;
    if (target.height !== this.originalBuffer.height) target.height = this.originalBuffer.height;
    target.getContext('2d')?.drawImage(this.originalBuffer, 0, 0);
  }

  private maybeRender(): void {
    const { media, transport, current, canvas } = this;
    if (!media || !transport || !current || !canvas) return;
    const { settings, frame } = this.project;
    const { start, end } = transport.snapshot;
    const time = media.video ? current.time : transport.time;
    const timed =
      activeEffects(settings.effects).length > 0 || frame.intro || frame.outro || frame.progressBar;
    if (!this.dirty && !(timed && time !== this.lastRenderTime)) return;

    // Follow viewport changes at once, even before the next conversion lands.
    const fresh = this.layoutFor(current.layout.cols);
    const layout = fresh && fresh.rows === current.layout.rows ? fresh : current.layout;
    const started = performance.now();
    this.composer.compose(canvas, {
      grid: current.grid,
      layout,
      settings,
      glyphs: current.glyphs,
      time,
      frame,
      timeline: { time: Math.max(0, time - start), duration: Math.max(0, end - start) },
      transparent: this.options.transparent,
    });
    const took = performance.now() - started;
    this.renderMs = this.renderMs ? this.renderMs * 0.8 + took * 0.2 : took;
    this.dirty = false;
    this.lastRenderTime = time;
    this.renders++;
    canvas.dataset.ready = media.info.id;
  }

  private report(now: number): void {
    const elapsed = now - this.statsAt;
    if (elapsed < 500) return;
    this.fps = (this.renders * 1000) / elapsed;
    this.renders = 0;
    this.statsAt = now;
    const current = this.current;
    if (!current || !this.canvas) return;
    const { reduced } = this.previewColumns();
    const { settings, frame } = this.project;
    const timed = activeEffects(settings.effects).length > 0 || frame.intro || frame.outro || frame.progressBar;
    const playing = Boolean(this.transport?.snapshot.playing);
    this.onStats?.({
      cols: current.layout.cols,
      rows: current.layout.rows,
      width: this.canvas.width,
      height: this.canvas.height,
      convertMs: this.convertMs,
      renderMs: this.renderMs,
      fps: this.fps,
      animating: playing && (Boolean(this.media?.video) || timed),
      mode: this.converter.mode,
      pixelEffects: this.pixelEffects,
      reducedFrom: reduced ? this.project.settings.columns : null,
      cachedFrames: this.cache.size,
    });
  }

  /** Lower the preview width while playback can't keep up; restore it when paused. */
  private adapt(now: number): void {
    const { media, transport } = this;
    if (!media?.video || !transport) return;
    const playing = transport.snapshot.playing;
    if (!playing || !this.options.adaptive || this.cacheLocked) {
      if (this.adaptiveScale !== 1) {
        this.adaptiveScale = 1;
        this.dirty = true;
      }
      this.adaptiveAt = now;
      return;
    }
    if (now - this.adaptiveAt < 1500) return;
    this.adaptiveAt = now;
    const budget = 1000 / Math.min(30, transport.fps);
    const cost = this.convertMs + this.renderMs;
    if (cost > budget * 1.35 && this.adaptiveScale > 0.45) this.adaptiveScale *= 0.8;
  }

  /** Convert a stretch of the video ahead of time so playback draws from memory. */
  async prerender(
    onProgress: (done: number, total: number) => void,
    signal: AbortSignal,
  ): Promise<{ cached: number; total: number; stoppedByMemory: boolean }> {
    const { media, transport } = this;
    if (!media?.video || !media.url || !transport) throw new Error('Load a video first.');
    this.adaptiveScale = 1;
    this.cacheLocked = true;
    const plan = this.plan();
    if (!plan) throw new Error('Nothing to convert yet.');
    const { start, end } = transport.snapshot;
    const fps = transport.fps;
    const first = Math.floor(start * fps + 0.001);
    const last = Math.max(first, Math.ceil(end * fps - 0.001) - 1);
    const total = last - first + 1;
    const bytesPerFrame = plan.layout.cols * plan.layout.rows * 4;
    const capacity = Math.floor(this.cache.maxBytes / bytesPerFrame);
    const video = createVideoElement(media.url);
    let done = 0;
    try {
      await waitForVideoData(video);
      this.cache.use(plan.signature);
      for (let i = first; i <= last && done < capacity; i++) {
        signal.throwIfAborted();
        if (this.media !== media) throw new Error('The media changed.');
        if (this.plan()?.signature !== plan.signature) {
          throw new Error('Settings changed while caching. Run it again.');
        }
        if (!this.cache.has(i)) {
          await seekTo(video, (i + 0.5) / fps);
          const grid = await this.converter.convert(video, plan.layout.crop, plan.params);
          this.cache.use(plan.signature);
          this.cache.set(i, grid);
        }
        done++;
        onProgress(done, total);
      }
    } catch (error) {
      this.cacheLocked = false;
      throw error;
    } finally {
      destroyVideoElement(video);
    }
    return { cached: done, total, stoppedByMemory: done < total };
  }

  clearCache(): void {
    this.cache.clear();
    this.cacheLocked = false;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.unwatch?.();
    this.converter.dispose();
    this.composer.dispose();
    this.cache.clear();
  }
}
