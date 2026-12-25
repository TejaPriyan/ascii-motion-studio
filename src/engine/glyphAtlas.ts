/** A texture holding every glyph once, white on transparent, 16 per row. */
import type { FontId } from '../types';
import type { GlyphSet } from './charsets';

export const FONT_STACKS: Record<FontId, { label: string; css: string }> = {
  anonymous: { label: 'Anonymous Pro (built in)', css: '"Anonymous Pro", ui-monospace, monospace' },
  system: {
    label: 'System monospace',
    css: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
  },
  courier: { label: 'Courier', css: '"Courier New", Courier, "Liberation Mono", monospace' },
  consolas: { label: 'Consolas', css: 'Consolas, "Lucida Console", "DejaVu Sans Mono", monospace' },
  dejavu: { label: 'DejaVu Sans Mono', css: '"DejaVu Sans Mono", "Bitstream Vera Sans Mono", monospace' },
};

export interface Atlas {
  canvas: HTMLCanvasElement;
  pitchW: number;
  pitchH: number;
  glyphW: number;
  glyphH: number;
  key: string;
}

export interface AtlasRequest {
  set: GlyphSet;
  /** Cell size in output pixels. */
  cellW: number;
  cellH: number;
  font: FontId;
  bold: boolean;
  /** Glyph size relative to the cell, 1 = fills the line height. */
  scale: number;
}

function slotSize(req: AtlasRequest): { w: number; h: number } {
  const oversample = req.cellH < 16 ? 2 : 1;
  return {
    w: Math.max(3, Math.min(120, Math.round(req.cellW * oversample))),
    h: Math.max(5, Math.min(120, Math.round(req.cellH * oversample))),
  };
}

export function atlasKey(req: AtlasRequest): string {
  const { w, h } = slotSize(req);
  return `${w}x${h}|${req.font}|${req.bold ? 1 : 0}|${req.scale.toFixed(3)}|${req.set.key}`;
}

export function buildAtlas(req: AtlasRequest): Atlas {
  const { w, h } = slotSize(req);
  const pitchW = w + 2;
  const pitchH = h + 2;
  const canvas = document.createElement('canvas');
  canvas.width = pitchW * 16;
  canvas.height = pitchH * Math.ceil(req.set.glyphs.length / 16);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  const family = FONT_STACKS[req.font].css;
  ctx.font = `${req.bold ? 700 : 400} ${(h * req.scale).toFixed(2)}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  req.set.glyphs.forEach((glyph, i) => {
    if (glyph === ' ') return;
    const x = (i % 16) * pitchW + 1;
    const y = Math.floor(i / 16) * pitchH + 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (glyph === '█' || glyph === '▓' || glyph === '▒' || glyph === '░') {
      // Draw blocks ourselves so they tile the same way with every font.
      const level = glyph === '█' ? 1 : glyph === '▓' ? 0.75 : glyph === '▒' ? 0.5 : 0.25;
      ctx.globalAlpha = level;
      const pad = Math.max(0, (1 - req.scale) / 2);
      ctx.fillRect(x + w * pad, y + h * pad, w * (1 - pad * 2), h * (1 - pad * 2));
    } else {
      ctx.fillText(glyph, x + w / 2, y + h / 2 + h * 0.03, w * 1.15);
    }
    ctx.restore();
  });
  return { canvas, pitchW, pitchH, glyphW: w, glyphH: h, key: atlasKey(req) };
}
