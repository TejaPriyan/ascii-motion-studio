import { ThumbCanvas } from '../components/ThumbCanvas';
import { navigate, useThumbSource } from '../hooks/useRuntime';
import { applyPreset, BUILT_IN_PRESETS } from '../store/store';

/** A scrolling strip of the built-in looks. Choosing one applies it and opens the studio. */
export function PresetCarousel() {
  const source = useThumbSource();
  return (
    <ul className="carousel">
      {BUILT_IN_PRESETS.map((preset) => (
        <li key={preset.id}>
          <button
            type="button"
            className="carousel-card"
            onClick={() => {
              applyPreset(preset.id);
              navigate('studio');
            }}
          >
            <ThumbCanvas settings={preset.settings} source={source} columns={52} longSide={260} label={`${preset.name} preview`} />
            <span className="preset-name">{preset.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
