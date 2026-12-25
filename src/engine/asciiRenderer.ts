/**
 * Image → character grid.
 *
 * A grid is `cols × rows × 4` bytes: red, green, blue, glyph index.
 * This module is pure so the worker and the main-thread fallback share it.
 */
import { createColorizer, hexToRgb, luma, type ColorParams } from './colorEngine';
import { adjustColors, downsample2x, sharpen, sobel, type Adjustments } from './imageProcessor';

export interface ConvertParams {
  cols: number;
  rows: number;
  rampSize: number;
  edgeStart: number;
  /** 0 … 100, 50 = linear mapping. */
  density: number;
  invert: boolean;
  edges: boolean;
  edgeStrength: number;
  background: string;
  adjustments: Adjustments;
  color: ColorParams;
}

export function isLightBackground(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return luma(r, g, b) > 140;
}

/** Map brightness (0 – 255) to a position in a sparse → dense ramp. */
export function brightnessToIndex(
  brightness: number,
  rampSize: number,
  density: number,
  flip: boolean,
): number {
  let v = brightness / 255;
  if (flip) v = 1 - v;
  v = Math.pow(Math.max(0, Math.min(1, v)), Math.pow(2.5, (50 - density) / 50));
  return Math.round(v * (rampSize - 1));
}

/**
 * @param sample RGBA pixels at exactly twice the grid size (`cols*2 × rows*2`).
 */
export function convertToGrid(sample: Uint8ClampedArray | Uint8Array, p: ConvertParams): Uint8Array {
  const { cols, rows } = p;
  const count = cols * rows;
  const light = isLightBackground(p.background);
  // A light background wants dense glyphs for dark pixels.
  const flip = p.invert !== light;

  const rgb = new Float32Array(count * 3);
  downsample2x(sample, cols, rows, rgb, light ? 255 : 0);
  sharpen(rgb, cols, rows, p.adjustments.sharpness);
  adjustColors(rgb, count, p.adjustments);

  const lum = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    lum[i] = 0.299 * rgb[i * 3]! + 0.587 * rgb[i * 3 + 1]! + 0.114 * rgb[i * 3 + 2]!;
  }

  let mag: Float32Array | null = null;
  let dir: Uint8Array | null = null;
  if (p.edges) {
    mag = new Float32Array(count);
    dir = new Uint8Array(count);
    sobel(lum, cols, rows, mag, dir);
  }
  const strength = p.edgeStrength / 100;
  const threshold = 0.42 - 0.34 * strength;

  const grid = new Uint8Array(count * 4);
  const colorize = createColorizer(p.color, cols, rows);
  const exponent = Math.pow(2.5, (50 - p.density) / 50);
  const top = p.rampSize - 1;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      const o = i * 4;
      const l = lum[i]!;
      let r = rgb[i * 3]!;
      let g = rgb[i * 3 + 1]!;
      let b = rgb[i * 3 + 2]!;
      let v = l / 255;
      if (flip) v = 1 - v;

      let edgeGlyph = -1;
      if (mag && dir) {
        if (mag[i]! > threshold) {
          edgeGlyph = p.edgeStart + dir[i]!;
          const boost = 1 + strength * 0.6;
          r = Math.min(255, r * boost + 30 * strength);
          g = Math.min(255, g * boost + 30 * strength);
          b = Math.min(255, b * boost + 30 * strength);
        } else {
          // Fade flat areas so the outlines carry the picture.
          v *= 1 - strength;
          const dim = 1 - strength * 0.65;
          r *= dim;
          g *= dim;
          b *= dim;
        }
      }

      colorize(r, g, b, luma(r, g, b), col, row, grid, o);
      grid[o + 3] =
        edgeGlyph >= 0 ? edgeGlyph : Math.round(Math.pow(v < 0 ? 0 : v > 1 ? 1 : v, exponent) * top);
    }
  }
  return grid;
}
