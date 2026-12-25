import { LuRotateCcw, LuShuffle } from 'react-icons/lu';
import { Button, ColorField, Group, Notice, PanelHead, Slider, Switch } from '../components/controls';
import { EFFECT_GROUPS, EFFECTS, type EffectDef } from '../engine/effectDefs';
import { useStats } from '../hooks/useRuntime';
import { EFFECT_RANGES } from '../presets/ranges';
import { resetAllEffects, resetEffect, setEffect, useApp } from '../store/store';
import { randomizeWithToast } from './actions';

function EffectCard({ def, gpuOff }: { def: EffectDef; gpuOff: boolean }) {
  const state = useApp((s) => s.project.settings.effects[def.id]);
  const blocked = gpuOff && def.stage === 'pixel';
  return (
    <div className="effect" data-on={state.on || undefined}>
      <Switch
        label={def.name}
        hint={blocked ? `${def.hint}. Needs the GPU renderer.` : def.hint}
        checked={state.on}
        onChange={(on) => setEffect(def.id, { on })}
      />
      {state.on && (
        <div className="effect-body">
          <Slider
            label="Intensity"
            unit="%"
            value={state.intensity}
            {...EFFECT_RANGES.intensity}
            defaultValue={def.intensity}
            onChange={(intensity) => setEffect(def.id, { intensity })}
          />
          <Slider
            label="Speed"
            unit="%"
            value={state.speed}
            {...EFFECT_RANGES.speed}
            defaultValue={def.speed}
            onChange={(speed) => setEffect(def.id, { speed })}
          />
          {def.color && <ColorField label={def.color.label} value={state.color} onChange={(color) => setEffect(def.id, { color })} />}
          {def.color2 && <ColorField label={def.color2.label} value={state.color2} onChange={(color2) => setEffect(def.id, { color2 })} />}
          <Button size="sm" variant="ghost" icon={LuRotateCcw} onClick={() => resetEffect(def.id)}>
            Reset this effect
          </Button>
        </div>
      )}
    </div>
  );
}

export function EffectsPanel() {
  const stats = useStats();
  const on = useApp((s) => EFFECTS.filter((e) => s.project.settings.effects[e.id].on).length);
  const gpuOff = stats?.pixelEffects === false;

  return (
    <div className="panel">
      <PanelHead title="Effects">
        <span className="panel-count">{on === 0 ? 'None on' : `${on} on`}</span>
      </PanelHead>

      <div className="button-row">
        <Button size="sm" icon={LuShuffle} onClick={randomizeWithToast} title="Switch on a random mix of effects (R)">
          Randomize
        </Button>
        <Button size="sm" icon={LuRotateCcw} disabled={on === 0} onClick={() => resetAllEffects()}>
          Turn all off
        </Button>
      </div>

      {gpuOff && (
        <Notice tone="warn">
          This browser can't run the GPU renderer, so effects that bend or tint the picture are switched off. Effects that change characters still work.
        </Notice>
      )}

      {EFFECT_GROUPS.map((group) => (
        <Group key={group.id} title={group.label} defaultOpen={group.id === 'rgb'}>
          {EFFECTS.filter((e) => e.group === group.id).map((def) => (
            <EffectCard key={def.id} def={def} gpuOff={gpuOff} />
          ))}
        </Group>
      ))}
    </div>
  );
}
