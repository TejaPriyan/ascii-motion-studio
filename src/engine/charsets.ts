import type { CharsetId } from '../types';

/** Paul Bourke's 70-level ramp, written densest first. This is the default set. */
export const DETAILED_DENSE_FIRST =
  '$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`\'. ';

const reverse = (s: string) => Array.from(s).reverse().join('');

type BuiltIn = Exclude<CharsetId, 'custom'>;

/** `chars` runs sparse → dense. When `sort` is set the order is measured from the font instead. */
export const CHARSETS: Record<BuiltIn, { label: string; chars: string; sort: boolean }> = {
  detailed: { label: 'Detailed (70 levels)', chars: reverse(DETAILED_DENSE_FIRST), sort: false },
  standard: { label: 'Standard', chars: ' .:-=+*#%@', sort: false },
  blocks: { label: 'Blocks', chars: ' ░▒▓█', sort: false },
  binary: { label: 'Binary', chars: ' 10', sort: true },
  digits: { label: 'Digits', chars: ' 1723450968', sort: true },
  letters: { label: 'Letters', chars: ' ilcvunxzjftLCJUYXQOZmwqpdbkhaoMW', sort: true },
  matrix: {
    label: 'Katakana',
    chars: ' ｰﾉﾌﾘﾚｸﾄｼﾂｿﾝｱｲｳｴｵｶｷｺｻｽｾﾀﾁﾃﾅﾆﾇﾈﾊﾋﾎﾏﾐﾑﾒﾓﾔﾕﾖﾗﾙﾛﾜ',
    sort: true,
  },
  dots: { label: 'Dots', chars: ' .·:•●', sort: true },
};

export const MAX_RAMP = 96;

export const EDGE_GLYPHS = ['|', '/', '-', '\\'];
export const MATRIX_GLYPHS = Array.from('ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎ0123456789:."=*+<>¦');
/** Printable ASCII, space first. Used for terminal overlays and corrupted cells. */
export const ASCII_GLYPHS = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
export const BLOCK_GLYPHS = ['█', '▓', '▒', '░', '•', '◆'];

export interface GlyphSet {
  /** Every glyph the renderer can draw. The index is what the grid stores. */
  glyphs: string[];
  rampSize: number;
  /** Index of a blank glyph inside the ramp, or -1 if the ramp has no space. */
  rampBlank: number;
  edgeStart: number;
  matrixStart: number;
  matrixCount: number;
  asciiStart: number;
  blockStart: number;
  /** Index of a guaranteed space. */
  space: number;
  key: string;
}

export function buildGlyphSet(ramp: string[]): GlyphSet {
  const rampSize = ramp.length;
  const edgeStart = rampSize;
  const matrixStart = edgeStart + EDGE_GLYPHS.length;
  const asciiStart = matrixStart + MATRIX_GLYPHS.length;
  const blockStart = asciiStart + ASCII_GLYPHS.length;
  const glyphs = [...ramp, ...EDGE_GLYPHS, ...MATRIX_GLYPHS, ...ASCII_GLYPHS, ...BLOCK_GLYPHS];
  if (glyphs.length > 256) throw new Error('Glyph table exceeds 256 entries');
  return {
    glyphs,
    rampSize,
    rampBlank: ramp.indexOf(' '),
    edgeStart,
    matrixStart,
    matrixCount: MATRIX_GLYPHS.length,
    asciiStart,
    blockStart,
    space: asciiStart,
    key: ramp.join(''),
  };
}

/** Glyph index for a printable ASCII character (used by text overlays inside the grid). */
export function asciiIndex(set: GlyphSet, ch: string): number {
  const code = ch.charCodeAt(0);
  if (code >= 32 && code <= 126) return set.asciiStart + (code - 32);
  if (ch === '█') return set.blockStart;
  return set.space;
}

const coverageCache = new Map<string, number>();

/** Fraction of a character cell that each glyph inks, measured by drawing it. */
export function measureCoverage(chars: string[], fontFamily: string, bold: boolean): number[] {
  const w = 24;
  const h = 40;
  let ctx: CanvasRenderingContext2D | null = null;
  return chars.map((ch) => {
    const key = `${fontFamily}|${bold ? 1 : 0}|${ch}`;
    const hit = coverageCache.get(key);
    if (hit !== undefined) return hit;
    if (!ctx) {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!ctx) return 0;
    ctx.clearRect(0, 0, w, h);
    ctx.font = `${bold ? 700 : 400} ${h * 0.9}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(ch, w / 2, h / 2);
    const data = ctx.getImageData(0, 0, w, h).data;
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i]!;
    const value = sum / (255 * w * h);
    coverageCache.set(key, value);
    return value;
  });
}

export function clearCoverageCache(): void {
  coverageCache.clear();
}

export interface RampRequest {
  charset: CharsetId;
  customChars: string;
  autoSortChars: boolean;
}

/** Resolve the settings to a list of characters ordered sparse → dense. */
export function resolveRamp(
  req: RampRequest,
  coverage: (chars: string[]) => number[],
): string[] {
  let chars: string[];
  let sort: boolean;
  if (req.charset === 'custom') {
    // Typed densest first, the same convention as the default set.
    const typed = Array.from(req.customChars.replace(/[\r\n\t]/g, ''));
    chars = Array.from(new Set(typed)).reverse();
    sort = req.autoSortChars;
    if (chars.length < 2) {
      chars = Array.from(CHARSETS.standard.chars);
      sort = false;
    }
  } else {
    const def = CHARSETS[req.charset];
    chars = Array.from(def.chars);
    sort = def.sort;
  }
  chars = chars.slice(0, MAX_RAMP);
  if (sort) {
    const cov = coverage(chars);
    chars = chars
      .map((ch, i) => ({ ch, c: cov[i] ?? 0 }))
      .sort((a, b) => a.c - b.c)
      .map((e) => e.ch);
  }
  return chars;
}
