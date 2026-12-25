import { useEffect, useRef, useState } from 'react';
import {
  LuFileDown,
  LuFileUp,
  LuFilm,
  LuImage,
  LuLoader,
  LuRefreshCw,
  LuRotateCcw,
  LuShieldCheck,
  LuTrash2,
  LuUpload,
  LuVolume2,
} from 'react-icons/lu';
import { Button, Group, Notice, PanelHead, ProgressBar } from '../components/controls';
import { DEMOS } from '../engine/demoAssets';
import { useMediaState } from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';
import { clearHistory, deleteStoredData, setSettings, useApp } from '../store/store';
import { LIMITS } from '../utils/fileUtils';
import { formatBytes, formatTime } from '../utils/format';
import { chooseFile, loadProjectSettings, resetEverything, saveProjectSettings } from './actions';

/** First press arms the button, a second press within a few seconds does it. */
function useArm(timeout = 3500) {
  const [armed, setArmed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    armed,
    press(action: () => void) {
      if (armed) {
        window.clearTimeout(timer.current);
        setArmed(false);
        action();
      } else {
        setArmed(true);
        timer.current = window.setTimeout(() => setArmed(false), timeout);
      }
    },
  };
}

const FPS_NOTE = { container: 'from the file', measured: 'measured from playback', assumed: 'assumed, the file does not say', none: '' } as const;

export function MediaPanel() {
  const { info, loading, error } = useMediaState();
  const history = useApp((s) => s.history);
  const columns = useApp((s) => s.project.settings.columns);
  const clear = useArm();
  const wipe = useArm();
  const busy = loading !== null;

  return (
    <div className="panel">
      <PanelHead title="Media" />

      {loading ? (
        <div className="load-card" role="status">
          <div className="load-head">
            <LuLoader size={18} className="spin" aria-hidden="true" />
            <strong title={loading.name}>{loading.name}</strong>
          </div>
          <ProgressBar value={loading.fraction} label={`Loading ${loading.name}`} tone="cyan" />
          <span className="load-stage">{loading.stage}</span>
        </div>
      ) : info ? (
        <div className="file-card">
          <div className="file-top">
            <img className="file-thumb" src={info.thumbnail} alt="" width={64} height={64} />
            <div className="file-name">
              <strong title={info.name}>{info.name}</strong>
              <span>{info.isDemo ? 'Built-in sample' : info.kind === 'video' ? 'Video' : 'Image'}</span>
            </div>
          </div>
          <dl className="meta">
            <div>
              <dt>Size</dt>
              <dd>{info.isDemo ? 'Generated here' : formatBytes(info.size)}</dd>
            </div>
            <div>
              <dt>Dimensions</dt>
              <dd>
                {info.width} × {info.height}
              </dd>
            </div>
            {info.kind === 'video' && (
              <>
                <div>
                  <dt>Length</dt>
                  <dd>{formatTime(info.duration)}</dd>
                </div>
                <div>
                  <dt>Frame rate</dt>
                  <dd title={FPS_NOTE[info.fpsSource]}>
                    {info.fps} fps{info.fpsSource !== 'container' ? ` (${FPS_NOTE[info.fpsSource]})` : ''}
                  </dd>
                </div>
                <div>
                  <dt>Codec</dt>
                  <dd>{info.codec || 'Unknown'}</dd>
                </div>
                <div>
                  <dt>Sound</dt>
                  <dd>{info.hasAudio ? 'Yes' : 'None'}</dd>
                </div>
              </>
            )}
          </dl>
          <div className="file-actions">
            <Button size="sm" icon={LuRefreshCw} disabled={busy} onClick={chooseFile}>
              Replace
            </Button>
            <Button size="sm" variant="danger" icon={LuTrash2} onClick={() => runtime.removeMedia()}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" className="dropzone" onClick={chooseFile}>
          <LuUpload size={22} aria-hidden="true" />
          <span className="dz-title">Drop a file here or browse</span>
          <span className="dz-sub">Images: JPG, PNG, WEBP, BMP, up to {formatBytes(LIMITS.imageBytes)}</span>
          <span className="dz-sub">Video: MP4, MOV, WEBM, up to {formatBytes(LIMITS.videoBytes)}</span>
        </button>
      )}

      {error && (
        <Notice tone="error" action={<button type="button" className="icon-btn" aria-label="Dismiss the message" onClick={() => runtime.dismissError()}>×</button>}>
          {error}
        </Notice>
      )}

      {info?.warnings.map((warning) => (
        <Notice
          key={warning}
          tone="warn"
          action={
            columns > 100 && info.kind === 'video' ? (
              <Button size="sm" onClick={() => setSettings({ columns: 100 })}>
                Use 100 columns
              </Button>
            ) : undefined
          }
        >
          {warning}
        </Notice>
      ))}

      {info?.kind === 'video' && info.hasAudio && (
        <p className="field-hint with-icon">
          <LuVolume2 size={14} aria-hidden="true" /> This video has sound. It plays muted until you turn it on in the timeline.
        </p>
      )}

      <Group title="Samples" defaultOpen={!info}>
        <p className="field-hint">Made in your browser, so you can try everything without a file.</p>
        <div className="stack">
          {DEMOS.map((demo) => (
            <Button key={demo.id} icon={demo.kind === 'video' ? LuFilm : LuImage} disabled={busy} onClick={() => void runtime.loadDemo(demo.id)}>
              {demo.name}
              <span className="btn-sub">{demo.kind === 'video' ? 'video with sound' : 'image'}</span>
            </Button>
          ))}
        </div>
      </Group>

      <Group title="Project settings">
        <p className="field-hint">Settings are saved on this device as you work. A project file holds the look only, never your media.</p>
        <div className="stack">
          <Button icon={LuFileDown} onClick={() => void saveProjectSettings()}>
            Save settings to a file
          </Button>
          <Button icon={LuFileUp} onClick={loadProjectSettings}>
            Load settings from a file
          </Button>
          <Button icon={LuRotateCcw} onClick={resetEverything}>
            Reset all settings
          </Button>
          <Button
            variant="danger"
            icon={LuTrash2}
            onClick={() =>
              clear.press(() => {
                runtime.clearProject();
              })
            }
          >
            {clear.armed ? 'Press again to clear the project' : 'Clear project'}
          </Button>
        </div>
        <p className="field-hint">Clearing removes the loaded file, resets every setting and empties the history.</p>
      </Group>

      <Group title="History" defaultOpen={false} action={history.length ? <button type="button" className="link-btn" onClick={clearHistory}>Clear</button> : undefined}>
        {history.length === 0 ? (
          <p className="field-hint">Files you open and files you export show up here.</p>
        ) : (
          <ol className="history">
            {history.map((h) => (
              <li key={h.id} data-kind={h.kind}>
                <time dateTime={new Date(h.at).toISOString()}>{new Date(h.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                <span>{h.text}</span>
              </li>
            ))}
          </ol>
        )}
      </Group>

      <Group title="Privacy" defaultOpen={false}>
        <p className="field-hint with-icon">
          <LuShieldCheck size={14} aria-hidden="true" />
          Files are read, converted and exported on this device. Nothing is uploaded and no account or key is needed.
        </p>
        <p className="field-hint">
          The browser keeps your settings, saved presets and a short log of the file names you opened and exported. It never keeps your media, which is gone when you close or reload the tab.
        </p>
        <Button
          variant="danger"
          icon={LuTrash2}
          onClick={() =>
            wipe.press(() => {
              deleteStoredData();
            })
          }
        >
          {wipe.armed ? 'Press again to delete saved data' : 'Delete saved settings and presets'}
        </Button>
      </Group>
    </div>
  );
}
