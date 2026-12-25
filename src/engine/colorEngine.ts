import type { ColorMode } from '../types';

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = /^[0-9a-fA-F]{6}$/.test(h) ? parseInt(h, 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Perceived brightness, 0 – 255. */
export function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export const RGB_GRADIENT_STOPS: string[] = ['#ff3b6b', '#9b5cff', '#22d3ee'];

export interface ColorParams {
  mode: ColorMode;
  mono: string;
  tint: string;
  gradient: string[];
  gradientAngle: number;
  palette: string[];
  /** 1 keeps the source color. */
  intensity: number;
}

/** Writes the glyph color for one cell into `out` at `offset`. */
export type Colorizer = (
  r: number,
  g: number,
  b: number,
  l: number,
  col: number,
  row: number,
  out: Uint8Array,
  offset: number,
) => void;

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

export function createColorizer(p: ColorParams, cols: number, rows: number): Colorizer {
  const k = p.intensity;
  const mono = hexToRgb(p.mono);
  const tint = hexToRgb(p.tint);
  const green: RGB = [46, 255, 110];
  const red: RGB = [255, 52, 72];
  const blue: RGB = [56, 164, 255];
  const stopsHex = p.mode === 'gradient' ? RGB_GRADIENT_STOPS : p.gradient;
  const stops = (stopsHex.length >= 2 ? stopsHex : RGB_GRADIENT_STOPS).map(hexToRgb);
  const palette = (p.palette.length ? p.palette : ['#ffffff']).map(hexToRgb);

  const angle = ((p.mode === 'gradient' ? 35 : p.gradientAngle) * Math.PI) / 180;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const norm = Math.abs(dx) + Math.abs(dy) || 1;

  const emit = (r: number, g: number, b: number, out: Uint8Array, o: number) => {
    if (k !== 1) {
      const l = luma(r, g, b);
      if (k < 1) {
        const grey = l * 0.5;
        r = grey + (r - grey) * k;
        g = grey + (g - grey) * k;
        b = grey + (b - grey) * k;
      } else {
        const sat = 1 + (k - 1) * 0.9;
        const val = 1 + (k - 1) * 0.6;
        r = (l + (r - l) * sat) * val;
        g = (l + (g - l) * sat) * val;
        b = (l + (b - l) * sat) * val;
      }
    }
    out[o] = clamp255(r);
    out[o + 1] = clamp255(g);
    out[o + 2] = clamp255(b);
  };

  // Tinted modes keep a brightness floor so shadow glyphs stay readable.
  const tinted = (c: RGB, l: number, out: Uint8Array, o: number) => {
    const s = 0.22 + 0.78 * (l / 255);
    emit(c[0] * s, c[1] * s, c[2] * s, out, o);
  };

  switch (p.mode) {
    case 'original':
      return (r, g, b, _l, _c, _r, out, o) => emit(r, g, b, out, o);
    case 'mono':
      return (_r, _g, _b, _l, _c, _row, out, o) => emit(mono[0], mono[1], mono[2], out, o);
    case 'grayscale':
      return (_r, _g, _b, l, _c, _row, out, o) => emit(l, l, l, out, o);
    case 'rgb':
      // Sub-pixel mosaic: neighbouring cells carry the red, green or blue channel.
      return (r, g, b, l, col, row, out, o) => {
        const ch = (col + row) % 3;
        const lift = l * 0.4;
        emit(
          ch === 0 ? r * 1.2 + lift : r * 0.1,
          ch === 1 ? g * 1.2 + lift : g * 0.1,
          ch === 2 ? b * 1.2 + lift : b * 0.1,
          out,
          o,
        );
      };
    case 'green':
      return (_r, _g, _b, l, _c, _row, out, o) => tinted(green, l, out, o);
    case 'red':
      return (_r, _g, _b, l, _c, _row, out, o) => tinted(red, l, out, o);
    case 'blue':
      return (_r, _g, _b, l, _c, _row, out, o) => tinted(blue, l, out, o);
    case 'custom':
      return (_r, _g, _b, l, _c, _row, out, o) => tinted(tint, l, out, o);
    case 'gradient':
    case 'customGradient':
      return (_r, _g, _b, l, col, row, out, o) => {
        const nx = cols > 1 ? col / (cols - 1) - 0.5 : 0;
        const ny = rows > 1 ? row / (rows - 1) - 0.5 : 0;
        const t = Math.max(0, Math.min(1, (nx * dx + ny * dy) / norm + 0.5));
        const pos = t * (stops.length - 1);
        const i = Math.min(stops.length - 2, Math.floor(pos));
        const f = pos - i;
        const a = stops[i]!;
        const z = stops[i + 1]!;
        const s = 0.5 + 0.75 * (l / 255);
        emit(
          (a[0] + (z[0] - a[0]) * f) * s,
          (a[1] + (z[1] - a[1]) * f) * s,
          (a[2] + (z[2] - a[2]) * f) * s,
          out,
          o,
        );
      };
    case 'palette':
      return (r, g, b, _l, _c, _row, out, o) => {
        let best = palette[0]!;
        let bestD = Infinity;
        for (let i = 0; i < palette.length; i++) {
          const c = palette[i]!;
          const dr = r - c[0];
          const dg = g - c[1];
          const db = b - c[2];
          const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
        emit(best[0], best[1], best[2], out, o);
      };
  }
}
