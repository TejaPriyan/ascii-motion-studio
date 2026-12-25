/** Pure pixel maths. Runs inside the conversion worker and on the main thread as a fallback. */

export interface Adjustments {
  /** -100 … 100 */
  brightness: number;
  /** -100 … 100 */
  contrast: number;
  /** 0 … 200, 100 = unchanged */
  saturation: number;
  /** 0.2 … 3 */
  gamma: number;
  /** 0 … 100 */
  sharpness: number;
}

/**
 * Average 2×2 blocks of an RGBA buffer into one RGB value per cell.
 * Transparent pixels are composited over `matte` (0 = black, 255 = white).
 */
export function downsample2x(
  src: Uint8ClampedArray | Uint8Array,
  cols: number,
  rows: number,
  out: Float32Array,
  matte: number,
): void {
  const stride = cols * 2 * 4;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = y * 2 * stride + x * 8;
      const b = a + stride;
      let r = 0;
      let g = 0;
      let bl = 0;
      for (let i = 0; i < 4; i++) {
        const p = i < 2 ? a + i * 4 : b + (i - 2) * 4;
        const alpha = src[p + 3]! / 255;
        const m = matte * (1 - alpha);
        r += src[p]! * alpha + m;
        g += src[p + 1]! * alpha + m;
        bl += src[p + 2]! * alpha + m;
      }
      const o = (y * cols + x) * 3;
      out[o] = r / 4;
      out[o + 1] = g / 4;
      out[o + 2] = bl / 4;
    }
  }
}

/** Unsharp mask on the cell grid. */
export function sharpen(rgb: Float32Array, cols: number, rows: number, amount: number): void {
  if (amount <= 0) return;
  const k = (amount / 100) * 1.8;
  const src = Float32Array.from(rgb);
  for (let y = 0; y < rows; y++) {
    const up = Math.max(0, y - 1) * cols;
    const mid = y * cols;
    const down = Math.min(rows - 1, y + 1) * cols;
    for (let x = 0; x < cols; x++) {
      const left = Math.max(0, x - 1);
      const right = Math.min(cols - 1, x + 1);
      for (let c = 0; c < 3; c++) {
        const center = src[(mid + x) * 3 + c]!;
        const around =
          (src[(mid + left) * 3 + c]! +
            src[(mid + right) * 3 + c]! +
            src[(up + x) * 3 + c]! +
            src[(down + x) * 3 + c]!) /
          4;
        const v = center + (center - around) * k;
        rgb[(mid + x) * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  }
}

/** Brightness, contrast, gamma and saturation, applied in place. */
export function adjustColors(rgb: Float32Array, count: number, adj: Adjustments): void {
  const bright = (adj.brightness / 100) * 160;
  const c = (adj.contrast / 100) * 200;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  const invGamma = 1 / Math.max(0.05, adj.gamma);
  const lut = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    let v = factor * (i - 128) + 128 + bright;
    v = v < 0 ? 0 : v > 255 ? 255 : v;
    lut[i] = 255 * Math.pow(v / 255, invGamma);
  }
  const sat = adj.saturation / 100;
  for (let i = 0; i < count; i++) {
    const o = i * 3;
    let r = lut[(rgb[o]! + 0.5) | 0]!;
    let g = lut[(rgb[o + 1]! + 0.5) | 0]!;
    let b = lut[(rgb[o + 2]! + 0.5) | 0]!;
    if (sat !== 1) {
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * sat;
      g = l + (g - l) * sat;
      b = l + (b - l) * sat;
      r = r < 0 ? 0 : r > 255 ? 255 : r;
      g = g < 0 ? 0 : g > 255 ? 255 : g;
      b = b < 0 ? 0 : b > 255 ? 255 : b;
    }
    rgb[o] = r;
    rgb[o + 1] = g;
    rgb[o + 2] = b;
  }
}

/**
 * Sobel operator on a luminance field (0 – 255).
 * `mag` is roughly 0 – 1; `dir` is a glyph direction 0 '|', 1 '/', 2 '-', 3 '\'.
 */
export function sobel(
  field: Float32Array,
  cols: number,
  rows: number,
  mag: Float32Array,
  dir?: Uint8Array,
): void {
  for (let y = 0; y < rows; y++) {
    const up = Math.max(0, y - 1) * cols;
    const mid = y * cols;
    const down = Math.min(rows - 1, y + 1) * cols;
    for (let x = 0; x < cols; x++) {
      const l = Math.max(0, x - 1);
      const r = Math.min(cols - 1, x + 1);
      const tl = field[up + l]!;
      const tc = field[up + x]!;
      const tr = field[up + r]!;
      const ml = field[mid + l]!;
      const mr = field[mid + r]!;
      const bl = field[down + l]!;
      const bc = field[down + x]!;
      const br = field[down + r]!;
      const gx = tr + 2 * mr + br - tl - 2 * ml - bl;
      const gy = bl + 2 * bc + br - tl - 2 * tc - tr;
      mag[mid + x] = Math.sqrt(gx * gx + gy * gy) / (4 * 255);
      if (dir) {
        const a = (Math.atan2(gy, gx) + Math.PI) % Math.PI;
        const bin = Math.floor((a + Math.PI / 8) / (Math.PI / 4)) % 4;
        dir[mid + x] = bin;
      }
    }
  }
}
