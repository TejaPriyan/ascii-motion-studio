import { useEffect, useRef, useState } from 'react';
import { thumbnails, type ThumbSource } from '../engine/thumbnails';
import type { Settings } from '../types';
import { cx } from '../utils/cx';

/** A real rendering of `settings` applied to `source`, drawn by the same engine as the preview. */
export function ThumbCanvas({
  settings,
  source,
  columns = 64,
  longSide = 320,
  time,
  className,
  label,
}: {
  settings: Settings;
  source: ThumbSource | null;
  columns?: number;
  longSide?: number;
  time?: number;
  className?: string;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  // 4:5 artwork: width is 0.8 of the long side, which is what the renderer produces.
  const width = Math.round((longSide * 0.8) / 2) * 2;

  useEffect(() => {
    const canvas = ref.current;
    if (!source || !canvas) return;
    let stale = false;
    thumbnails
      .render(source, settings, canvas, { columns, longSide, time, cancelled: () => stale })
      .then(() => !stale && setReady(true))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [source, settings, columns, longSide, time]);

  return (
    <canvas
      ref={ref}
      className={cx('thumb', ready && 'is-ready', className)}
      width={width}
      height={longSide}
      role="img"
      aria-label={label}
    />
  );
}
