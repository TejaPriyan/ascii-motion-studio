import { useMemo } from 'react';
import { Group, PanelHead, SelectField, Switch, TextField } from '../components/controls';
import { CHARSETS } from '../engine/charsets';
import { glyphSetFor } from '../engine/conversion';
import { FONT_STACKS } from '../engine/glyphAtlas';
import { CHARSET_IDS, FONT_IDS } from '../presets/ranges';
import { setSettings, useApp } from '../store/store';
import type { CharsetId, FontId } from '../types';

const CHARSET_OPTIONS = CHARSET_IDS.map((id) => ({
  value: id,
  label: id === 'custom' ? 'Custom characters' : CHARSETS[id].label,
}));
const FONT_OPTIONS = FONT_IDS.map((id) => ({ value: id, label: FONT_STACKS[id].label }));

export function CharactersPanel() {
  const s = useApp((st) => st.project.settings);

  const ramp = useMemo(() => {
    try {
      const set = glyphSetFor(s);
      return set.glyphs.slice(0, set.rampSize).join('');
    } catch {
      return '';
    }
  }, [s.charset, s.customChars, s.autoSortChars, s.font, s.bold]);

  return (
    <div className="panel">
      <PanelHead title="Characters" />

      <Group title="Character set">
        <SelectField<CharsetId>
          label="Set"
          value={s.charset}
          options={CHARSET_OPTIONS}
          onChange={(charset) => setSettings({ charset })}
        />
        {s.charset === 'custom' && (
          <>
            <TextField
              label="Your characters"
              value={s.customChars}
              maxLength={120}
              placeholder="@%#*+=-:. "
              hint="Any characters you like, in any order."
              onChange={(customChars) => setSettings({ customChars }, 'customChars')}
            />
            <Switch
              label="Sort by darkness"
              hint="Measures how much ink each character uses and orders them light to dark. Turn off to keep your order."
              checked={s.autoSortChars}
              onChange={(autoSortChars) => setSettings({ autoSortChars })}
            />
          </>
        )}
        <div className="ramp-box">
          <span className="field-label">Light to dark</span>
          <code className="ramp" aria-label="Characters in use, from light to dark">
            {ramp || ' '}
          </code>
        </div>
      </Group>

      <Group title="Typeface">
        <SelectField<FontId> label="Font" value={s.font} options={FONT_OPTIONS} onChange={(font) => setSettings({ font })} />
        <Switch label="Bold" hint="Heavier strokes read better at small sizes." checked={s.bold} onChange={(bold) => setSettings({ bold })} />
        <p className="field-hint">
          Fonts other than the built-in one depend on what is installed on this device, so exports can look different elsewhere.
        </p>
      </Group>
    </div>
  );
}
