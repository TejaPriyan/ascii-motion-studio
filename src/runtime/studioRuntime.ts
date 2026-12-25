/**
 * Everything that is not React state: the loaded media, playback, the live preview
 * and running exports. Components talk to this through small observables.
 */
import { createDemoFile, DEMOS, type DemoId } from '../engine/demoAssets';
import type { ExportOptions, ExportProgress, ExportResult, ExportSupport } from '../engine/exportEngine';
import { loadMedia, releaseMedia, type LoadedMedia } from '../engine/media';
import { PreviewController, type PreviewStats } from '../engine/previewController';
import { demoThumbSource, imageThumbSource, type ThumbSource } from '../engine/thumbnails';
import { Transport, type TransportState } from '../engine/transport';
import { Observable } from '../store/observable';
import {
  clearHistory,
  clearUndoHistory,
  logHistory,
  resetProject,
  setSettings,
  store,
  toast,
} from '../store/store';
import type { MediaInfo, MediaKind } from '../types';
import { copyText } from '../utils/clipboard';
import { saveFile, saveMethod, type SaveVia } from '../utils/download';
import { classifyFile } from '../utils/fileUtils';
import { formatBytes } from '../utils/format';

export interface MediaState {
  info: MediaInfo | null;
  loading: { name: string; stage: string; fraction: number } | null;
  error: string | null;
}

export interface CacheState {
  running: boolean;
  done: number;
  total: number;
  note: string | null;
}

export interface ExportState {
  running: boolean;
  progress: ExportProgress | null;
  result: ExportResult | null;
  /** An object URL for playing back or viewing the finished file. */
  previewUrl: string | null;
  error: string | null;
  cancelled: boolean;
}

export const STILL_CLIP_SECONDS = 6;
const IDLE_EXPORT: ExportState = { running: false, progress: null, result: null, previewUrl: null, error: null, cancelled: false };

/** The export engine (muxers, encoders, GIF worker) is only fetched once something is exported. */
const loadExporter = () => import('../engine/exportEngine');

const previewable = (format: ExportResult['format']) => format !== 'txt' && format !== 'html';

class StudioRuntime {
  readonly media = new Observable<MediaState>({ info: null, loading: null, error: null });
  readonly transportState = new Observable<TransportState | null>(null);
  readonly stats = new Observable<PreviewStats | null>(null);
  readonly cacheState = new Observable<CacheState>({ running: false, done: 0, total: 0, note: null });
  readonly exporter = new Observable<ExportState>(IDLE_EXPORT);
  readonly support = new Observable<ExportSupport | null>(null);
  readonly saveVia = new Observable<SaveVia | null>(null);
  /** Last problem the live preview reported, for the status bar. */
  readonly previewError = new Observable<string | null>(null);

  private loaded: LoadedMedia | null = null;
  private current: Transport | null = null;
  private unbindTransport: (() => void) | null = null;
  private controller: PreviewController | null = null;
  private loadToken = 0;
  private exportAbort: AbortController | null = null;
  private cacheAbort: AbortController | null = null;
  private thumb: { key: string; promise: Promise<ThumbSource> } | null = null;
  private supportRequested = false;
  private lastErrorAt = 0;
  private lastError = '';

  constructor() {
    store.subscribe(() => this.controller?.setProject(store.get().project));
    void saveMethod().then((v) => this.saveVia.set(v)).catch(() => this.saveVia.set('none'));
  }

  /** Finds out which video formats this browser can encode. Called when the export dialog opens. */
  ensureSupport(): void {
    if (this.support.get() || this.supportRequested) return;
    this.supportRequested = true;
    void loadExporter()
      .then((m) => m.detectExportSupport())
      .then((s) => this.support.set(s))
      .catch(() => this.support.set({ mp4: null, webm: null, mp4Audio: null, webmAudio: false }));
  }

  /** The preview exists only once something needs it. */
  get preview(): PreviewController {
    if (!this.controller) {
      const controller = new PreviewController(store.get().project);
      controller.onStats = (s) => this.stats.set(s);
      controller.onError = (message) => {
        const now = performance.now();
        this.previewError.set(message);
        if (message !== this.lastError || now - this.lastErrorAt > 8000) toast(message, 'error');
        this.lastError = message;
        this.lastErrorAt = now;
      };
      if (this.loaded && this.current) controller.setMedia(this.loaded, this.current);
      this.controller = controller;
    }
    return this.controller;
  }

  get transport(): Transport | null {
    return this.current;
  }

  get hasMedia(): boolean {
    return this.loaded !== null;
  }

  get mediaFile(): LoadedMedia | null {
    return this.loaded;
  }

  /* ── loading ─────────────────────────────────────────────────────────── */

  async loadFiles(files: ArrayLike<File>): Promise<void> {
    const list = Array.from(files);
    if (!list.length) return;
    let firstError: { message: string; name: string } | null = null;
    for (const file of list) {
      const kind = classifyFile(file);
      if (kind.ok) {
        if (list.length > 1) toast(`Opening ${file.name}. The studio works on one file at a time.`);
        await this.open(file, kind.kind, false);
        return;
      }
      firstError ??= { message: kind.error, name: file.name };
    }
    if (firstError) this.fail(firstError.message, firstError.name);
  }

  async loadDemo(id: DemoId): Promise<void> {
    const demo = DEMOS.find((d) => d.id === id);
    if (!demo) return;
    const token = ++this.loadToken;
    this.media.update((m) => ({ ...m, error: null, loading: { name: demo.name, stage: 'Creating sample', fraction: 0.02 } }));
    try {
      const file = await createDemoFile(id, (stage, fraction) => {
        if (token === this.loadToken) this.setLoading(demo.name, stage, fraction * 0.6);
      });
      if (token !== this.loadToken) return;
      const kind = classifyFile(file);
      if (!kind.ok) throw new Error(kind.error);
      await this.run(token, file, kind.kind, true, 0.6);
    } catch (error) {
      if (token === this.loadToken) this.fail((error as Error).message, demo.name);
    }
  }

  private async open(file: File, kind: MediaKind, isDemo: boolean): Promise<void> {
    const token = ++this.loadToken;
    this.media.update((m) => ({ ...m, error: null, loading: { name: file.name, stage: 'Reading file', fraction: 0.01 } }));
    try {
      await this.run(token, file, kind, isDemo, 0);
    } catch (error) {
      if (token === this.loadToken) this.fail((error as Error).message, file.name);
    }
  }

  private setLoading(name: string, stage: string, fraction: number): void {
    this.media.update((m) => ({ ...m, loading: { name, stage, fraction: Math.max(m.loading?.fraction ?? 0, Math.min(0.99, fraction)) } }));
  }

  private async run(token: number, file: File, kind: MediaKind, isDemo: boolean, offset: number): Promise<void> {
    const loaded = await loadMedia(
      file,
      file.name,
      kind,
      (stage, fraction) => {
        if (token === this.loadToken) this.setLoading(file.name, stage, offset + fraction * (1 - offset));
      },
      isDemo,
    );
    if (token !== this.loadToken) {
      releaseMedia(loaded);
      return;
    }
    this.install(loaded);
  }

  private install(loaded: LoadedMedia): void {
    this.cancelExport();
    this.cancelCache();
    this.dismissExportResult();
    const previous = this.loaded;
    const info = loaded.info;

    this.unbindTransport?.();
    this.current?.dispose();
    const transport = new Transport({
      video: loaded.video,
      duration: info.kind === 'video' ? info.duration : STILL_CLIP_SECONDS,
      fps: info.kind === 'video' ? info.fps : 30,
    });
    if (info.kind === 'image') transport.setDuration(STILL_CLIP_SECONDS);
    this.loaded = loaded;
    this.current = transport;
    this.unbindTransport = transport.subscribe((s) => this.transportState.set(s));
    this.thumb = null;
    this.stats.set(null);
    this.previewError.set(null);
    this.cacheState.set({ running: false, done: 0, total: 0, note: null });
    this.preview.setMedia(loaded, transport);
    if (previous) releaseMedia(previous);

    this.media.set({ info, loading: null, error: null });
    logHistory('media', `Loaded ${info.name} (${info.kind}, ${info.width} × ${info.height})`);

    const ui = store.get().ui;
    const settings = store.get().project.settings;
    if (info.kind === 'video' && info.warnings.length && ui.autoReduce && settings.columns > 100) {
      setSettings({ columns: 100 });
      toast(`This clip is large, so the width was lowered to 100 columns to keep playback smooth. Change it under Image.`, 'info', 7000);
    } else if (info.warnings.length) {
      toast(info.warnings[0]!, 'info', 7000);
    }
    void transport.play();
  }

  private fail(message: string, name: string): void {
    this.media.update((m) => ({ ...m, loading: null, error: message }));
    toast(message, 'error');
    logHistory('error', `Couldn't open ${name}`);
  }

  dismissError(): void {
    this.media.update((m) => ({ ...m, error: null }));
  }

  removeMedia(): void {
    this.loadToken++;
    this.cancelExport();
    this.cancelCache();
    this.dismissExportResult();
    this.unbindTransport?.();
    this.unbindTransport = null;
    this.current?.dispose();
    this.current = null;
    this.controller?.setMedia(null, null);
    this.controller?.clearCache();
    if (this.loaded) releaseMedia(this.loaded);
    this.loaded = null;
    this.thumb = null;
    this.transportState.set(null);
    this.stats.set(null);
    this.previewError.set(null);
    this.cacheState.set({ running: false, done: 0, total: 0, note: null });
    this.media.set({ info: null, loading: null, error: null });
  }

  /** Removes the media, resets every setting and forgets the history. */
  clearProject(): void {
    this.removeMedia();
    resetProject();
    clearUndoHistory();
    clearHistory();
  }

  /* ── thumbnails ──────────────────────────────────────────────────────── */

  thumbSource(): Promise<ThumbSource> {
    const info = this.media.get().info;
    const key = info?.thumbnail ? info.id : 'demo';
    if (this.thumb?.key === key) return this.thumb.promise;
    const promise = info?.thumbnail
      ? imageThumbSource(info.id, info.thumbnail).catch(() => demoThumbSource())
      : Promise.resolve().then(demoThumbSource);
    this.thumb = { key, promise };
    return promise;
  }

  /* ── frame cache ─────────────────────────────────────────────────────── */

  async cachePreview(): Promise<void> {
    if (!this.loaded?.video || this.cacheState.get().running) return;
    const abort = new AbortController();
    this.cacheAbort = abort;
    this.cacheState.set({ running: true, done: 0, total: 0, note: null });
    try {
      const result = await this.preview.prerender(
        (done, total) => this.cacheState.set({ running: true, done, total, note: null }),
        abort.signal,
      );
      this.cacheState.set({
        running: false,
        done: result.cached,
        total: result.total,
        note: result.stoppedByMemory
          ? `Stopped at ${result.cached} of ${result.total} frames to stay within the memory budget. Trim the clip or lower the width to cache the rest.`
          : null,
      });
    } catch (error) {
      const aborted = abort.signal.aborted || (error as Error).name === 'AbortError';
      this.cacheState.set({
        running: false,
        done: 0,
        total: 0,
        note: aborted ? 'Caching stopped.' : (error as Error).message,
      });
    } finally {
      if (this.cacheAbort === abort) this.cacheAbort = null;
    }
  }

  cancelCache(): void {
    this.cacheAbort?.abort();
  }

  clearFrameCache(): void {
    this.controller?.clearCache();
    this.cacheState.set({ running: false, done: 0, total: 0, note: null });
  }

  /* ── export ──────────────────────────────────────────────────────────── */

  async startExport(options: ExportOptions): Promise<void> {
    const loaded = this.loaded;
    if (!loaded || !this.current || this.exporter.get().running) return;
    this.dismissExportResult();
    const abort = new AbortController();
    this.exportAbort = abort;
    this.exporter.set({ ...IDLE_EXPORT, running: true, progress: { stage: 'Preparing', fraction: 0 } });
    let lastPush = 0;
    try {
      const { runExport } = await loadExporter();
      const result = await runExport({
        media: loaded,
        project: store.get().project,
        options,
        time: this.current.time,
        signal: abort.signal,
        onProgress: (progress) => {
          const now = performance.now();
          if (progress.fraction < 1 && now - lastPush < 90) return;
          lastPush = now;
          this.exporter.update((s) => (s.running ? { ...s, progress } : s));
        },
      });
      if (abort.signal.aborted) throw new DOMException('Export cancelled', 'AbortError');
      const previewUrl = previewable(result.format) ? URL.createObjectURL(result.blob) : null;
      this.exporter.set({ ...IDLE_EXPORT, result, previewUrl });
      if (!store.get().ui.exportOpen) toast(`Your ${result.format.toUpperCase()} is ready. Open Export to save it.`, 'success');
      logHistory(
        'export',
        `Exported ${result.filename} (${result.width} × ${result.height}${result.duration ? `, ${result.duration.toFixed(1)} s` : ''}, ${formatBytes(result.blob.size)})`,
      );
    } catch (error) {
      if (abort.signal.aborted || (error as Error).name === 'AbortError') {
        this.exporter.set({ ...IDLE_EXPORT, cancelled: true });
      } else {
        const message = (error as Error).message || 'The export failed.';
        this.exporter.set({ ...IDLE_EXPORT, error: message });
        if (!store.get().ui.exportOpen) toast(`The export didn't finish. ${message}`, 'error');
        logHistory('error', `Export failed: ${message}`.slice(0, 160));
      }
    } finally {
      if (this.exportAbort === abort) this.exportAbort = null;
    }
  }

  cancelExport(): void {
    this.exportAbort?.abort();
  }

  dismissExportResult(): void {
    const { previewUrl } = this.exporter.get();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!this.exporter.get().running) this.exporter.set(IDLE_EXPORT);
  }

  /** Renders the current frame and returns it, without touching the export panel. */
  private async renderFrame(options: Partial<ExportOptions>): Promise<ExportResult> {
    const loaded = this.loaded;
    if (!loaded || !this.current) throw new Error('Load an image or video first.');
    const { runExport, defaultExportOptions } = await loadExporter();
    return runExport({
      media: loaded,
      project: store.get().project,
      options: { ...defaultExportOptions(), end: loaded.info.duration, ...options },
      time: this.current.time,
      signal: new AbortController().signal,
      onProgress: () => undefined,
    });
  }

  async copyAscii(): Promise<void> {
    try {
      const result = await this.renderFrame({ format: 'txt' });
      const text = await result.blob.text();
      if (await copyText(text)) {
        toast(`Copied ${text.split('\n').length} lines of ASCII text.`, 'success');
      } else {
        toast('The browser blocked copying. Export the frame as TXT instead.', 'error');
      }
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  }

  async saveFrame(): Promise<void> {
    try {
      const result = await this.renderFrame({ format: 'png', longSide: 1920 });
      const outcome = await saveFile(result.blob, result.filename);
      if (outcome.ok) {
        toast(`Saved ${result.filename}.`, 'success');
        logHistory('export', `Saved frame ${result.filename} (${result.width} × ${result.height})`);
      } else if (outcome.reason !== 'declined') {
        toast(outcome.message, 'error');
      }
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  }
}

export const runtime = new StudioRuntime();
