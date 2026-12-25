import { LuDatabase, LuRotateCcw, LuTrash2 } from 'react-icons/lu';
import { Button, Group, Notice, PanelHead, ProgressBar, Segmented, Slider, Switch } from '../components/controls';
import { PLAYBACK_RATES } from '../engine/transport';
import { useCacheState, useMediaInfo, useStats, useTransportState } from '../hooks/useRuntime';
import { CLIP_SECONDS } from '../presets/ranges';
import { runtime } from '../runtime/studioRuntime';
import { setUi, useApp } from '../store/store';
import { formatBytes, formatTime } from '../utils/format';

export function VideoPanel() {
  const info = useMediaInfo();
  const t = useTransportState();
  const cache = useCacheState();
  const stats = useStats();
  const adaptive = useApp((s) => s.ui.adaptive);
  const autoReduce = useApp((s) => s.ui.autoReduce);
  const transport = runtime.transport;

  if (!info || !t || !transport) {
    return (
      <div className="panel">
        <PanelHead title="Video" />
        <p className="field-hint">Open a video to trim it, change its speed and cache the preview. Still images use the effects clock below once they are loaded.</p>
      </div>
    );
  }

  const isVideo = info.kind === 'video';
  const step = 1 / transport.fps;
  const trimmed = t.start > 0.001 || t.end < t.duration - 0.001;

  return (
    <div className="panel">
      <PanelHead title={isVideo ? 'Video' : 'Animation'} />

      {!isVideo && (
        <Group title="Effects clock">
          <p className="field-hint">
            A still picture has no timeline of its own, so its effects run on a clock. The clip length is used when you export it as video or GIF.
          </p>
          <Slider
            label="Clip length"
            unit=" s"
            value={t.duration}
            {...CLIP_SECONDS}
            defaultValue={6}
            onChange={(seconds) => transport.setDuration(seconds)}
          />
        </Group>
      )}

      <Group title="Playback">
        <Segmented
          label="Playback speed"
          value={t.rate}
          options={PLAYBACK_RATES.map((rate) => ({ value: rate, label: `${rate}×` }))}
          onChange={(rate) => transport.setRate(rate)}
        />
        <Switch label="Loop" checked={t.loop} onChange={(loop) => transport.setLoop(loop)} />
        {info.hasAudio && <Switch label="Play sound" hint="Sound is only for listening here. Choose whether to keep it when you export." checked={!t.muted} onChange={(on) => transport.setMuted(!on)} />}
      </Group>

      {isVideo && (
        <Group title="Trim">
          <p className="field-hint">Looping, caching and export use this range. You can also drag the markers on the timeline.</p>
          <Slider
            label="Start"
            unit=" s"
            value={Math.round(t.start * 100) / 100}
            min={0}
            max={Math.max(step, t.duration - step)}
            step={0.01}
            onChange={(start) => transport.setRange(start, t.end)}
          />
          <Slider
            label="End"
            unit=" s"
            value={Math.round(t.end * 100) / 100}
            min={step}
            max={t.duration}
            step={0.01}
            onChange={(end) => transport.setRange(t.start, end)}
          />
          <div className="inline-row">
            <span className="field-hint">{trimmed ? `Using ${formatTime(t.end - t.start)} of ${formatTime(t.duration)}` : 'Using the whole clip'}</span>
            {trimmed && (
              <Button size="sm" icon={LuRotateCcw} onClick={() => transport.setRange(0, t.duration)}>
                Reset trim
              </Button>
            )}
          </div>
        </Group>
      )}

      {isVideo && (
        <Group title="Smooth playback">
          <Switch
            label="Adaptive preview quality"
            hint="Lowers the preview width while playing if it can't keep up, then restores it when you pause."
            checked={adaptive}
            onChange={(on) => setUi({ adaptive: on })}
          />
          <Switch
            label="Lower the width for large videos"
            hint="Applies 100 columns when you open a long or high-resolution clip."
            checked={autoReduce}
            onChange={(on) => setUi({ autoReduce: on })}
          />
          <p className="field-hint">
            Caching converts the trimmed range ahead of time, so playback only has to draw. Frames stay in memory and are dropped when a look setting changes.
          </p>
          {cache.running ? (
            <div className="stack">
              <ProgressBar value={cache.total ? cache.done / cache.total : null} label="Caching preview frames" tone="violet" />
              <span className="field-hint">
                {cache.done} of {cache.total || '…'} frames
              </span>
              <Button onClick={() => runtime.cancelCache()}>Stop caching</Button>
            </div>
          ) : (
            <Button icon={LuDatabase} onClick={() => void runtime.cachePreview()}>
              Cache preview frames
            </Button>
          )}
          {cache.note && <Notice tone="info">{cache.note}</Notice>}
          {!cache.running && stats && stats.cachedFrames > 0 && (
            <div className="inline-row">
              <span className="field-hint">
                {stats.cachedFrames} frames in memory ({formatBytes(runtime.preview.cache.memory)})
              </span>
              <Button size="sm" icon={LuTrash2} onClick={() => runtime.clearFrameCache()}>
                Clear
              </Button>
            </div>
          )}
        </Group>
      )}
    </div>
  );
}
