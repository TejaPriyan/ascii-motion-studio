import { useState } from 'react';
import { LuBookmarkPlus } from 'react-icons/lu';
import { Button, Group, PanelHead, TextField } from '../components/controls';
import { PresetGallery } from '../components/PresetGallery';
import { findPreset, saveCustomPreset, toast, useApp, applyPreset } from '../store/store';

export function PresetsPanel() {
  const [name, setName] = useState('');
  const recent = useApp((s) => s.recent);
  const custom = useApp((s) => s.customPresets);

  const save = () => {
    const saved = saveCustomPreset(name);
    if (!saved) {
      toast('Give the preset a name first.', 'error');
      return;
    }
    toast(`Saved "${saved.name}". It's in the list below.`, 'success');
    setName('');
  };

  const recentPresets = recent.map((id) => findPreset(id, custom)).filter((p) => p !== null);

  return (
    <div className="panel">
      <PanelHead title="Presets" />

      {recentPresets.length > 0 && (
        <Group title="Recent">
          <div className="chip-row">
            {recentPresets.map((p) => (
              <button key={p!.id} type="button" className="chip" onClick={() => applyPreset(p!.id)}>
                {p!.name}
              </button>
            ))}
          </div>
        </Group>
      )}

      <Group title="Gallery">
        <p className="field-hint">Each preview is drawn with the real engine on your media. Choosing one replaces the look but keeps your width and font.</p>
        <PresetGallery />
      </Group>

      <Group title="Save this look">
        <form
          className="save-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <TextField label="Preset name" value={name} maxLength={40} placeholder="My neon portrait" onChange={setName} />
          <Button variant="primary" icon={LuBookmarkPlus} type="submit">
            Save as preset
          </Button>
        </form>
        <p className="field-hint">Saved presets stay in this browser. They hold every setting, including effects.</p>
      </Group>
    </div>
  );
}
