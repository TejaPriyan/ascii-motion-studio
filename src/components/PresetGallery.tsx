import { useEffect, useMemo, useRef, useState } from 'react';
import { LuCheck, LuTrash2 } from 'react-icons/lu';
import { EFFECTS } from '../engine/effectDefs';
import { useThumbSource } from '../hooks/useRuntime';
import { COLOR_MODES } from '../presets/ranges';
import { applyPreset, BUILT_IN_PRESETS, deleteCustomPreset, useApp, type GalleryPreset } from '../store/store';
import { cx } from '../utils/cx';
import { ThumbCanvas } from './ThumbCanvas';

function summary(p: GalleryPreset): string {
  const color = COLOR_MODES.find((m) => m.id === p.settings.colorMode)?.label ?? '';
  const effects = EFFECTS.filter((e) => p.settings.effects[e.id].on).map((e) => e.name);
  const shown = effects.slice(0, 4).join(', ');
  const more = effects.length > 4 ? ` and ${effects.length - 4} more` : '';
  return `${color}. ${effects.length ? `Effects: ${shown}${more}.` : 'No effects.'}`;
}

function DeleteButton({ name, onDelete }: { name: string; onDelete: () => void }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="preset-delete"
      data-armed={armed || undefined}
      aria-label={armed ? `Press again to delete ${name}` : `Delete ${name}`}
      title={armed ? 'Press again to delete' : 'Delete this preset'}
      onClick={() => {
        if (armed) onDelete();
        else {
          setArmed(true);
          timer.current = window.setTimeout(() => setArmed(false), 3000);
        }
      }}
    >
      <LuTrash2 size={13} aria-hidden="true" />
      {armed && <span>Delete?</span>}
    </button>
  );
}

/** Every preset as a live thumbnail. Choosing one applies it. */
export function PresetGallery({
  size = 'small',
  onChosen,
  actionLabel,
}: {
  size?: 'small' | 'large';
  onChosen?: (id: string) => void;
  actionLabel?: string;
}) {
  const source = useThumbSource();
  const custom = useApp((s) => s.customPresets);
  const applied = useApp((s) => s.applied);
  const current = useApp((s) => s.project.settings);

  const items = useMemo<GalleryPreset[]>(
    () => [
      ...BUILT_IN_PRESETS,
      ...custom.map((c) => ({
        id: c.id,
        name: c.name,
        description: 'Saved on this device',
        builtIn: false,
        settings: c.settings,
      })),
    ],
    [custom],
  );

  return (
    <ul className={cx('gallery', size === 'large' && 'gallery-large')}>
      {items.map((p) => {
        const active = applied?.id === p.id && applied.settings === current;
        return (
          <li key={p.id} className="gallery-item">
            <button
              type="button"
              className="preset-card"
              aria-pressed={active}
              onClick={() => {
                applyPreset(p.id);
                onChosen?.(p.id);
              }}
            >
              <ThumbCanvas
                settings={p.settings}
                source={source}
                columns={size === 'large' ? 78 : 56}
                longSide={size === 'large' ? 420 : 280}
                label={`${p.name} preview`}
              />
              <span className="preset-meta">
                <span className="preset-name">
                  {p.name}
                  {active && <LuCheck size={14} aria-label="In use" />}
                </span>
                <span className="preset-desc">{p.description}</span>
                {size === 'large' && <span className="preset-fx">{summary(p)}</span>}
                {actionLabel && <span className="preset-action">{actionLabel}</span>}
              </span>
            </button>
            {!p.builtIn && <DeleteButton name={p.name} onDelete={() => deleteCustomPreset(p.id)} />}
          </li>
        );
      })}
    </ul>
  );
}
