import { ColorField, Group, PanelHead, Slider } from '../components/controls';
import { PaletteEditor } from '../components/PaletteEditor';
import { defaultSettings } from '../presets/defaults';
import { COLOR_MODES, RANGES } from '../presets/ranges';
import { setSettings, useApp } from '../store/store';
import type { ColorMode, Settings } from '../types';

const defaults = defaultSettings();

function swatch(id: ColorMode, s: Settings): string {
  switch (id) {
    case 'original':
      return 'conic-gradient(from 90deg, #ff4058, #ffb02e, #39d98a, #2fd3f0, #8f6bff, #ff4058)';
    case 'mono':
      return s.monoColor;
    case 'grayscale':
      return 'linear-gradient(90deg, #0d0d0d, #f2f2f2)';
    case 'rgb':
      return 'linear-gradient(90deg, #ff3b3b 0 33%, #3bff6a 33% 66%, #3b7bff 66%)';
    case 'gradient':
      return 'linear-gradient(90deg, #ff3b6b, #9b5cff, #22d3ee)';
    case 'customGradient':
      return `linear-gradient(90deg, ${s.gradient.join(', ')})`;
    case 'green':
      return '#2eff6e';
    case 'red':
      return '#ff3448';
    case 'blue':
      return '#38a4ff';
    case 'custom':
      return s.tint;
    case 'palette': {
      const n = s.palette.length;
      return `linear-gradient(90deg, ${s.palette.map((c, i) => `${c} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`;
    }
  }
}

export function ColorPanel() {
  const s = useApp((st) => st.project.settings);
  const current = COLOR_MODES.find((m) => m.id === s.colorMode)!;

  return (
    <div className="panel">
      <PanelHead title="Color" />

      <Group title="Color mode">
        <div className="mode-grid" role="radiogroup" aria-label="Color mode">
          {COLOR_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={s.colorMode === m.id}
              className="mode-btn"
              onClick={() => setSettings({ colorMode: m.id })}
            >
              <span className="mode-swatch" style={{ background: swatch(m.id, s) }} aria-hidden="true" />
              {m.label}
            </button>
          ))}
        </div>
        <p className="field-hint">{current.hint}</p>

        {s.colorMode === 'mono' && (
          <ColorField label="Character color" value={s.monoColor} onChange={(monoColor) => setSettings({ monoColor }, 'monoColor')} />
        )}
        {s.colorMode === 'custom' && (
          <ColorField label="Tint" value={s.tint} onChange={(tint) => setSettings({ tint }, 'tint')} />
        )}
        {s.colorMode === 'customGradient' && (
          <>
            <PaletteEditor label="Gradient colors" colors={s.gradient} min={2} max={5} onChange={(gradient) => setSettings({ gradient }, 'gradient')} />
            <Slider
              label="Gradient angle"
              unit="°"
              value={s.gradientAngle}
              {...RANGES.gradientAngle}
              defaultValue={defaults.gradientAngle}
              onChange={(gradientAngle) => setSettings({ gradientAngle })}
            />
          </>
        )}
        {s.colorMode === 'palette' && (
          <PaletteEditor label="Palette" colors={s.palette} min={2} max={16} onChange={(palette) => setSettings({ palette }, 'palette')} />
        )}
      </Group>

      <Group title="Backdrop">
        <Slider
          label="Cell backdrop"
          unit="%"
          value={s.backdrop}
          {...RANGES.backdrop}
          defaultValue={defaults.backdrop}
          hint="Fills the space behind each character with a dim copy of its color. Color intensity and the background color are under Adjust."
          onChange={(backdrop) => setSettings({ backdrop })}
        />
      </Group>
    </div>
  );
}
