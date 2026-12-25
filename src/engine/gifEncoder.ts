/**
 * GIF89a encoder: one shared median-cut palette, optional dithering, and frames
 * that only store the pixels which changed. Pure code, so a worker can run it.
 */

export type Dither = 'none' | 'ordered' | 'floyd';

export interface GifOptions {
  width: number;
  height: number;
  /** Palette size including the transparent entry: 32, 64, 128 or 256. */
  colors: number;
  dither: Dither;
  loop: boolean;
}

/* ── palette ────────────────────────────────────────────────────────────── */

interface Bin {
  r: number;
  g: number;
  b: number;
  n: number;
}

interface Bucket {
  bins: Bin[];
  score: number;
  channel: 'r' | 'g' | 'b';
}

function bucket(bins: Bin[]): Bucket {
  let population = 0;
  const min = { r: 255, g: 255, b: 255 };
  const max = { r: 0, g: 0, b: 0 };
  for (const bin of bins) {
    population += bin.n;
    for (const c of ['r', 'g', 'b'] as const) {
      if (bin[c] < min[c]) min[c] = bin[c];
      if (bin[c] > max[c]) max[c] = bin[c];
    }
  }
  // Weight the spread by how visible each channel is.
  const spread = { r: (max.r - min.r) * 0.9, g: max.g - min.g, b: (max.b - min.b) * 0.7 };
  const channel = spread.g >= spread.r && spread.g >= spread.b ? 'g' : spread.r >= spread.b ? 'r' : 'b';
  return { bins, channel, score: bins.length > 1 ? spread[channel] * Math.sqrt(population) : 0 };
}

/** @returns RGB triplets. Entry 0 is always black. */
export function buildPalette(samples: Uint8Array[], colors: number): Uint8Array {
  const count = new Float64Array(32768);
  const sums = [new Float64Array(32768), new Float64Array(32768), new Float64Array(32768)] as const;
  for (const rgba of samples) {
    for (let i = 0; i < rgba.length; i += 4) {
      const r = rgba[i]!;
      const g = rgba[i + 1]!;
      const b = rgba[i + 2]!;
      // Black has its own entry; letting it vote would waste splits.
      if (r < 8 && g < 8 && b < 8) continue;
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      count[key]!++;
      sums[0][key]! += r;
      sums[1][key]! += g;
      sums[2][key]! += b;
    }
  }
  const bins: Bin[] = [];
  for (let key = 0; key < 32768; key++) {
    const n = count[key]!;
    if (n) bins.push({ r: sums[0][key]! / n, g: sums[1][key]! / n, b: sums[2][key]! / n, n });
  }

  const wanted = Math.max(2, colors - 2);
  const buckets: Bucket[] = bins.length ? [bucket(bins)] : [];
  while (buckets.length < wanted) {
    let best = -1;
    for (let i = 0; i < buckets.length; i++) {
      if (buckets[i]!.score > 0 && (best < 0 || buckets[i]!.score > buckets[best]!.score)) best = i;
    }
    if (best < 0) break;
    const { bins: members, channel } = buckets[best]!;
    members.sort((a, b) => a[channel] - b[channel]);
    const half = members.reduce((n, m) => n + m.n, 0) / 2;
    let running = 0;
    let cut = 0;
    while (cut < members.length - 1 && running + members[cut]!.n <= half) running += members[cut++]!.n;
    cut = Math.max(1, cut);
    buckets.splice(best, 1, bucket(members.slice(0, cut)), bucket(members.slice(cut)));
  }

  const palette = new Uint8Array((buckets.length + 1) * 3);
  buckets.forEach(({ bins: members }, i) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (const m of members) {
      r += m.r * m.n;
      g += m.g * m.n;
      b += m.b * m.n;
      n += m.n;
    }
    palette.set([Math.round(r / n), Math.round(g / n), Math.round(b / n)], (i + 1) * 3);
  });
  return palette;
}

/* ── mapping ────────────────────────────────────────────────────────────── */

export class PaletteMapper {
  private cache = new Int16Array(32768).fill(-1);

  constructor(readonly palette: Uint8Array) {
    // Everything under 8 is background: keep it pure black, not the nearest dark shade.
    this.cache[0] = 0;
  }

  nearest(r: number, g: number, b: number): number {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let found = this.cache[key]!;
    if (found >= 0) return found;
    const cr = (r & 0xf8) + 4;
    const cg = (g & 0xf8) + 4;
    const cb = (b & 0xf8) + 4;
    let best = Infinity;
    const p = this.palette;
    for (let i = 0; i < p.length; i += 3) {
      const dr = p[i]! - cr;
      const dg = p[i + 1]! - cg;
      const db = p[i + 2]! - cb;
      const d = 3 * dr * dr + 4 * dg * dg + 2 * db * db;
      if (d < best) {
        best = d;
        found = i / 3;
      }
    }
    this.cache[key] = found;
    return found;
  }
}

const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

export function indexFrame(
  rgba: Uint8Array,
  width: number,
  height: number,
  mapper: PaletteMapper,
  dither: Dither,
): Uint8Array {
  const out = new Uint8Array(width * height);
  const p = mapper.palette;
  if (dither === 'floyd') {
    let current = new Float32Array((width + 2) * 3);
    let next = new Float32Array((width + 2) * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const o = i * 4;
        const e = (x + 1) * 3;
        // Leave true black alone so the background stays clean.
        if (rgba[o]! < 10 && rgba[o + 1]! < 10 && rgba[o + 2]! < 10) {
          out[i] = 0;
          continue;
        }
        const r = clamp(rgba[o]! + current[e]!);
        const g = clamp(rgba[o + 1]! + current[e + 1]!);
        const b = clamp(rgba[o + 2]! + current[e + 2]!);
        const index = mapper.nearest(r, g, b);
        out[i] = index;
        const error = [r - p[index * 3]!, g - p[index * 3 + 1]!, b - p[index * 3 + 2]!];
        for (let c = 0; c < 3; c++) {
          const v = error[c]! * 0.85;
          current[e + 3 + c]! += (v * 7) / 16;
          next[e - 3 + c]! += (v * 3) / 16;
          next[e + c]! += (v * 5) / 16;
          next[e + 3 + c]! += v / 16;
        }
      }
      [current, next] = [next, current];
      next.fill(0);
    }
    return out;
  }
  const spread = dither === 'ordered' ? 36 : 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const o = i * 4;
      let r = rgba[o]!;
      let g = rgba[o + 1]!;
      let b = rgba[o + 2]!;
      if (spread && (r >= 10 || g >= 10 || b >= 10)) {
        const t = (BAYER[(y & 7) * 8 + (x & 7)]! / 64 - 0.5) * spread;
        r = clamp(r + t);
        g = clamp(g + t);
        b = clamp(b + t);
      }
      out[i] = mapper.nearest(r, g, b);
    }
  }
  return out;
}

/* ── container ──────────────────────────────────────────────────────────── */

class Sink {
  private buffer = new Uint8Array(1 << 20);
  length = 0;

  byte(value: number): void {
    if (this.length === this.buffer.length) {
      const bigger = new Uint8Array(this.buffer.length * 2);
      bigger.set(this.buffer);
      this.buffer = bigger;
    }
    this.buffer[this.length++] = value;
  }

  bytes(...values: number[]): void {
    for (const v of values) this.byte(v);
  }

  word(value: number): void {
    this.bytes(value & 255, (value >> 8) & 255);
  }

  set(at: number, value: number): void {
    this.buffer[at] = value;
  }

  done(): Uint8Array {
    return this.buffer.slice(0, this.length);
  }
}

const HASH_SIZE = 5003;

/** Variable-width LZW as GIF defines it, written into 255-byte sub-blocks. */
function lzw(sink: Sink, pixels: Uint8Array, minCodeSize: number): void {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const keys = new Int32Array(HASH_SIZE).fill(-1);
  const codes = new Int16Array(HASH_SIZE);
  let next = end + 1;
  let width = minCodeSize + 1;
  let bits = 0;
  let pending = 0;

  sink.byte(minCodeSize);
  let blockStart = sink.length;
  sink.byte(0);

  const putByte = (value: number) => {
    sink.byte(value);
    if (sink.length - blockStart === 256) {
      sink.set(blockStart, 255);
      blockStart = sink.length;
      sink.byte(0);
    }
  };
  const emit = (code: number) => {
    pending |= code << bits;
    bits += width;
    while (bits >= 8) {
      putByte(pending & 255);
      pending >>>= 8;
      bits -= 8;
    }
  };

  emit(clear);
  let prefix = pixels[0]!;
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i]!;
    const key = (prefix << 8) | k;
    let slot = ((k << 4) ^ prefix) % HASH_SIZE;
    let match = -1;
    while (keys[slot] !== -1) {
      if (keys[slot] === key) {
        match = codes[slot]!;
        break;
      }
      slot = slot + 1 === HASH_SIZE ? 0 : slot + 1;
    }
    if (match >= 0) {
      prefix = match;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      next = end + 1;
      width = minCodeSize + 1;
      keys.fill(-1);
    } else {
      if (next >= 1 << width) width++;
      keys[slot] = key;
      codes[slot] = next++;
    }
    prefix = k;
  }
  emit(prefix);
  emit(end);
  if (bits > 0) putByte(pending & 255);

  const size = sink.length - blockStart - 1;
  if (size === 0) {
    sink.set(blockStart, 0);
  } else {
    sink.set(blockStart, size);
    sink.byte(0);
  }
}

export class GifSession {
  private samples: Uint8Array[] = [];
  private mapper: PaletteMapper | null = null;
  private sink = new Sink();
  private previous: Uint8Array | null = null;
  private tableSize = 256;
  private frames = 0;

  constructor(readonly options: GifOptions) {}

  /** Offer representative frames (RGBA) before the first real one. */
  sample(rgba: Uint8Array): void {
    this.samples.push(rgba);
  }

  private start(first: Uint8Array): PaletteMapper {
    const { width, height, colors, loop } = this.options;
    const palette = buildPalette(this.samples.length ? this.samples : [first], colors);
    this.samples = [];
    this.tableSize = Math.max(4, Math.min(256, colors));
    const sink = this.sink;
    for (const ch of 'GIF89a') sink.byte(ch.charCodeAt(0));
    sink.word(width);
    sink.word(height);
    sink.bytes(0xf0 | (Math.log2(this.tableSize) - 1), 0, 0);
    for (let i = 0; i < this.tableSize * 3; i++) sink.byte(i < palette.length ? palette[i]! : 0);
    if (loop) {
      sink.bytes(0x21, 0xff, 0x0b);
      for (const ch of 'NETSCAPE2.0') sink.byte(ch.charCodeAt(0));
      sink.bytes(0x03, 0x01, 0x00, 0x00, 0x00);
    }
    this.mapper = new PaletteMapper(palette);
    return this.mapper;
  }

  /** @param delay Hundredths of a second. */
  frame(rgba: Uint8Array, delay: number): void {
    const { width, height, dither } = this.options;
    const mapper = this.mapper ?? this.start(rgba);
    const indices = indexFrame(rgba, width, height, mapper, dither);
    const transparent = this.tableSize - 1;

    let left = 0;
    let top = 0;
    let w = width;
    let h = height;
    let data = indices;
    const previous = this.previous;
    if (previous) {
      let x0 = width;
      let y0 = height;
      let x1 = -1;
      let y1 = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          if (indices[i] === previous[i]) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
      if (x1 < 0) {
        // Nothing changed; a single clear pixel keeps the timing.
        w = 1;
        h = 1;
        data = new Uint8Array([transparent]);
      } else {
        left = x0;
        top = y0;
        w = x1 - x0 + 1;
        h = y1 - y0 + 1;
        data = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (top + y) * width + left + x;
            data[y * w + x] = indices[i] === previous[i] ? transparent : indices[i]!;
          }
        }
      }
    }
    this.previous = indices;
    this.frames++;

    const sink = this.sink;
    sink.bytes(0x21, 0xf9, 0x04, previous ? 0x05 : 0x04);
    sink.word(Math.max(2, delay));
    sink.bytes(previous ? transparent : 0, 0);
    sink.byte(0x2c);
    sink.word(left);
    sink.word(top);
    sink.word(w);
    sink.word(h);
    sink.byte(0);
    lzw(sink, data, Math.max(2, Math.log2(this.tableSize)));
  }

  finish(): Uint8Array {
    if (!this.frames) throw new Error('The GIF has no frames.');
    this.sink.byte(0x3b);
    return this.sink.done();
  }
}
