import { useEffect, useMemo, useRef, useState } from 'react';
import type { IconType } from 'react-icons';
import {
  LuCheck,
  LuDownload,
  LuFileCode,
  LuFileImage,
  LuFileText,
  LuFilm,
  LuImage,
  LuLoader,
  LuRotateCcw,
  LuUpload,
} from 'react-icons/lu';
import { Button, Dialog, Notice, ProgressBar, SelectField, Segmented, Slider, Switch } from '../components/controls';
import { DEMOS } from '../engine/demoAssets';
import type { ExportFormat, ExportOptions, ExportQuality, ExportResult, ExportSupport } from '../engine/exportEngine';
import { defaultExportOptions, isAnimated, planExport } from '../engine/exportEngine';
import { navigate, useExportState, useMediaInfo, useSaveVia, useSupport } from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';
import { logHistory, setUi, toast, useApp } from '../store/store';
import { cx } from '../utils/cx';
import { saveFile } from '../utils/download';
import { formatBytes, formatTime } from '../utils/format';
import { chooseFile } from './actions';

const FORMATS: { id: ExportFormat; label: string; sub: string; icon: IconType }[] = [
  { id: 'mp4', label: 'MP4', sub: 'Video', icon: LuFilm },
  { id: 'webm', label: 'WebM', sub: 'Video', icon: LuFilm },
  { id: 'gif', label: 'GIF', sub: 'Animation', icon: LuImage },
  { id: 'png', label: 'PNG', sub: 'Picture', icon: LuFileImage },
  { id: 'jpg', label: 'JPG', sub: 'Picture', icon: LuFileImage },
  { id: 'html', label: 'HTML', sub: 'Web page', icon: LuFileCode },
  { id: 'txt', label: 'TXT', sub: 'Plain text', icon: LuFileText },
];

const VIDEO_FPS = [12, 15, 24, 25, 30, 48, 50, 60];
const GIF_FPS = [8, 10, 12, 15, 20, 24, 30];
const VIDEO_SIDES = [640, 1280, 1920, 2560, 3840];
const GIF_SIDES = [320, 480, 640, 800, 1024];
const IMAGE_SIDES = [1080, 1920, 2560, 3840, 5120];

const QUALITIES: { value: ExportQuality; label: string; title: string }[] = [
  { value: 'low', label: 'Small file', title: 'Lowest bitrate' },
  { value: 'medium', label: 'Balanced', title: 'Good quality at a sensible size' },
  { value: 'high', label: 'Best', title: 'Highest bitrate' },
];

const nearest = (list: number[], value: number) =>
  list.reduce((best, v) => (Math.abs(v - value) < Math.abs(best - value) ? v : best), list[0]!);

function snapForFormat(current: ExportOptions, format: ExportFormat): ExportOptions {
  if (format === 'gif') {
    return {
      ...current,
      format,
      longSide: nearest(GIF_SIDES, current.longSide),
      fps: nearest(GIF_FPS, current.fps),
    };
  }
  if (format === 'mp4' || format === 'webm') {
    return {
      ...current,
      format,
      longSide: nearest(VIDEO_SIDES, current.longSide),
      fps: nearest(VIDEO_FPS, current.fps),
    };
  }
  if (format === 'png' || format === 'jpg') {
    return {
      ...current,
      format,
      longSide: nearest(IMAGE_SIDES, current.longSide),
    };
  }
  return { ...current, format };
}

function supports(format: ExportFormat, support: ExportSupport | null): boolean {
  if (format === 'mp4') return support?.mp4 != null;
  if (format === 'webm') return support?.webm != null;
  return true;
}

function initialOptions(intent: 'reels' | null, support: ExportSupport | null): ExportOptions {
  const media = runtime.mediaFile;
  const transport = runtime.transport;
  const base = defaultExportOptions();
  if (!media || !transport) return base;
  const video = media.info.kind === 'video';
  const state = transport.snapshot;
  const fps = video ? nearest(VIDEO_FPS, Math.min(60, Math.max(12, Math.round(media.info.fps)))) : 30;
  const videoFormat: ExportFormat = support?.mp4 != null || support === null ? 'mp4' : support.webm != null ? 'webm' : 'gif';
  const next: ExportOptions = {
    ...base,
    format: video || intent === 'reels' ? videoFormat : 'png',
    fps,
    start: video ? state.start : 0,
    end: video ? state.end : media.info.duration,
    duration: video ? state.end - state.start : state.duration,
    longSide: video ? 1920 : 1920,
    audio: true,
  };
  if (intent === 'reels') {
    next.fps = 30;
    next.longSide = 1920;
    next.quality = 'high';
  }
  return next;
}

function describeAudio(format: ExportFormat, support: ExportSupport | null): { ok: boolean; text: string } | null {
  if (format === 'mp4') {
    if (!support) return null;
    if (support.mp4Audio === 'aac') return { ok: true, text: 'Sound is kept as AAC, the standard for MP4.' };
    if (support.mp4Audio === 'opus') {
      return { ok: true, text: "This browser can't encode AAC, so sound is saved as Opus inside the MP4. Most players handle it, some older ones don't." };
    }
    return { ok: false, text: "This browser can't encode sound for MP4. Turn sound off to export without it, or choose WebM." };
  }
  if (format === 'webm') {
    if (!support) return null;
    return support.webmAudio
      ? { ok: true, text: 'Sound is kept as Opus.' }
      : { ok: false, text: "This browser can't encode sound for WebM. Turn sound off to export without it." };
  }
  return null;
}

export function ExportDialog() {
  const open = useApp((s) => s.ui.exportOpen);
  const intent = useApp((s) => s.ui.exportIntent);
  const project = useApp((s) => s.project);
  const info = useMediaInfo();
  const support = useSupport();
  const saveVia = useSaveVia();
  const state = useExportState();
  const [options, setOptions] = useState<ExportOptions>(() => defaultExportOptions());
  const [saved, setSaved] = useState<string | null>(null);

  const reelsOn = project.frame.reels;

  const close = () => {
    // A file that was saved needs no keeping; one that wasn't stays reachable from the Export button.
    if (saved && !runtime.exporter.get().running) runtime.dismissExportResult();
    setUi({ exportOpen: false, exportIntent: null });
  };

  useEffect(() => {
    if (!open) return;
    runtime.ensureSupport();
    setSaved(null);
    // Reels mode means 9:16 at 30 fps, however the dialog was opened.
    setOptions(initialOptions(intent === 'reels' || reelsOn ? 'reels' : null, runtime.support.get()));
  }, [open, intent, reelsOn, info?.id]);

  // Once we know what the browser can encode, move off a format it can't do.
  useEffect(() => {
    if (!open || !support) return;
    if (!supports(options.format, support)) {
      setOptions((o) => snapForFormat(o, support.webm != null && o.format === 'mp4' ? 'webm' : 'gif'));
    }
  }, [open, support, options.format]);

  const patch = (change: Partial<ExportOptions>) => setOptions((o) => ({ ...o, ...change }));

  const plan = useMemo(() => {
    const media = runtime.mediaFile;
    if (!open || !media) return null;
    try {
      return planExport(media, project, options);
    } catch {
      return null;
    }
  }, [open, project, options, info?.id]);

  const sizeChoices = useMemo(() => {
    const media = runtime.mediaFile;
    if (!open || !media) return [];
    const sides = options.format === 'gif' ? GIF_SIDES : isAnimated(options.format) ? VIDEO_SIDES : IMAGE_SIDES;
    return sides.map((longSide) => {
      const p = planExport(media, project, { ...options, longSide, exact: null });
      return { value: String(longSide), label: `${p.layout.width} × ${p.layout.height}` };
    });
  }, [open, project, options.format, info?.id]);

  const heading = state.running ? 'Exporting' : state.result ? 'Export ready' : 'Export';

  return (
    <Dialog open={open} onClose={close} title={heading} wide>
      {!info ? (
        <EmptyExport onClose={close} />
      ) : state.running ? (
        <Running />
      ) : state.result ? (
        <Done
          result={state.result}
          previewUrl={state.previewUrl}
          saved={saved}
          canSave={saveVia !== 'none'}
          onSave={async () => {
            const outcome = await saveFile(state.result!.blob, state.result!.filename);
            if (outcome.ok) {
              setSaved(state.result!.filename);
              toast(`Saved ${state.result!.filename}.`, 'success');
              logHistory('export', `Saved ${state.result!.filename}`);
            } else if (outcome.reason !== 'declined') {
              toast(outcome.message, 'error');
            }
          }}
          onAgain={() => {
            runtime.dismissExportResult();
            setSaved(null);
          }}
          onClose={() => {
            runtime.dismissExportResult();
            close();
          }}
        />
      ) : (
        <>
          <div className="dialog-body">
            {state.error && (
              <Notice tone="error">
                <strong>The export didn't finish.</strong> {state.error}
              </Notice>
            )}
            {state.cancelled && <Notice tone="info">Export cancelled. Nothing was saved.</Notice>}

            <div className="format-grid" role="radiogroup" aria-label="File format">
              {FORMATS.map((f) => {
                const unsupported = support !== null && !supports(f.id, support);
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={options.format === f.id}
                    className="format-card"
                    disabled={unsupported}
                    title={unsupported ? `This browser can't create ${f.label} files.` : undefined}
                    onClick={() => setOptions((o) => snapForFormat(o, f.id))}
                  >
                    <f.icon size={18} aria-hidden="true" />
                    <span className="format-name">{f.label}</span>
                    <span className="format-sub">{unsupported ? 'Not available here' : f.sub}</span>
                  </button>
                );
              })}
            </div>

            <FormatNotes options={options} support={support} hasAudio={info.hasAudio} patch={patch} />

            <div className="form-grid">
              <SelectField
                label={isAnimated(options.format) || options.format === 'png' || options.format === 'jpg' ? 'Resolution' : 'Size'}
                value={String(options.longSide)}
                options={
                  options.format === 'html' || options.format === 'txt'
                    ? [{ value: String(options.longSide), label: `${plan?.layout.cols ?? ''} × ${plan?.layout.rows ?? ''} characters` }]
                    : sizeChoices
                }
                onChange={(v) => patch({ longSide: Number(v) })}
                hint={options.format === 'html' || options.format === 'txt' ? 'Text exports use the character grid as it is.' : undefined}
              />
              {isAnimated(options.format) && (
                <SelectField
                  label="Frame rate"
                  value={String(options.fps)}
                  options={(options.format === 'gif' ? GIF_FPS : VIDEO_FPS).map((v) => ({ value: String(v), label: `${v} fps` }))}
                  onChange={(v) => patch({ fps: Number(v) })}
                />
              )}
            </div>

            {isAnimated(options.format) && info.kind === 'image' && (
              <Slider
                label="Length"
                unit=" s"
                value={options.duration}
                min={2}
                max={30}
                step={1}
                defaultValue={6}
                hint="A still picture is animated by its effects for this long."
                onChange={(duration) => patch({ duration })}
              />
            )}
            {isAnimated(options.format) && info.kind === 'video' && (
              <div className="form-grid">
                <Slider
                  label="From"
                  unit=" s"
                  value={Math.round(options.start * 100) / 100}
                  min={0}
                  max={Math.max(0.1, info.duration - 0.05)}
                  step={0.01}
                  onChange={(start) => patch({ start: Math.min(start, options.end - 0.05) })}
                />
                <Slider
                  label="To"
                  unit=" s"
                  value={Math.round(options.end * 100) / 100}
                  min={0.05}
                  max={info.duration}
                  step={0.01}
                  onChange={(end) => patch({ end: Math.max(end, options.start + 0.05) })}
                />
              </div>
            )}

            {(options.format === 'mp4' || options.format === 'webm') && (
              <Segmented label="Quality" value={options.quality} options={QUALITIES} onChange={(quality) => patch({ quality })} />
            )}

            {options.format === 'gif' && (
              <div className="form-grid">
                <SelectField
                  label="Colors"
                  value={String(options.gifColors)}
                  options={[32, 64, 128, 256].map((v) => ({ value: String(v), label: `${v} colors` }))}
                  onChange={(v) => patch({ gifColors: Number(v) as ExportOptions['gifColors'] })}
                  hint="Fewer colors make a smaller file with more banding."
                />
                <SelectField
                  label="Dithering"
                  value={options.gifDither}
                  options={[
                    { value: 'none', label: 'Off, crisp characters' },
                    { value: 'ordered', label: 'Ordered' },
                    { value: 'diffusion', label: 'Error diffusion' },
                  ]}
                  onChange={(gifDither) => patch({ gifDither: gifDither as ExportOptions['gifDither'] })}
                  hint="Dithering smooths gradients but adds speckle to text."
                />
                <Switch label="Loop forever" checked={options.gifLoop} onChange={(gifLoop) => patch({ gifLoop })} />
              </div>
            )}

            {options.format === 'png' && (
              <Switch
                label="Transparent background"
                hint="Only the characters are drawn. Good for placing the art over something else."
                checked={options.transparent}
                onChange={(transparent) => patch({ transparent })}
              />
            )}

            <Summary options={options} plan={plan} format={options.format} support={support} audioKept={info.hasAudio && options.audio} />
          </div>

          <footer className="dialog-foot">
            <Button onClick={close}>Close</Button>
            <Button
              variant="gradient"
              icon={LuDownload}
              disabled={
                !plan ||
                (options.format === 'gif' && plan.frames > 900) ||
                ((options.format === 'mp4' || options.format === 'webm') && (support === null || !supports(options.format, support)))
              }
              onClick={() => void runtime.startExport(options)}
            >
              Export {FORMATS.find((f) => f.id === options.format)!.label}
            </Button>
          </footer>
        </>
      )}
    </Dialog>
  );
}

function FormatNotes({
  options,
  support,
  hasAudio,
  patch,
}: {
  options: ExportOptions;
  support: ExportSupport | null;
  hasAudio: boolean;
  patch: (change: Partial<ExportOptions>) => void;
}) {
  const f = options.format;
  const video = f === 'mp4' || f === 'webm';
  const audio = describeAudio(f, support);
  const recorderOnly = video && support !== null && support[f] === 'recorder';
  return (
    <div className="stack">
      {support === null && video && <p className="field-hint">Checking what this browser can encode…</p>}
      {video && hasAudio && (
        <>
          <Switch label="Include sound" checked={options.audio} onChange={(audioOn) => patch({ audio: audioOn })} />
          {options.audio && audio && <Notice tone={audio.ok ? 'info' : 'warn'}>{audio.text}</Notice>}
          {!options.audio && <p className="field-hint">The export will have no sound track.</p>}
        </>
      )}
      {f === 'gif' && hasAudio && <Notice tone="info">GIF files can't carry sound, so this export will be silent.</Notice>}
      {recorderOnly && (
        <Notice tone="info">
          This browser can only record {f.toUpperCase()} in real time, so the export takes as long as the video itself.
        </Notice>
      )}
      {video && support?.[f] === 'encoder' && (
        <Switch
          label="Record in real time instead"
          hint="Only needed if frame-by-frame encoding fails. Takes as long as the video."
          checked={options.recorder}
          onChange={(recorder) => patch({ recorder })}
        />
      )}
      {(f === 'html' || f === 'txt') && (
        <p className="field-hint">
          {f === 'html'
            ? 'A web page with one colored span per run of characters on a black background. Effects that bend or tint the picture are not included.'
            : 'The characters of this frame as plain text. Colors and effects that bend or tint the picture are not included.'}
        </p>
      )}
    </div>
  );
}

function Summary({
  options,
  plan,
  format,
  support,
  audioKept,
}: {
  options: ExportOptions;
  plan: ReturnType<typeof planExport> | null;
  format: ExportFormat;
  support: ExportSupport | null;
  audioKept: boolean;
}) {
  if (!plan) return null;
  const animated = isAnimated(format);
  const gifTooLong = format === 'gif' && plan.frames > 900;
  const codec =
    format === 'mp4'
      ? `H.264${audioKept ? (support?.mp4Audio === 'aac' ? ' with AAC' : support?.mp4Audio === 'opus' ? ' with Opus' : '') : ''}`
      : format === 'webm'
        ? `VP9 or VP8${audioKept && support?.webmAudio ? ' with Opus' : ''}`
        : format === 'gif'
          ? 'GIF89a'
          : format.toUpperCase();
  const rows: [string, string][] = [
    format === 'txt' || format === 'html'
      ? ['Grid', `${plan.layout.cols} × ${plan.layout.rows} characters`]
      : ['Output', `${plan.layout.width} × ${plan.layout.height} px`],
  ];
  if (animated) {
    rows.push(['Length', `${formatTime(plan.duration)}, ${plan.frames} frames at ${options.fps} fps`]);
    if (plan.estimatedBytes) rows.push(['Estimated size', `about ${formatBytes(plan.estimatedBytes)}`]);
  }
  rows.push(['Format', codec]);
  return (
    <div className="summary">
      <dl className="meta">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {gifTooLong && <Notice tone="warn">GIFs are limited to 900 frames. Shorten the range or lower the frame rate.</Notice>}
      {animated && plan.estimatedBytes && plan.estimatedBytes > 150 * 1024 ** 2 && (
        <Notice tone="warn">This will be a large file and may take a while. A lower resolution or a shorter range is faster.</Notice>
      )}
    </div>
  );
}

function LiveFrame({ source }: { source?: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !source || !source.width || !source.height) return;
    const width = 260;
    const height = Math.max(1, Math.round((width * source.height) / source.width));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    canvas.getContext('2d')?.drawImage(source, 0, 0, width, height);
  });
  return <canvas ref={ref} className="live-frame" aria-hidden="true" width={260} height={160} />;
}

function Running() {
  const { progress } = useExportState();
  const fraction = progress?.fraction ?? 0;
  return (
    <>
      <div className="dialog-body running">
        <LiveFrame source={progress?.canvas} />
        <div className="running-text">
          <div className="running-head">
            <LuLoader size={16} className="spin" aria-hidden="true" />
            <strong>{progress?.stage ?? 'Preparing'}</strong>
            <span className="percent">{Math.round(fraction * 100)}%</span>
          </div>
          <ProgressBar value={fraction} label="Export progress" tone="rec" />
          {progress?.detail && <p className="field-hint">{progress.detail}</p>}
          <p className="field-hint">Keep this tab open. Everything is being made on this device.</p>
        </div>
      </div>
      <footer className="dialog-foot">
        <Button variant="danger" onClick={() => runtime.cancelExport()}>
          Cancel export
        </Button>
      </footer>
    </>
  );
}

function Done({
  result,
  previewUrl,
  saved,
  canSave,
  onSave,
  onAgain,
  onClose,
}: {
  result: ExportResult;
  previewUrl: string | null;
  saved: string | null;
  canSave: boolean;
  onSave: () => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  const [previewFailed, setPreviewFailed] = useState(false);
  const video = result.format === 'mp4' || result.format === 'webm';
  return (
    <>
      <div className="dialog-body done">
        <div className="done-preview">
          {previewUrl && !previewFailed ? (
            video ? (
              <video src={previewUrl} controls loop muted playsInline onError={() => setPreviewFailed(true)} />
            ) : (
              <img src={previewUrl} alt={`Preview of ${result.filename}`} onError={() => setPreviewFailed(true)} />
            )
          ) : (
            <div className="done-nopreview">
              {result.format === 'html' || result.format === 'txt'
                ? 'Text files have no preview here.'
                : "This browser can't preview the file, but it was written. Save it and open it in a media player."}
            </div>
          )}
        </div>
        <div className="done-info">
          <p className="done-name" title={result.filename}>
            <LuCheck size={16} aria-hidden="true" /> {result.filename}
          </p>
          <dl className="meta">
            <div>
              <dt>Size</dt>
              <dd>{formatBytes(result.blob.size)}</dd>
            </div>
            <div>
              <dt>Dimensions</dt>
              <dd>
                {result.format === 'txt' || result.format === 'html' ? 'Text' : `${result.width} × ${result.height}`}
              </dd>
            </div>
            {result.duration != null && (
              <div>
                <dt>Length</dt>
                <dd>
                  {formatTime(result.duration)}
                  {result.fps ? `, ${result.frames} frames at ${Number(result.fps.toFixed(2))} fps` : ''}
                </dd>
              </div>
            )}
            <div>
              <dt>Codec</dt>
              <dd>{result.codecs}</dd>
            </div>
          </dl>
          {result.notes.map((note) => (
            <Notice key={note} tone="info">
              {note}
            </Notice>
          ))}
          {!canSave && (
            <Notice tone="warn">Saving files isn't available in this view. Open the app in its own browser tab to save.</Notice>
          )}
          {saved && <p className="saved-line">Saved {saved}.</p>}
        </div>
      </div>
      <footer className="dialog-foot">
        <Button icon={LuRotateCcw} onClick={onAgain}>
          Export something else
        </Button>
        <Button onClick={onClose}>Close</Button>
        <Button variant="gradient" icon={LuDownload} disabled={!canSave} onClick={onSave} className={cx(saved && 'is-done')}>
          {saved ? 'Save again' : 'Save file'}
        </Button>
      </footer>
    </>
  );
}

function EmptyExport({ onClose }: { onClose: () => void }) {
  return (
    <div className="dialog-body empty-export">
      <p>There is nothing to export yet. Open an image or video, or try a sample, and the export options will appear here.</p>
      <div className="stack">
        <Button
          variant="primary"
          icon={LuUpload}
          onClick={() => {
            onClose();
            navigate('studio');
            chooseFile();
          }}
        >
          Choose a file
        </Button>
        {DEMOS.map((demo) => (
          <Button
            key={demo.id}
            icon={demo.kind === 'video' ? LuFilm : LuImage}
            onClick={() => {
              onClose();
              navigate('studio');
              void runtime.loadDemo(demo.id);
            }}
          >
            Try the {demo.name.toLowerCase()} sample
          </Button>
        ))}
      </div>
    </div>
  );
}
