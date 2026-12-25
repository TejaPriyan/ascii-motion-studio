import { LuPlus, LuX } from 'react-icons/lu';
import { hexToRgb, rgbToHex } from '../engine/colorEngine';

export const QUICK_PALETTES: { name: string; colors: string[] }[] = [
  { name: 'Neon', colors: ['#ff2bd6', '#8f6bff', '#22d3ee'] },
  { name: 'Sunset', colors: ['#ff4058', '#ff8a3d', '#ffd166'] },
  { name: 'Ocean', colors: ['#0b3d91', '#2fd3f0', '#a8fff0'] },
  { name: 'Candy', colors: ['#ff6ec7', '#ffd1f0', '#7df9ff'] },
  { name: 'Terminal', colors: ['#0a3d1f', '#39ff7a', '#d6ffe6'] },
  { name: 'Film', colors: ['#14110f', '#8a7a62', '#f3ead7'] },
];

function shiftHue(hex: string, degrees: number): string {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  h = (h + degrees + 360) % 360;
  s = Math.max(s, 0.6);
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  };
  return rgbToHex(f(0), f(8), f(4));
}

/** A row of color swatches that can be changed, removed and added to. */
export function PaletteEditor({
  label,
  colors,
  min,
  max,
  onChange,
}: {
  label: string;
  colors: string[];
  min: number;
  max: number;
  onChange: (colors: string[]) => void;
}) {
  const set = (i: number, value: string) => onChange(colors.map((c, j) => (j === i ? value : c)));
  return (
    <div className="palette-editor">
      <div className="palette" role="group" aria-label={label}>
        {colors.map((color, i) => (
          <span className="palette-chip" key={i} style={{ background: color }}>
            <input
              type="color"
              value={color}
              aria-label={`${label}, color ${i + 1}`}
              onChange={(e) => set(i, e.target.value.toLowerCase())}
            />
            <button
              type="button"
              className="chip-remove"
              aria-label={`Remove color ${i + 1}`}
              disabled={colors.length <= min}
              onClick={() => onChange(colors.filter((_, j) => j !== i))}
            >
              <LuX size={11} aria-hidden="true" />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="palette-add"
          aria-label="Add a color"
          title="Add a color"
          disabled={colors.length >= max}
          onClick={() => onChange([...colors, shiftHue(colors[colors.length - 1] ?? '#ff4058', 48)])}
        >
          <LuPlus size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="quick-palettes" role="group" aria-label="Starting palettes">
        {QUICK_PALETTES.filter((p) => p.colors.length >= min && p.colors.length <= max).map((p) => (
          <button
            key={p.name}
            type="button"
            className="quick-palette"
            title={`Use the ${p.name} colors`}
            onClick={() => onChange(p.colors)}
          >
            <span className="quick-bar" style={{ background: `linear-gradient(90deg, ${p.colors.join(', ')})` }} />
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}
