import type { PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  LuCopy,
  LuFileImage,
  LuFocus,
  LuGrid2X2,
  LuLoader,
  LuMaximize,
  LuMinimize,
  LuMoveHorizontal,
  LuPause,
  LuPlay,
  LuRedo2,
  LuScan,
  LuSlidersHorizontal,
  LuUndo2,
  LuUpload,
  LuZoomIn,
  LuZoomOut,
  LuImage,
  LuFilm,
} from 'react-icons/lu';
import { Button, IconButton, Notice, ProgressBar, Segmented } from '../components/controls';
import { ThumbCanvas } from '../components/ThumbCanvas';
import { DEMOS } from '../engine/demoAssets';
import { useFullscreen } from '../hooks/useFullscreen';
import { FULLSCREEN_EVENT } from '../hooks/useShortcuts';
import {
  useLayoutMode,
  useMediaInfo,
  useThumbSource,
  useMediaState,
  usePreviewError,
  useStats,
  useTransportState,
} from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';
import { BUILT_IN_PRESETS, redo, setUi, undo, useApp, type ViewMode } from '../store/store';
import { LIMITS } from '../utils/fileUtils';
import { formatBytes, formatTime } from '../utils/format';
import { pickFile } from '../utils/pickFile';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;
const PAD = 20;

const VIEWS: { value: ViewMode; label: string; title: string }[] = [
  { value: 'ascii', label: 'ASCII', title: 'ASCII art only (O cycles views)' },
  { value: 'original', label: 'Original', title: 'The source picture' },
  { value: 'split', label: 'Split', title: 'Original and ASCII side by side' },
  { value: 'compare', label: 'Compare', title: 'Drag a slider across both' },
];

export function Stage() {
  const info = useMediaInfo();
  const bodyRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(bodyRef);
  const toggleFullscreen = fullscreen.toggle;
  useEffect(() => {
    const on = () => void toggleFullscreen();
    window.addEventListener(FULLSCREEN_EVENT, on);
    return () => window.removeEventListener(FULLSCREEN_EVENT, on);
  }, [toggleFullscreen]);
  return (
    <section className="stage" aria-label="Preview">
      <StageBar fullscreen={fullscreen.active} onFullscreen={fullscreen.toggle} />
      <div className="stage-body" ref={bodyRef} data-pseudo-fs={fullscreen.pseudo || undefined} data-fs={fullscreen.active || undefined}>
        {info ? <Viewport key={info.id} /> : <EmptyStage />}
        <LoadingCard />
        {fullscreen.active && info && <FullscreenBar onExit={fullscreen.toggle} />}
      </div>
      <StatusBar />
    </section>
  );
}

/* ── toolbar ────────────────────────────────────────────────────────────── */

function StageBar({ fullscreen, onFullscreen }: { fullscreen: boolean; onFullscreen: () => void }) {
  const hasMedia = useMediaInfo() !== null;
  const view = useApp((s) => s.ui.view);
  const zoom = useApp((s) => s.ui.zoom);
  const bg = useApp((s) => s.ui.stageBg);
  const focus = useApp((s) => s.ui.focus);
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const panelOpen = useApp((s) => s.ui.rightOpen);
  const drawerOpen = useApp((s) => s.ui.drawerOpen);
  const mode = useLayoutMode();
  // On a tablet the panel is a drawer over the art, with its own open state.
  const rightOpen = mode === 'tablet' ? drawerOpen : panelOpen;

  return (
    <div className="stage-bar" role="toolbar" aria-label="Preview controls">
      <Segmented
        label="Preview mode"
        value={view}
        options={VIEWS}
        onChange={(v) => setUi({ view: v })}
        className="seg-compact"
      />
      <div className="bar-group" role="group" aria-label="Zoom">
        <IconButton icon={LuZoomOut} label="Zoom out (-)" disabled={!hasMedia} onClick={() => setUi({ zoom: Math.max(MIN_ZOOM, zoom / 1.25) })} />
        <button
          type="button"
          className="zoom-readout"
          disabled={!hasMedia}
          title="Back to fit (0)"
          onClick={() => setUi({ zoom: 1 })}
        >
          {Math.round(zoom * 100)}%
        </button>
        <IconButton icon={LuZoomIn} label="Zoom in (+)" disabled={!hasMedia} onClick={() => setUi({ zoom: Math.min(MAX_ZOOM, zoom * 1.25) })} />
        <IconButton icon={LuScan} label="Fit to window (0)" disabled={!hasMedia} onClick={() => setUi({ zoom: 1 })} />
      </div>
      <div className="bar-group bar-end" role="group" aria-label="Actions">
        <IconButton icon={LuUndo2} label="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => undo()} />
        <IconButton icon={LuRedo2} label="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => redo()} />
        <span className="bar-divider" />
        <IconButton
          icon={LuGrid2X2}
          label={bg === 'checker' ? 'Checkerboard background: on (C)' : 'Checkerboard background (C)'}
          active={bg === 'checker'}
          disabled={!hasMedia}
          onClick={() => setUi({ stageBg: bg === 'checker' ? 'black' : 'checker' })}
        />
        <IconButton icon={LuCopy} label="Copy ASCII text of this frame" disabled={!hasMedia} onClick={() => void runtime.copyAscii()} />
        <IconButton icon={LuFileImage} label="Save this frame as PNG" disabled={!hasMedia} onClick={() => void runtime.saveFrame()} />
        <IconButton
          icon={fullscreen ? LuMinimize : LuMaximize}
          label={fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
          disabled={!hasMedia}
          onClick={onFullscreen}
        />
        <IconButton
          icon={LuFocus}
          label={focus ? 'Show panels (H)' : 'Hide panels (H)'}
          active={focus}
          onClick={() => setUi({ focus: !focus })}
        />
        {mode !== 'phone' && (
          <IconButton
            icon={LuSlidersHorizontal}
            label={rightOpen ? 'Hide the Adjust panel' : 'Show the Adjust panel'}
            active={rightOpen}
            onClick={() => setUi(mode === 'tablet' ? { drawerOpen: !drawerOpen } : { rightOpen: !panelOpen })}
          />
        )}
      </div>
    </div>
  );
}

/* ── the live picture ───────────────────────────────────────────────────── */

function Viewport() {
  const info = useMediaInfo()!;
  const view = useApp((s) => s.ui.view);
  const zoom = useApp((s) => s.ui.zoom);
  const bg = useApp((s) => s.ui.stageBg);
  const adaptive = useApp((s) => s.ui.adaptive);
  const glitchNonce = useApp((s) => s.presetNonce);

  const scrollRef = useRef<HTMLDivElement>(null);
  const asciiRef = useRef<HTMLCanvasElement>(null);
  const originalRef = useRef<HTMLCanvasElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 500 });
  const [aspect, setAspect] = useState(info.width / info.height);
  const [split, setSplit] = useState(0.5);
  const [glitching, setGlitching] = useState(false);
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const firstNonce = useRef(glitchNonce);

  // Hand the canvases to the live preview.
  useEffect(() => {
    const preview = runtime.preview;
    preview.setCanvases(asciiRef.current, originalRef.current);
    return () => preview.setCanvases(null, null);
  }, []);

  // Track the space available for the picture.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The picture's shape can change at any moment (Reels, row count). Observe canvas dimension/ready mutations
  // instead of polling continuously at 60 fps when idle.
  useEffect(() => {
    const canvas = asciiRef.current;
    if (!canvas) return;
    const sync = () => {
      if (canvas.dataset.ready === info.id && canvas.width > 1 && canvas.height > 1) {
        const next = canvas.width / canvas.height;
        setAspect((previous) => (Math.abs(previous - next) > 0.0005 ? next : previous));
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(canvas, { attributes: true, attributeFilter: ['width', 'height', 'data-ready'] });
    return () => observer.disconnect();
  }, [info.id]);

  const panels = view === 'split' ? 2 : 1;
  const gap = 16;
  const availW = Math.max(120, box.w - PAD * 2);
  const availH = Math.max(120, box.h - PAD * 2);
  const cellW = (availW - (panels - 1) * gap) / panels;
  const fitW = Math.min(cellW, availH * aspect);
  const width = Math.max(40, Math.round(fitW * zoom));
  const height = Math.max(40, Math.round((fitW / aspect) * zoom));

  useEffect(() => {
    runtime.preview.setOptions({
      viewportWidth: cellW,
      viewportHeight: availH,
      dpr: window.devicePixelRatio || 1,
      zoom,
      transparent: bg === 'checker' && view !== 'compare',
      wantsOriginal: view !== 'ascii',
      adaptive,
    });
  }, [cellW, availH, zoom, bg, view, adaptive]);

  // Keep the center of the view in place while zooming.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const a = anchor.current;
    if (el && a) {
      el.scrollLeft = a.x * el.scrollWidth - el.clientWidth / 2;
      el.scrollTop = a.y * el.scrollHeight - el.clientHeight / 2;
    }
  }, [zoom]);

  const changeZoom = (next: number) => {
    const el = scrollRef.current;
    if (el && el.scrollWidth > 0 && el.scrollHeight > 0) {
      anchor.current = {
        x: (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth,
        y: (el.scrollTop + el.clientHeight / 2) / el.scrollHeight,
      };
    }
    setUi({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next)) });
  };

  // Ctrl or ⌘ + wheel zooms; a plain wheel scrolls a zoomed picture.
  const latest = useRef({ zoom, changeZoom });
  latest.current = { zoom, changeZoom };
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      latest.current.changeZoom(latest.current.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Drag to pan when the picture is larger than the window.
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const onPanDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    if (!el || e.button !== 0 || (e.target as HTMLElement).closest('.compare-handle')) return;
    if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) return;
    pan.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
    el.dataset.panning = 'true';
  };
  const onPanMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = scrollRef.current;
    const p = pan.current;
    if (!el || !p) return;
    el.scrollLeft = p.left - (e.clientX - p.x);
    el.scrollTop = p.top - (e.clientY - p.y);
  };
  const onPanEnd = () => {
    pan.current = null;
    if (scrollRef.current) delete scrollRef.current.dataset.panning;
  };

  // The glitch that plays when a preset is applied.
  useEffect(() => {
    if (glitchNonce === firstNonce.current) return;
    setGlitching(true);
    const timer = window.setTimeout(() => setGlitching(false), 420);
    return () => window.clearTimeout(timer);
  }, [glitchNonce]);

  const moveSplit = (e: ReactPointerEvent<HTMLDivElement>) => {
    const row = rowRef.current;
    if (!row || !(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return;
    const rect = row.getBoundingClientRect();
    setSplit(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)));
  };

  return (
    <div
      className="viewport"
      ref={scrollRef}
      onPointerDown={onPanDown}
      onPointerMove={onPanMove}
      onPointerUp={onPanEnd}
      onPointerCancel={onPanEnd}
    >
      <div
        className="art-row"
        ref={rowRef}
        data-view={view}
        style={{ width: view === 'split' ? width * 2 + gap : width, height }}
      >
        <figure className="art art-original" style={{ width, height }}>
          <canvas ref={originalRef} aria-label="Original picture" />
          <figcaption>Original</figcaption>
        </figure>
        <figure
          className="art art-ascii"
          data-bg={bg}
          data-glitch={glitching || undefined}
          style={{ width, height, clipPath: view === 'compare' ? `inset(0 0 0 ${split * 100}%)` : undefined }}
        >
          <canvas ref={asciiRef} aria-label="ASCII art preview" />
          <figcaption>ASCII</figcaption>
        </figure>
        {view === 'compare' && (
          <div
            className="compare-handle"
            style={{ left: `${split * 100}%` }}
            role="slider"
            tabIndex={0}
            aria-label="Comparison position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(split * 100)}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={moveSplit}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') setSplit((s) => Math.max(0, s - 0.03));
              if (e.key === 'ArrowRight') setSplit((s) => Math.min(1, s + 0.03));
            }}
          >
            <span className="compare-grip">
              <LuMoveHorizontal size={16} aria-hidden="true" />
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── nothing loaded yet ─────────────────────────────────────────────────── */

function EmptyStage() {
  const media = useMediaState();
  const source = useThumbSource();
  const example = BUILT_IN_PRESETS[0]!;
  const busy = media.loading !== null;
  return (
    <div className="empty">
      <div className="empty-art">
        <ThumbCanvas
          settings={example.settings}
          source={source}
          columns={86}
          longSide={560}
          time={0.6}
          label="Example of the ASCII art the studio makes"
        />
      </div>
      <div className="empty-drop">
        <span className="empty-icon" aria-hidden="true">
          <LuUpload size={22} />
        </span>
        <h2>Drop an image or video here</h2>
        <p className="empty-sub">It stays on this device. Nothing is uploaded.</p>
        <div className="empty-actions">
          <Button variant="primary" icon={LuUpload} disabled={busy} onClick={() => pickFile((files) => void runtime.loadFiles(files))}>
            Choose a file
          </Button>
        </div>
        <p className="empty-formats">
          Images: JPG, PNG, WEBP, BMP, up to {formatBytes(LIMITS.imageBytes)}.
          <br />
          Video: MP4, MOV, WEBM, up to {formatBytes(LIMITS.videoBytes)}.
        </p>
        <div className="empty-samples" role="group" aria-label="Sample media">
          <span className="empty-samples-label">No file handy? Try a sample.</span>
          {DEMOS.map((demo) => (
            <Button key={demo.id} size="sm" icon={demo.kind === 'video' ? LuFilm : LuImage} disabled={busy} onClick={() => void runtime.loadDemo(demo.id)}>
              {demo.name}
            </Button>
          ))}
        </div>
        {media.error && (
          <Notice tone="error" action={<button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => runtime.dismissError()}>×</button>}>
            {media.error}
          </Notice>
        )}
      </div>
    </div>
  );
}

function LoadingCard() {
  const { loading } = useMediaState();
  if (!loading) return null;
  return (
    <div className="loading-cover" role="status" aria-live="polite">
      <div className="loading-card">
        <LuLoader size={20} className="spin" aria-hidden="true" />
        <div className="loading-text">
          <strong title={loading.name}>{loading.name}</strong>
          <span>{loading.stage}</span>
        </div>
        <ProgressBar value={loading.fraction} label={`Loading ${loading.name}`} tone="cyan" />
      </div>
    </div>
  );
}

function FullscreenBar({ onExit }: { onExit: () => void }) {
  const t = useTransportState();
  const [visible, setVisible] = useState(true);
  const timer = useRef(0);
  const wake = () => {
    setVisible(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setVisible(false), 2600);
  };
  useEffect(() => {
    wake();
    window.addEventListener('pointermove', wake);
    return () => {
      window.removeEventListener('pointermove', wake);
      window.clearTimeout(timer.current);
    };
  }, []);
  return (
    <div className="fs-bar" data-visible={visible || undefined}>
      <IconButton
        icon={t?.playing ? LuPause : LuPlay}
        label={t?.playing ? 'Pause (Space)' : 'Play (Space)'}
        onClick={() => runtime.transport?.toggle()}
      />
      <span className="time">{formatTime(t?.time ?? 0)}</span>
      <IconButton icon={LuMinimize} label="Exit fullscreen (Esc)" onClick={onExit} />
    </div>
  );
}

/* ── status line ────────────────────────────────────────────────────────── */

function StatusBar() {
  const info = useMediaInfo();
  const stats = useStats();
  const error = usePreviewError();
  const playing = useTransportState()?.playing ?? false;
  if (!info) {
    return (
      <div className="stage-status">
        <span className="stat">No media loaded</span>
      </div>
    );
  }
  return (
    <div className="stage-status" role="status">
      <span className="stat">
        <span className="live-dot" data-on={playing || undefined} aria-hidden="true" />
        {info.kind === 'video' ? (playing ? 'Playing' : 'Paused') : playing ? 'Animating' : 'Paused'}
      </span>
      {stats && (
        <>
          <span className="stat">
            {stats.cols} × {stats.rows} characters
          </span>
          <span className="stat stat-mid">
            {stats.width} × {stats.height} px
          </span>
          {stats.animating && <span className="stat stat-mid">{Math.round(stats.fps)} fps</span>}
          <span className="stat stat-low">{stats.pixelEffects ? 'GPU renderer' : 'Basic renderer, shader effects off'}</span>
          <span className="stat stat-low">{stats.mode === 'worker' ? 'Worker conversion' : 'Main-thread conversion'}</span>
          {info.kind === 'video' && stats.cachedFrames > 0 && <span className="stat stat-low">{stats.cachedFrames} frames cached</span>}
          {stats.reducedFrom !== null && (
            <span className="stat stat-warn" title={`Preview reduced from ${stats.reducedFrom} columns to stay smooth`}>
              Preview reduced from {stats.reducedFrom} columns to stay smooth
            </span>
          )}
        </>
      )}
      {error && (
        <span className="stat stat-error" title={error}>
          {error}
        </span>
      )}
    </div>
  );
}
