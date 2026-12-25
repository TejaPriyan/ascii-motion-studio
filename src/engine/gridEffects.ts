/**
 * Effects that rewrite characters. They run on the grid each frame and are a pure
 * function of (grid, settings, time), so preview and export always agree.
 */
import type { EffectId, EffectMap } from '../types';
import { hash3, noise1, noise2 } from '../utils/noise';
import { asciiIndex, type GlyphSet } from './charsets';
import { hexToRgb, type RGB } from './colorEngine';
import { sobel } from './imageProcessor';

export interface GridFxInput {
  cols: number;
  rows: number;
  glyphs: GlyphSet;
  /** Seconds. */
  time: number;
  effects: EffectMap;
  /** Global multipliers, 1 = normal. */
  speed: number;
  strength: number;
}

type Pass = (g: Uint8Array, input: GridFxInput, amount: number, t: number, color: RGB) => void;

const TAU = Math.PI * 2;
const ease = (v: number) => v * v * (3 - 2 * v);

function scaleCell(g: Uint8Array, o: number, gain: number): void {
  g[o] = Math.min(255, g[o]! * gain);
  g[o + 1] = Math.min(255, g[o + 1]! * gain);
  g[o + 2] = Math.min(255, g[o + 2]! * gain);
}

function mixCell(g: Uint8Array, o: number, r: number, gr: number, b: number, w: number): void {
  g[o] = Math.min(255, g[o]! + (r - g[o]!) * w);
  g[o + 1] = Math.min(255, g[o + 1]! + (gr - g[o + 1]!) * w);
  g[o + 2] = Math.min(255, g[o + 2]! + (b - g[o + 2]!) * w);
}

function setCell(g: Uint8Array, o: number, r: number, gr: number, b: number, glyph: number): void {
  g[o] = Math.min(255, r);
  g[o + 1] = Math.min(255, gr);
  g[o + 2] = Math.min(255, b);
  g[o + 3] = glyph;
}

const charFlow: Pass = (g, { cols, rows, glyphs }, amount, t) => {
  const top = glyphs.rampSize - 1;
  const low = glyphs.rampBlank === 0 ? 1 : 0;
  const amp = amount * Math.max(2.5, glyphs.rampSize * 0.3);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const o = (y * cols + x) * 4;
      const idx = g[o + 3]!;
      if (idx > top || idx === glyphs.rampBlank) continue;
      const n = noise2(x * 0.13, y * 0.11 - t * 3.4);
      const wave = Math.sin(y * 0.5 - t * 7 + hash3(x, 5, 0) * TAU);
      const next = idx + Math.round((n - 0.5) * 2.2 * amp + wave * amp * 0.45);
      g[o + 3] = Math.max(low, Math.min(top, next));
      scaleCell(g, o, 1 + amount * (n - 0.5) * 0.8 + amount * Math.max(0, wave) * 0.3);
    }
  }
};

let edgeField = new Float32Array(0);
let edgeMag = new Float32Array(0);

const edgeGlow: Pass = (g, { cols, rows, glyphs }, amount, t, color) => {
  const count = cols * rows;
  const top = glyphs.rampSize - 1;
  if (edgeField.length !== count) {
    edgeField = new Float32Array(count);
    edgeMag = new Float32Array(count);
  }
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const dense = g[o + 3]! <= top ? g[o + 3]! / Math.max(1, top) : 0.5;
    edgeField[i] = (0.299 * g[o]! + 0.587 * g[o + 1]! + 0.114 * g[o + 2]!) * 0.6 + dense * 102;
  }
  sobel(edgeField, cols, rows, edgeMag);
  const pulse = 0.8 + 0.2 * Math.sin(t * 5);
  for (let i = 0; i < count; i++) {
    const m = Math.min(1, Math.max(0, (edgeMag[i]! - 0.09) * 3.4) * amount * pulse);
    if (m <= 0.02) {
      scaleCell(g, i * 4, 1 - Math.min(1, amount) * 0.25);
      continue;
    }
    const o = i * 4;
    mixCell(g, o, color[0] * 1.15, color[1] * 1.15, color[2] * 1.15, m);
    if (g[o + 3]! <= top) g[o + 3] = Math.max(g[o + 3]!, Math.round(m * top * 0.75));
  }
};

const fire: Pass = (g, { cols, rows, glyphs }, amount, t, color) => {
  const top = glyphs.rampSize - 1;
  const reach = 0.18 + 0.55 * Math.min(1, amount);
  for (let y = 0; y < rows; y++) {
    const base = ((y + 0.5) / rows - (1 - reach)) / reach;
    if (base < -0.8) continue;
    for (let x = 0; x < cols; x++) {
      const n =
        noise2(x * 0.16, y * 0.1 + t * 5.5) * 0.65 + noise2(x * 0.37 + 31, y * 0.21 + t * 9) * 0.35;
      const heat = base * 0.9 + (n - 0.5) * 2.4;
      if (heat <= 0.12) continue;
      const h = Math.min(1, heat);
      let r: number;
      let gr: number;
      let b: number;
      if (h < 0.6) {
        const s = 0.4 + h;
        r = color[0] * s;
        gr = color[1] * s * 0.8;
        b = color[2] * s * 0.8;
      } else {
        const f = (h - 0.6) / 0.4;
        r = color[0] + (255 - color[0]) * f;
        gr = color[1] + (232 - color[1]) * f;
        b = color[2] + (170 - color[2]) * f;
      }
      const o = (y * cols + x) * 4;
      const w = Math.min(1, (h - 0.12) * 2.4) * Math.min(1, 0.35 + amount);
      mixCell(g, o, r, gr, b, w);
      if (w > 0.3) g[o + 3] = Math.max(1, Math.min(top, Math.round(h * top * 0.8 + n * 4)));
    }
  }
};

const matrixRain: Pass = (g, { cols, rows, glyphs }, amount, t, color) => {
  const a = Math.min(1, amount);
  for (let x = 0; x < cols; x++) {
    for (let stream = 0; stream < 2; stream++) {
      const gate = stream === 0 ? 0.3 + a * 0.7 : a * 0.55;
      if (hash3(x, 11 + stream, 3) > gate) continue;
      const rate = 7 + hash3(x, 21 + stream, 3) * 20;
      const len = 5 + Math.floor(hash3(x, 31 + stream, 3) * rows * 0.4);
      const span = rows + len + Math.floor(hash3(x, 41 + stream, 3) * rows * 0.8);
      const head = Math.floor((t * rate + hash3(x, 51 + stream, 3) * span) % span);
      for (let d = 0; d < len; d++) {
        const y = head - d;
        if (y < 0 || y >= rows) continue;
        const o = (y * cols + x) * 4;
        const fade = 1 - d / len;
        const flip = Math.floor(t * 7 + hash3(x, y, 5) * 5);
        const lum = (0.299 * g[o]! + 0.587 * g[o + 1]! + 0.114 * g[o + 2]!) / 255;
        const s = fade * (0.45 + 0.8 * lum);
        const w = a * (d === 0 ? 1 : 0.35 + 0.65 * fade);
        if (d === 0) {
          mixCell(g, o, color[0] * 0.25 + 190, color[1] * 0.25 + 190, color[2] * 0.25 + 190, w);
        } else {
          mixCell(g, o, color[0] * s, color[1] * s, color[2] * s, w);
        }
        if (hash3(x, y, 2) < 0.35 + 0.65 * a) {
          g[o + 3] = glyphs.matrixStart + Math.floor(hash3(x, y, flip) * glyphs.matrixCount);
        }
      }
    }
  }
};

const flicker: Pass = (g, { cols, rows }, amount, t) => {
  const frame = Math.floor(t * 14);
  const p = Math.min(1, amount) * 0.22;
  const count = cols * rows;
  for (let i = 0; i < count; i++) {
    if (hash3(i, frame, 7) < p) scaleCell(g, i * 4, hash3(i, frame, 9) < 0.45 ? 0.15 : 2.1);
  }
};

const glitch: Pass = (g, { cols, rows, glyphs }, amount, t) => {
  const a = Math.min(1, amount);
  const tick = Math.floor(t * 9);
  if (hash3(tick, 1, 8) >= a * 0.7) return;
  const bands = 1 + Math.floor(hash3(tick, 2, 8) * a * 7);
  const copy = new Uint8Array(cols * 4);
  for (let k = 0; k < bands; k++) {
    const start = Math.floor(hash3(tick, 3, k) * rows);
    const height = 1 + Math.floor(hash3(tick, 4, k) * 5);
    const shift = Math.floor((hash3(tick, 5, k) - 0.5) * cols * 0.35 * a);
    for (let y = start; y < Math.min(rows, start + height); y++) {
      copy.set(g.subarray(y * cols * 4, (y + 1) * cols * 4));
      for (let x = 0; x < cols; x++) {
        const sx = (((x - shift) % cols) + cols) % cols;
        const o = (y * cols + x) * 4;
        g[o] = copy[sx * 4]!;
        g[o + 1] = copy[sx * 4 + 1]!;
        g[o + 2] = copy[sx * 4 + 2]!;
        g[o + 3] = copy[sx * 4 + 3]!;
        if (hash3(x, y, tick) < a * 0.1) {
          g[o + 3] = glyphs.asciiStart + 1 + Math.floor(hash3(y, x, tick) * 94);
        }
      }
    }
  }
};

const dissolve: Pass = (g, { cols, rows, glyphs }, amount, t, color) => {
  const u = (t % 5) / 5;
  const p =
    u < 0.35 ? ease(u / 0.35) : u < 0.5 ? 1 : u < 0.85 ? 1 - ease((u - 0.5) / 0.35) : 0;
  const limit = p * Math.min(1, amount);
  if (limit <= 0) return;
  const flip = Math.floor(t * 12);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const threshold = hash3(x, y, 21) * 0.82 + (y / rows) * 0.18;
      if (threshold >= limit) continue;
      const o = (y * cols + x) * 4;
      if (threshold < limit - 0.07) {
        setCell(g, o, 0, 0, 0, glyphs.space);
      } else {
        const glyph = glyphs.asciiStart + 1 + Math.floor(hash3(x, y, flip) * 94);
        setCell(g, o, color[0], color[1], color[2], glyph);
      }
    }
  }
};

const typewriter: Pass = (g, { cols, rows, glyphs }, amount, t, color) => {
  const typing = 4.5;
  const progress = Math.min(1, (t % (typing + 2)) / typing);
  const total = cols * rows;
  const position = Math.floor(progress * total);
  const hidden = 1 - Math.min(1, amount);
  for (let i = position; i < total; i++) {
    const o = i * 4;
    if (hidden < 0.02) setCell(g, o, 0, 0, 0, glyphs.space);
    else scaleCell(g, o, hidden * 0.6);
  }
  if (progress < 1 || Math.floor(t * 3) % 2 === 0) {
    for (let k = 0; k < 3; k++) {
      const i = Math.max(0, Math.min(total - 1, position + k - (progress < 1 ? 0 : 3)));
      setCell(g, i * 4, color[0], color[1], color[2], glyphs.blockStart);
    }
  }
};

let particleSource = new Uint8Array(0);

const particles: Pass = (g, { cols, rows, glyphs }, amount, t) => {
  const u = t % 5.4;
  const d = u < 1.7 ? 1 - u / 1.7 : u < 4.1 ? 0 : (u - 4.1) / 1.3;
  if (d <= 0) return;
  const e = ease(Math.min(1, d));
  const a = Math.min(1.2, amount);
  const reach = Math.max(cols, rows) * 0.6 * a;
  if (particleSource.length !== g.length) particleSource = new Uint8Array(g.length);
  particleSource.set(g);
  for (let o = 0; o < g.length; o += 4) setCell(g, o, 0, 0, 0, glyphs.space);
  const fade = 1 - 0.35 * e;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const o = (y * cols + x) * 4;
      const idx = particleSource[o + 3]!;
      if (idx === glyphs.rampBlank || idx === glyphs.space) continue;
      const angle = hash3(x, y, 31) * TAU;
      const mag = (0.15 + 0.85 * hash3(x, y, 32)) * reach * e;
      const nx = Math.round(x + Math.cos(angle) * mag);
      const ny = Math.round(y + Math.sin(angle) * mag * 0.7 + e * e * rows * 0.2 * a);
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const glyph = e > 0.55 && hash3(x, y, 34) < 0.6 ? glyphs.blockStart + 4 : idx;
      setCell(
        g,
        (ny * cols + nx) * 4,
        particleSource[o]! * fade,
        particleSource[o + 1]! * fade,
        particleSource[o + 2]! * fade,
        glyph,
      );
    }
  }
};

const terminal: Pass = (g, { cols, rows, glyphs }, amount, t, color) => {
  const a = Math.min(1, amount);
  for (let o = 0; o < g.length; o += 4) {
    const l = (0.299 * g[o]! + 0.587 * g[o + 1]! + 0.114 * g[o + 2]!) / 255;
    mixCell(g, o, color[0] * l * 1.1, color[1] * l * 1.1, color[2] * l * 1.1, a * 0.45);
  }
  if (cols < 24 || rows < 12) return;

  // A highlighted line sweeps down like a console refresh.
  const sweep = Math.floor((t * 22) % (rows + 12));
  for (let k = 0; k < 3; k++) {
    const y = sweep - k;
    if (y < 0 || y >= rows) continue;
    for (let x = 0; x < cols; x++) scaleCell(g, (y * cols + x) * 4, 2.2 - k * 0.45);
  }

  const write = (x: number, y: number, text: string, gain: number) => {
    for (let i = 0; i < text.length; i++) {
      const cx = x + i;
      if (cx < 0 || cx >= cols || y < 0 || y >= rows) continue;
      setCell(
        g,
        (y * cols + cx) * 4,
        color[0] * gain,
        color[1] * gain,
        color[2] * gain,
        asciiIndex(glyphs, text[i]!),
      );
    }
  };

  const header = `> ascii_motion --render --cols ${cols}`;
  const typed = Math.floor((t * 22) % (header.length + 30));
  const cursor = Math.floor(t * 3) % 2 === 0 ? '_' : ' ';
  write(2, 1, `${header.slice(0, typed)}${cursor} `.slice(0, cols - 4), 1.35);

  const load = Math.floor(35 + 60 * noise1(t * 0.9, 4));
  const filled = Math.round(load / 10);
  const bar = `[${'#'.repeat(filled)}${'-'.repeat(10 - filled)}]`;
  write(2, rows - 2, ` SYS OK  CPU ${load}%  T+${t.toFixed(2)}s  ${bar} `.slice(0, cols - 4), 1.2);

  if (a >= 0.35) {
    const step = Math.floor(t * 3);
    for (let y = 3; y < rows - 3; y += 2) {
      if (hash3(y, 41, 0) < a * 0.75) {
        const hex = Math.floor(hash3(y + step, 42, 0) * 65535)
          .toString(16)
          .toUpperCase()
          .padStart(4, '0');
        write(1, y, `0x${hex} `, 0.8);
      }
      if (hash3(y, 43, 0) < a * 0.6) {
        const bits = Math.floor(hash3(y + step, 44, 0) * 255)
          .toString(2)
          .padStart(8, '0');
        write(cols - 10, y, ` ${bits}`, 0.65);
      }
    }
  }

  write(0, 0, '+--', 1.4);
  write(cols - 3, 0, '--+', 1.4);
  write(0, rows - 1, '+--', 1.4);
  write(cols - 3, rows - 1, '--+', 1.4);
  for (const y of [1, 2, rows - 3, rows - 2]) {
    write(0, y, '|', 1.4);
    write(cols - 1, y, '|', 1.4);
  }
};

/** Order matters: distortions first, overlays last. */
const PASSES: [EffectId, Pass][] = [
  ['charFlow', charFlow],
  ['edgeGlow', edgeGlow],
  ['fire', fire],
  ['matrixRain', matrixRain],
  ['flicker', flicker],
  ['glitch', glitch],
  ['dissolve', dissolve],
  ['typewriter', typewriter],
  ['particles', particles],
  ['terminal', terminal],
];

export function hasGridEffects(effects: EffectMap, strength: number): boolean {
  return strength > 0 && PASSES.some(([id]) => effects[id].on && effects[id].intensity > 0);
}

/** Copy `base` into `out` and apply every enabled grid effect. */
export function applyGridEffects(base: Uint8Array, out: Uint8Array, input: GridFxInput): void {
  out.set(base);
  for (const [id, pass] of PASSES) {
    const state = input.effects[id];
    if (!state.on) continue;
    const amount = Math.min(1.5, (state.intensity / 100) * input.strength);
    if (amount <= 0) continue;
    const t = input.time * (state.speed / 100) * input.speed;
    pass(out, input, amount, t, hexToRgb(state.color));
  }
}
