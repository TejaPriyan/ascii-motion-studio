/** Works out the grid size, the source crop and the output pixel size. */
import type { AspectId, FrameSettings, Rect, Settings } from '../types';

export interface Layout {
  /** Region of the source that is sampled. */
  crop: Rect;
  cols: number;
  rows: number;
  width: number;
  height: number;
  /** Region of the output the grid is drawn into. */
  content: Rect;
}

export type OutputSize =
  | { longSide: number; snap?: boolean }
  | { width: number; height: number };

export const ASPECTS: Record<Exclude<AspectId, 'source'>, number> = {
  '9:16': 9 / 16,
  '4:5': 4 / 5,
  '1:1': 1,
  '16:9': 16 / 9,
};

/** Width of a monospace character relative to the line height. */
export const GLYPH_ASPECT = 0.6;

export const MAX_ROWS = 400;

const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);

export function computeGrid(
  srcW: number,
  srcH: number,
  settings: Settings,
  frame: FrameSettings,
  columns = settings.columns,
): { crop: Rect; cols: number; rows: number; aspect: number } {
  const frameAspect = frame.aspect === 'source' ? null : ASPECTS[frame.aspect];
  let crop: Rect = { x: 0, y: 0, w: srcW, h: srcH };
  if (frameAspect && frame.fit === 'cover') {
    const source = srcW / srcH;
    if (source > frameAspect) {
      const w = srcH * frameAspect;
      crop = { x: (srcW - w) / 2, y: 0, w, h: srcH };
    } else {
      const h = srcW / frameAspect;
      crop = { x: 0, y: (srcH - h) / 2, w: srcW, h };
    }
  }
  const cellAspect = GLYPH_ASPECT * settings.spacing;
  const cols = Math.max(10, Math.round(columns));
  // A reduced preview width shrinks a manual height by the same ratio.
  let rows = settings.autoRows
    ? Math.round((cols * cellAspect) / (crop.w / crop.h))
    : Math.round((settings.rows * cols) / settings.columns);
  rows = Math.max(4, Math.min(MAX_ROWS, rows));
  return { crop, cols, rows, aspect: (cols * cellAspect) / rows };
}

export function computeLayout(
  srcW: number,
  srcH: number,
  settings: Settings,
  frame: FrameSettings,
  size: OutputSize,
  columns?: number,
): Layout {
  const grid = computeGrid(srcW, srcH, settings, frame, columns);
  const frameAspect = frame.aspect === 'source' ? null : ASPECTS[frame.aspect];

  let width: number;
  let height: number;
  if ('width' in size) {
    width = size.width;
    height = size.height;
  } else {
    const aspect = frameAspect ?? grid.aspect;
    if (aspect >= 1) {
      width = size.longSide;
      height = size.longSide / aspect;
    } else {
      height = size.longSide;
      width = size.longSide * aspect;
    }
    if (size.snap && !frameAspect) {
      const cell = Math.max(2, Math.round(width / grid.cols));
      width = cell * grid.cols;
      height = width / grid.aspect;
    }
    width = even(width);
    height = even(height);
  }

  let content: Rect = { x: 0, y: 0, w: width, h: height };
  const outAspect = width / height;
  // Absorb rounding differences; otherwise fit the grid inside the frame.
  if (Math.abs(grid.aspect / outAspect - 1) > 0.03) {
    if (grid.aspect > outAspect) {
      const h = width / grid.aspect;
      content = { x: 0, y: (height - h) / 2, w: width, h };
    } else {
      const w = height * grid.aspect;
      content = { x: (width - w) / 2, y: 0, w, h: height };
    }
  }

  return { crop: grid.crop, cols: grid.cols, rows: grid.rows, width, height, content };
}
