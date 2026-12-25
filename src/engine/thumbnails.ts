/**
 * Small, finished renderings of the art for the preset gallery. They go through the
 * same converter and composer as the preview, one at a time so a single GPU
 * context and worker serve every card.
 */
import { defaultFrame } from '../presets/defaults';
import type { FrameSettings, Settings } from '../types';
import { BustRenderer, STILL_POSE } from './demoAssets';
import { buildConvertParams, glyphSetFor } from './conversion';
import { Converter } from './converter';
import { FrameComposer } from './frameComposer';
import { computeLayout } from './layout';

export interface ThumbSource {
  key: string;
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface ThumbOptions {
  columns?: number;
  longSide?: number;
  /** Effect clock; picks a moment where animated looks are visibly doing something. */
  time?: number;
  cancelled?: () => boolean;
}

const FRAME: FrameSettings = { ...defaultFrame(), aspect: '4:5', fit: 'cover' };

class ThumbnailRenderer {
  private converter: Converter | null = null;
  private composer: FrameComposer | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  render(src: ThumbSource, settings: Settings, target: HTMLCanvasElement, options: ThumbOptions = {}): Promise<void> {
    const task = this.chain.then(() => (options.cancelled?.() ? undefined : this.draw(src, settings, target, options)));
    this.chain = task.catch(() => undefined);
    return task;
  }

  private async draw(src: ThumbSource, settings: Settings, target: HTMLCanvasElement, options: ThumbOptions) {
    this.converter ??= new Converter();
    this.composer ??= new FrameComposer();
    const columns = options.columns ?? 64;
    const time = options.time ?? 1.1;
    const look: Settings = { ...settings, columns, autoRows: true, quality: 'high' };
    const layout = computeLayout(src.width, src.height, look, FRAME, { longSide: options.longSide ?? 320, snap: true }, columns);
    const glyphs = glyphSetFor(look);
    const params = buildConvertParams(look, layout.cols, layout.rows, glyphs);
    const grid = await this.converter.convert(src.source, layout.crop, params);
    if (options.cancelled?.()) return;
    this.composer.compose(target, {
      grid,
      layout,
      settings: look,
      glyphs,
      time,
      frame: FRAME,
      timeline: { time, duration: 6 },
      transparent: false,
    });
  }
}

export const thumbnails = new ThumbnailRenderer();

/** The built-in portrait, drawn once, for when nothing is loaded. */
export function demoThumbSource(): ThumbSource {
  const width = 240;
  const height = 320;
  const bust = new BustRenderer(width, height);
  try {
    bust.render(STILL_POSE);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(bust.canvas, 0, 0);
    return { key: 'demo', source: canvas, width, height };
  } finally {
    bust.dispose();
  }
}

export async function imageThumbSource(key: string, dataUrl: string): Promise<ThumbSource> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return { key, source: image, width: image.naturalWidth, height: image.naturalHeight };
}
