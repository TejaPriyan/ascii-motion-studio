/**
 * Grid + settings + time → finished frame. Preview, export and thumbnails all go
 * through here, so what you see is what you download.
 */
import type { FrameSettings, Settings } from '../types';
import { Canvas2DRenderer } from './canvas2dRenderer';
import type { GlyphSet } from './charsets';
import { hexToRgb } from './colorEngine';
import { computePixelFx } from './effectsEngine';
import { GLRenderer, type AsciiBackend } from './glRenderer';
import { applyGridEffects, hasGridEffects } from './gridEffects';
import type { Layout } from './layout';
import { drawOverlays, type Timeline } from './overlays';

export function createBackend(): AsciiBackend {
  try {
    return new GLRenderer();
  } catch {
    return new Canvas2DRenderer();
  }
}

export interface ComposeInput {
  grid: Uint8Array;
  layout: Layout;
  settings: Settings;
  glyphs: GlyphSet;
  /** Effect clock in seconds. */
  time: number;
  frame: FrameSettings;
  timeline: Timeline | null;
  transparent?: boolean;
}

export class FrameComposer {
  readonly backend: AsciiBackend;
  private scratch = new Uint8Array(0);

  constructor(backend: AsciiBackend = createBackend()) {
    this.backend = backend;
  }

  /** The character grid exactly as it will be drawn, grid effects included. */
  resolveGrid(input: ComposeInput): Uint8Array {
    const { grid, settings, layout } = input;
    const strength = settings.effectIntensity / 100;
    if (!hasGridEffects(settings.effects, strength)) return grid;
    if (this.scratch.length !== grid.length) this.scratch = new Uint8Array(grid.length);
    applyGridEffects(grid, this.scratch, {
      cols: layout.cols,
      rows: layout.rows,
      glyphs: input.glyphs,
      time: input.time,
      effects: settings.effects,
      speed: settings.animationSpeed / 100,
      strength,
    });
    return this.scratch;
  }

  compose(target: HTMLCanvasElement, input: ComposeInput): void {
    const { layout, settings } = input;
    const grid = this.resolveGrid(input);
    this.backend.render({
      grid,
      cols: layout.cols,
      rows: layout.rows,
      width: layout.width,
      height: layout.height,
      content: layout.content,
      glyphs: input.glyphs,
      font: { font: settings.font, bold: settings.bold, scale: settings.fontSize / 12 },
      background: hexToRgb(settings.background),
      backdrop: settings.backdrop / 100,
      transparent: input.transparent ?? false,
      fx: computePixelFx(settings, input.time),
    });
    if (target.width !== layout.width) target.width = layout.width;
    if (target.height !== layout.height) target.height = layout.height;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, layout.width, layout.height);
    ctx.drawImage(this.backend.canvas, 0, 0, layout.width, layout.height);
    if (input.timeline) {
      drawOverlays(ctx, layout.width, layout.height, input.frame, input.timeline);
    }
  }

  dispose(): void {
    this.backend.dispose();
  }
}
