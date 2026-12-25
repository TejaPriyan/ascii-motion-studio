import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useMemo, useRef } from 'react';
import { LuPause, LuPlay, LuRepeat, LuSquare, LuStepBack, LuStepForward, LuVolume2, LuVolumeX } from 'react-icons/lu';
import { IconButton } from '../components/controls';
import { PLAYBACK_RATES } from '../engine/transport';
import { useCacheState, useMediaInfo, useStats, useTransportState } from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';
import { formatTime } from '../utils/format';

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function Timeline() {
  const info = useMediaInfo();
  const t = useTransportState();
  const stats = useStats();
  const caching = useCacheState();
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: 'scrub' | 'start' | 'end'; resume: boolean } | null>(null);

  const cachedRuns = useMemo(
    () => runtime.preview.cache.ranges(),
    // The stats tick and the caching progress are what tell us the cache changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats?.cachedFrames, caching.done, info?.id],
  );

  const transport = runtime.transport;
  if (!info || !t || !transport) {
    return (
      <div className="timeline" data-empty>
        <div className="tl-row">
          <IconButton icon={LuPlay} label="Play" disabled />
          <span className="time">00:00.00</span>
          <span className="time-total">/ 00:00.00</span>
          <span className="tl-hint">Load an image or video to use the timeline.</span>
        </div>
      </div>
    );
  }

  const isVideo = info.kind === 'video';
  const fps = transport.fps;
  const duration = Math.max(0.001, t.duration);
  const frame = Math.floor(t.time * fps + 0.001) + 1;
  const frames = Math.max(1, Math.ceil(duration * fps - 0.001));
  const trimmed = isVideo && (t.start > 0.001 || t.end < t.duration - 0.001);

  const timeAt = (clientX: number) => {
    const rect = trackRef.current!.getBoundingClientRect();
    return clamp01((clientX - rect.left) / rect.width) * duration;
  };

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const handle = (e.target as HTMLElement).dataset.handle;
    const kind = handle === 'start' ? 'start' : handle === 'end' ? 'end' : 'scrub';
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { kind, resume: transport.snapshot.playing };
    if (kind === 'scrub') {
      transport.pause();
      transport.seek(timeAt(e.clientX));
    }
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const time = timeAt(e.clientX);
    const { start, end } = transport.snapshot;
    if (d.kind === 'scrub') transport.seek(time);
    else if (d.kind === 'start') transport.setRange(Math.min(time, end - 1 / fps), end);
    else transport.setRange(start, Math.max(time, start + 1 / fps));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === 'scrub' && d.resume) void transport.play();
  };

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const jump = e.shiftKey ? Math.max(1, Math.round(fps)) : 1;
    if (e.key === 'ArrowLeft') transport.step(-jump);
    else if (e.key === 'ArrowRight') transport.step(jump);
    else if (e.key === 'Home') transport.seek(t.start);
    else if (e.key === 'End') transport.seek(t.end);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const pct = (seconds: number) => `${clamp01(seconds / duration) * 100}%`;

  return (
    <div className="timeline">
      <div className="tl-row">
        <div className="tl-group" role="group" aria-label="Playback">
          <IconButton
            icon={t.playing ? LuPause : LuPlay}
            label={t.playing ? 'Pause (Space)' : 'Play (Space)'}
            className="play-btn"
            size={18}
            onClick={() => transport.toggle()}
          />
          <IconButton icon={LuSquare} label="Stop and return to the start" size={15} onClick={() => transport.stop()} />
          <IconButton icon={LuStepBack} label="Previous frame (←)" onClick={() => transport.step(-1)} />
          <IconButton icon={LuStepForward} label="Next frame (→)" onClick={() => transport.step(1)} />
          <IconButton icon={LuRepeat} label={t.loop ? 'Loop: on (L)' : 'Loop: off (L)'} active={t.loop} onClick={() => transport.setLoop(!t.loop)} />
        </div>

        <div className="tl-times" aria-live="off">
          <span className="time">{formatTime(t.time)}</span>
          <span className="time-total">/ {formatTime(t.duration)}</span>
          {isVideo ? (
            <span className="tl-frame">
              Frame {Math.min(frame, frames)} of {frames}
            </span>
          ) : (
            <span className="tl-frame">Effects clock</span>
          )}
        </div>

        <div className="tl-spacer" />

        <div className="tl-group">
          <label className="tl-speed">
            <span className="sr-only">Playback speed</span>
            <select
              value={t.rate}
              aria-label="Playback speed"
              onChange={(e) => transport.setRate(Number(e.target.value))}
            >
              {PLAYBACK_RATES.map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
          </label>
          {info.hasAudio && (
            <IconButton
              icon={t.muted ? LuVolumeX : LuVolume2}
              label={t.muted ? 'Sound is off. Turn it on (M)' : 'Sound is on. Turn it off (M)'}
              active={!t.muted}
              onClick={() => transport.setMuted(!t.muted)}
            />
          )}
        </div>
      </div>

      <div
        className="scrub"
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 100) / 100}
        aria-valuenow={Math.round(t.time * 100) / 100}
        aria-valuetext={`${formatTime(t.time)} of ${formatTime(t.duration)}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        <div className="scrub-track">
          {isVideo &&
            cachedRuns.map(([a, b]) => (
              <span
                key={a}
                className="scrub-cached"
                style={{ left: pct(a / fps), width: `${clamp01(((b - a + 1) / fps) / duration) * 100}%` }}
              />
            ))}
          {trimmed && (
            <>
              <span className="scrub-dim" style={{ left: 0, width: pct(t.start) }} />
              <span className="scrub-dim" style={{ left: pct(t.end), right: 0 }} />
            </>
          )}
          <span className="scrub-fill" style={{ width: pct(t.time) }} />
        </div>
        {isVideo && (
          <>
            <span className="trim-handle" data-handle="start" style={{ left: pct(t.start) }} title="Drag to trim the start" />
            <span className="trim-handle" data-handle="end" style={{ left: pct(t.end) }} title="Drag to trim the end" />
          </>
        )}
        <span className="playhead" style={{ left: pct(t.time) }} />
      </div>
    </div>
  );
}
