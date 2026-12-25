/** Grid → plain text or a standalone colored HTML page. */
import type { Settings } from '../types';
import type { GlyphSet } from './charsets';
import { FONT_STACKS } from './glyphAtlas';
import { GLYPH_ASPECT } from './layout';

export function gridToText(grid: Uint8Array, cols: number, rows: number, glyphs: GlyphSet): string {
  const lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) line += glyphs.glyphs[grid[(y * cols + x) * 4 + 3]!] ?? ' ';
    lines.push(line.replace(/\s+$/, ''));
  }
  return `${lines.join('\n')}\n`;
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

const hex2 = (v: number) => v.toString(16).padStart(2, '0');

/** Near-identical neighbours share one span, which keeps files reasonably small. */
const quantise = (v: number) => (v & 0xf8) | (v >> 5);

export function gridToHtml(
  grid: Uint8Array,
  cols: number,
  rows: number,
  glyphs: GlyphSet,
  settings: Pick<Settings, 'background' | 'spacing' | 'bold' | 'font'>,
  title: string,
): string {
  const lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    let run = '';
    let color = '';
    const flush = () => {
      if (!run) return;
      line += color ? `<span style="color:${color}">${escapeHtml(run)}</span>` : escapeHtml(run);
      run = '';
    };
    for (let x = 0; x < cols; x++) {
      const o = (y * cols + x) * 4;
      const ch = glyphs.glyphs[grid[o + 3]!] ?? ' ';
      // A space has no ink, so it can ride along with whatever run is open.
      if (ch !== ' ') {
        const next = `#${hex2(quantise(grid[o]!))}${hex2(quantise(grid[o + 1]!))}${hex2(quantise(grid[o + 2]!))}`;
        if (next !== color) {
          flush();
          color = next;
        }
      }
      run += ch;
    }
    flush();
    lines.push(line);
  }

  const background = /^#[0-9a-f]{6}$/i.test(settings.background) ? settings.background : '#000000';
  const family = FONT_STACKS[settings.font].css.replace(/"/g, "'");
  const widthInEm = (cols * GLYPH_ASPECT).toFixed(2);
  const lineHeight = (1 / settings.spacing).toFixed(4);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
html, body { margin: 0; background: ${background}; }
body { display: flex; justify-content: center; padding: 16px; }
pre { margin: 0; font-family: ${family}; font-weight: ${settings.bold ? 700 : 400};
  font-size: min(14px, calc((100vw - 48px) / ${widthInEm})); line-height: ${lineHeight}; font-variant-ligatures: none; }
</style>
</head>
<body>
<pre role="img" aria-label="${escapeHtml(title)}">${lines.join('\n')}</pre>
</body>
</html>
`;
}
