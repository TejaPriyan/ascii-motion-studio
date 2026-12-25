/** Fallback for browsers without WebGL 2. Draws the glyphs; pixel effects are unavailable. */
import { rgbToHex } from './colorEngine';
import { FONT_STACKS } from './glyphAtlas';
import type { AsciiBackend, RenderInput } from './glRenderer';

export class Canvas2DRenderer implements AsciiBackend {
  readonly canvas: HTMLCanvasElement;
  readonly pixelEffects = false;
  private ctx: CanvasRenderingContext2D;

  constructor() {
    this.canvas = document.createElement('canvas');
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  render(input: RenderInput): void {
    const { canvas, ctx } = this;
    if (canvas.width !== input.width) canvas.width = input.width;
    if (canvas.height !== input.height) canvas.height = input.height;
    ctx.clearRect(0, 0, input.width, input.height);
    if (!input.transparent) {
      ctx.fillStyle = rgbToHex(...input.background);
      ctx.fillRect(0, 0, input.width, input.height);
    }
    const { content, cols, rows, grid } = input;
    const cw = content.w / cols;
    const ch = content.h / rows;
    ctx.font = `${input.font.bold ? 700 : 400} ${(ch * input.font.scale).toFixed(2)}px ${
      FONT_STACKS[input.font.font].css
    }`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const o = (y * cols + x) * 4;
        const glyph = input.glyphs.glyphs[grid[o + 3]!] ?? ' ';
        const left = content.x + x * cw;
        const top = content.y + y * ch;
        const color = `rgb(${grid[o]},${grid[o + 1]},${grid[o + 2]})`;
        if (input.backdrop > 0) {
          ctx.globalAlpha = input.backdrop;
          ctx.fillStyle = color;
          ctx.fillRect(left, top, cw + 0.5, ch + 0.5);
          ctx.globalAlpha = 1;
        }
        if (glyph === ' ') continue;
        ctx.fillStyle = color;
        ctx.fillText(glyph, left + cw / 2, top + ch / 2, cw * 1.15);
      }
    }
  }

  reset(): void {}

  dispose(): void {
    this.canvas.width = this.canvas.height = 1;
  }
}
