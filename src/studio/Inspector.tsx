import { LuDownload, LuRotateCcw } from 'react-icons/lu';
import { Button, ColorField, Field, Group, PanelHead, Segmented, Slider, Switch, Tabs, TextField } from '../components/controls';
import { defaultSettings } from '../presets/defaults';
import { RANGES } from '../presets/ranges';
import { setFrame, setReelsMode, setSettings, setUi, useApp, type RightTab } from '../store/store';
import type { AspectId, FitId } from '../types';
import { openExport } from './actions';

const defaults = defaultSettings();

export function AdjustPanel() {
  const s = useApp((st) => st.project.settings);
  return (
    <div className="panel">
      <PanelHead title="Adjust" />

      <Group title="Tone">
        <Slider label="Brightness" value={s.brightness} {...RANGES.brightness} defaultValue={defaults.brightness} onChange={(brightness) => setSettings({ brightness })} />
        <Slider label="Contrast" value={s.contrast} {...RANGES.contrast} defaultValue={defaults.contrast} onChange={(contrast) => setSettings({ contrast })} />
        <Slider label="Saturation" unit="%" value={s.saturation} {...RANGES.saturation} defaultValue={defaults.saturation} onChange={(saturation) => setSettings({ saturation })} />
        <Slider label="Sharpness" value={s.sharpness} {...RANGES.sharpness} defaultValue={defaults.sharpness} onChange={(sharpness) => setSettings({ sharpness })} />
        <Slider label="Gamma" value={s.gamma} {...RANGES.gamma} defaultValue={defaults.gamma} onChange={(gamma) => setSettings({ gamma })} />
      </Group>

      <Group title="Characters">
        <Slider
          label="Character density"
          value={s.density}
          {...RANGES.density}
          defaultValue={defaults.density}
          hint="Higher values use heavier characters in more places."
          onChange={(density) => setSettings({ density })}
        />
        <Slider
          label="Character spacing"
          value={s.spacing}
          {...RANGES.spacing}
          defaultValue={defaults.spacing}
          hint="Lower values spread the lines apart. Higher values pack them tighter."
          onChange={(spacing) => setSettings({ spacing })}
        />
        <Slider
          label="Font size"
          unit=" pt"
          value={s.fontSize}
          {...RANGES.fontSize}
          defaultValue={defaults.fontSize}
          hint="Size of each character inside its cell. Above 12 they overlap."
          onChange={(fontSize) => setSettings({ fontSize })}
        />
      </Group>

      <Group title="Color">
        <Slider label="Color intensity" unit="%" value={s.colorIntensity} {...RANGES.colorIntensity} defaultValue={defaults.colorIntensity} onChange={(colorIntensity) => setSettings({ colorIntensity })} />
        <ColorField label="Background color" value={s.background} onChange={(background) => setSettings({ background }, 'background')} />
      </Group>

      <Group title="Motion">
        <Slider label="Animation speed" unit="%" value={s.animationSpeed} {...RANGES.animationSpeed} defaultValue={defaults.animationSpeed} hint="Scales every effect's speed together." onChange={(animationSpeed) => setSettings({ animationSpeed })} />
        <Slider label="Effect intensity" unit="%" value={s.effectIntensity} {...RANGES.effectIntensity} defaultValue={defaults.effectIntensity} hint="Scales every effect's strength together." onChange={(effectIntensity) => setSettings({ effectIntensity })} />
      </Group>

      <Button
        icon={LuRotateCcw}
        onClick={() =>
          setSettings({
            brightness: defaults.brightness,
            contrast: defaults.contrast,
            saturation: defaults.saturation,
            sharpness: defaults.sharpness,
            gamma: defaults.gamma,
            density: defaults.density,
            spacing: defaults.spacing,
            fontSize: defaults.fontSize,
            colorIntensity: defaults.colorIntensity,
            background: defaults.background,
            animationSpeed: defaults.animationSpeed,
            effectIntensity: defaults.effectIntensity,
          })
        }
      >
        Reset adjustments
      </Button>
    </div>
  );
}

const ASPECT_OPTIONS: { value: AspectId; label: string; title: string }[] = [
  { value: 'source', label: 'Source', title: 'Keep the picture’s own shape' },
  { value: '9:16', label: '9:16', title: 'Vertical, for Reels, TikTok and Shorts' },
  { value: '4:5', label: '4:5', title: 'Portrait feed post' },
  { value: '1:1', label: '1:1', title: 'Square' },
  { value: '16:9', label: '16:9', title: 'Widescreen' },
];

const FIT_OPTIONS: { value: FitId; label: string; title: string }[] = [
  { value: 'cover', label: 'Fill the frame', title: 'Crops the edges to fill the frame' },
  { value: 'contain', label: 'Show everything', title: 'Fits the whole picture, leaving bars' },
];

export function ReelsPanel() {
  const f = useApp((st) => st.project.frame);
  return (
    <div className="panel">
      <PanelHead title="Reels" />

      <Switch
        label="Reels mode"
        hint="A 9:16 frame with vivid color, RGB glow and a progress bar. Exports at 1080 × 1920, 30 fps."
        checked={f.reels}
        onChange={setReelsMode}
      />

      <Group title="Frame">
        <Field label="Aspect ratio">
          <Segmented label="Aspect ratio" value={f.aspect} options={ASPECT_OPTIONS} onChange={(aspect) => setFrame({ aspect })} />
        </Field>
        <Field label="Fit">
          <Segmented label="Fit" value={f.fit} options={FIT_OPTIONS} onChange={(fit) => setFrame({ fit })} />
        </Field>
      </Group>

      <Group title="Text">
        <TextField label="Title" value={f.title} maxLength={80} placeholder="Shown large at the top" onChange={(title) => setFrame({ title }, 'title')} />
        <TextField label="Caption" value={f.caption} maxLength={140} placeholder="Shown near the bottom" onChange={(caption) => setFrame({ caption }, 'caption')} />
        <TextField label="Username" value={f.username} maxLength={40} placeholder="yourname" hint="Appears as @yourname." onChange={(username) => setFrame({ username }, 'username')} />
      </Group>

      <Group title="Overlays">
        <Switch label="Watermark" hint="Small ASCII MOTION STUDIO mark in the corner." checked={f.watermark} onChange={(watermark) => setFrame({ watermark })} />
        <Switch label="Progress bar" hint="A thin bar along the bottom edge that fills as the video plays." checked={f.progressBar} onChange={(progressBar) => setFrame({ progressBar })} />
        <Switch label="Animated intro" hint="Types out a title card over the first second or two." checked={f.intro} onChange={(intro) => setFrame({ intro })} />
        {f.intro && (
          <TextField label="Intro text" value={f.introText} maxLength={60} placeholder="Uses the title if empty" onChange={(introText) => setFrame({ introText }, 'introText')} />
        )}
        <Switch label="Outro" hint="Fades to a closing card at the end." checked={f.outro} onChange={(outro) => setFrame({ outro })} />
        {f.outro && (
          <TextField label="Outro text" value={f.outroText} maxLength={60} placeholder="Made with ASCII Motion Studio" onChange={(outroText) => setFrame({ outroText }, 'outroText')} />
        )}
      </Group>

      <Button
        variant="gradient"
        icon={LuDownload}
        onClick={() => {
          if (!f.reels) setReelsMode(true);
          openExport('reels');
        }}
      >
        Export for Reels
      </Button>
      <p className="field-hint">Overlays are drawn into the video itself, not just the preview.</p>
    </div>
  );
}

export function Inspector() {
  const tab = useApp((s) => s.ui.rightTab);
  return (
    <aside className="inspector" aria-label="Adjustments">
      <Tabs<RightTab>
        label="Inspector"
        value={tab}
        tabs={[
          { value: 'adjust', label: 'Adjust' },
          { value: 'reels', label: 'Reels' },
        ]}
        onChange={(rightTab) => setUi({ rightTab })}
      />
      <div className="inspector-scroll" role="tabpanel">
        {tab === 'adjust' ? <AdjustPanel /> : <ReelsPanel />}
      </div>
    </aside>
  );
}
