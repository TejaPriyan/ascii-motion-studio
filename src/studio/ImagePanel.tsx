import { LuRotateCcw } from 'react-icons/lu';
import { Button, Group, PanelHead, Segmented, Slider, Switch } from '../components/controls';
import { defaultSettings } from '../presets/defaults';
import { RANGES } from '../presets/ranges';
import { setSettings, useApp } from '../store/store';
import type { QualityId } from '../types';

const defaults = defaultSettings();

const QUALITIES: { value: QualityId; label: string; title: string }[] = [
  { value: 'auto', label: 'Auto', title: 'Picks a preview size that keeps up' },
  { value: 'low', label: 'Low', title: 'Fastest preview' },
  { value: 'medium', label: 'Medium', title: 'Balanced preview' },
  { value: 'high', label: 'High', title: 'Full-detail preview' },
];

export function ImagePanel() {
  const s = useApp((st) => st.project.settings);
  return (
    <div className="panel">
      <PanelHead title="Image" />

      <Group title="Size">
        <Slider
          label="Width"
          unit=" chars"
          value={s.columns}
          {...RANGES.columns}
          defaultValue={defaults.columns}
          hint="How many characters wide the art is. More characters means finer detail."
          onChange={(columns) => setSettings({ columns })}
        />
        <Switch
          label="Match the height automatically"
          hint="Keeps the picture's proportions."
          checked={s.autoRows}
          onChange={(autoRows) => setSettings({ autoRows })}
        />
        <Slider
          label="Height"
          unit=" chars"
          value={s.rows}
          {...RANGES.rows}
          defaultValue={defaults.rows}
          disabled={s.autoRows}
          onChange={(rows) => setSettings({ rows })}
        />
      </Group>

      <Group title="Preview quality">
        <Segmented label="Preview quality" value={s.quality} options={QUALITIES} onChange={(quality) => setSettings({ quality })} />
        <p className="field-hint">This only changes the live preview. Exports have their own size and always use the full width.</p>
      </Group>

      <Group title="Filters">
        <Switch label="Invert" hint="Swaps light and dark characters." checked={s.invert} onChange={(invert) => setSettings({ invert })} />
        <Switch
          label="Edge detection"
          hint="Draws outlines with line characters."
          checked={s.edges}
          onChange={(edges) => setSettings({ edges })}
        />
        <Slider
          label="Edge strength"
          unit="%"
          value={s.edgeStrength}
          {...RANGES.edgeStrength}
          defaultValue={defaults.edgeStrength}
          disabled={!s.edges}
          onChange={(edgeStrength) => setSettings({ edgeStrength })}
        />
      </Group>

      <Button
        icon={LuRotateCcw}
        onClick={() =>
          setSettings({
            columns: defaults.columns,
            autoRows: defaults.autoRows,
            rows: defaults.rows,
            quality: defaults.quality,
            invert: defaults.invert,
            edges: defaults.edges,
            edgeStrength: defaults.edgeStrength,
          })
        }
      >
        Reset image settings
      </Button>
    </div>
  );
}
