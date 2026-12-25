/** Test-only page: drives the real engine from Playwright. */
import regular from '../src/assets/fonts/AnonymousPro-400.woff';
import bold from '../src/assets/fonts/AnonymousPro-700.woff';
import { buildGlyphSet, measureCoverage, resolveRamp } from '../src/engine/charsets';
import { Converter } from '../src/engine/converter';
import { EFFECTS } from '../src/engine/effectDefs';
import { FrameComposer } from '../src/engine/frameComposer';
import { FONT_STACKS } from '../src/engine/glyphAtlas';
import { computeLayout } from '../src/engine/layout';
import { defaultProject } from '../src/presets/defaults';
import { applyPresetToSettings, PRESETS } from '../src/presets/presets';
import type { ConvertParams } from '../src/engine/asciiRenderer';
import type { EffectId, Settings } from '../src/types';

const converter = new Converter();
const composer = new FrameComposer();
const target = document.createElement('canvas');
document.body.appendChild(target);

function scene(width = 640, height = 800): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d')!;
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, width, height);
  const bg = g.createRadialGradient(width * 0.25, height * 0.2, 10, width * 0.5, height * 0.5, width);
  bg.addColorStop(0, '#31245c');
  bg.addColorStop(1, '#05060a');
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);
  const skin = g.createRadialGradient(width * 0.42, height * 0.34, 20, width * 0.5, height * 0.42, width * 0.36);
  skin.addColorStop(0, '#ffd9b8');
  skin.addColorStop(0.7, '#d9774f');
  skin.addColorStop(1, '#5a2630');
  g.fillStyle = skin;
  g.beginPath();
  g.ellipse(width / 2, height * 0.42, width * 0.28, height * 0.27, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#22d3ee';
  g.beginPath();
  g.ellipse(width * 0.5, height * 0.93, width * 0.42, height * 0.2, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#150c12';
  g.beginPath();
  g.ellipse(width * 0.4, height * 0.38, width * 0.05, height * 0.022, 0, 0, Math.PI * 2);
  g.ellipse(width * 0.6, height * 0.38, width * 0.05, height * 0.022, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#a3263f';
  g.lineWidth = height * 0.018;
  g.beginPath();
  g.arc(width * 0.5, height * 0.49, width * 0.09, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  return c;
}

function glyphSetFor(settings: Settings) {
  const ramp = resolveRamp(settings, (chars) =>
    measureCoverage(chars, FONT_STACKS[settings.font].css, settings.bold),
  );
  return buildGlyphSet(ramp);
}

async function render(
  patch: Partial<Settings>,
  effects: Partial<Record<EffectId, object>> = {},
  time = 1.234,
  longSide = 800,
  source: HTMLCanvasElement = scene(),
) {
  const project = defaultProject();
  const settings: Settings = { ...project.settings, ...patch };
  settings.effects = { ...settings.effects };
  for (const [id, value] of Object.entries(effects) as [EffectId, object][]) {
    settings.effects[id] = { ...settings.effects[id], ...value, on: true };
  }
  const glyphs = glyphSetFor(settings);
  const layout = computeLayout(source.width, source.height, settings, project.frame, { longSide, snap: true });
  const params: ConvertParams = {
    cols: layout.cols,
    rows: layout.rows,
    rampSize: glyphs.rampSize,
    edgeStart: glyphs.edgeStart,
    density: settings.density,
    invert: settings.invert,
    edges: settings.edges,
    edgeStrength: settings.edgeStrength,
    background: settings.background,
    adjustments: settings,
    color: {
      mode: settings.colorMode,
      mono: settings.monoColor,
      tint: settings.tint,
      gradient: settings.gradient,
      gradientAngle: settings.gradientAngle,
      palette: settings.palette,
      intensity: settings.colorIntensity / 100,
    },
  };
  const t0 = performance.now();
  const grid = await converter.convert(source, layout.crop, params);
  const t1 = performance.now();
  composer.compose(target, { grid, layout, settings, glyphs, time, frame: project.frame, timeline: null });
  const t2 = performance.now();
  return { layout, grid, glyphs, convertMs: t1 - t0, renderMs: t2 - t1 };
}

function pixels(): Uint8ClampedArray {
  return target.getContext('2d')!.getImageData(0, 0, target.width, target.height).data;
}

function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
  }
  return sum / ((a.length / 4) * 3);
}

const api = {
  async init() {
    for (const [data, weight] of [
      [regular, '400'],
      [bold, '700'],
    ] as const) {
      const face = new FontFace('Anonymous Pro', `url(${data})`, { weight });
      await face.load();
      document.fonts.add(face);
    }
  },
  async shot(patch: Partial<Settings>, effects = {}, time = 1.234) {
    const info = await render(patch, effects, time);
    return {
      url: target.toDataURL('image/png'),
      cols: info.layout.cols,
      rows: info.layout.rows,
      width: info.layout.width,
      height: info.layout.height,
      mode: converter.mode,
      pixelEffects: composer.backend.pixelEffects,
      convertMs: info.convertMs,
      renderMs: info.renderMs,
    };
  },
  async effectReport() {
    const out: Record<string, { vsBase: number; overTime: number }> = {};
    await render({}, {}, 1.0, 600);
    const base = pixels().slice();
    for (const def of EFFECTS) {
      let vsBase = 0;
      let overTime = 0;
      let previous: Uint8ClampedArray | null = null;
      // Several timestamps: bursty and cyclic effects are idle at some of them.
      for (const time of [0.4, 1.0, 1.9, 2.7, 4.6]) {
        composer.backend.reset();
        if (def.id === 'datamosh') {
          await render({}, { [def.id]: { intensity: 90 } }, time - 0.2, 600, scene(640, 800));
          const moved = scene(640, 800);
          moved.getContext('2d')!.drawImage(scene(640, 800), 90, 60);
          await render({}, { [def.id]: { intensity: 90 } }, time, 600, moved);
          const withFx = pixels().slice();
          await render({}, {}, time, 600, moved);
          vsBase = Math.max(vsBase, difference(withFx, pixels()));
          await render({}, { [def.id]: { intensity: 90 } }, time + 0.1, 600, moved);
          if (previous) overTime = Math.max(overTime, difference(previous, pixels()));
          previous = withFx;
          continue;
        }
        await render({}, { [def.id]: {} }, time, 600);
        const now = pixels().slice();
        vsBase = Math.max(vsBase, difference(now, base));
        if (previous) overTime = Math.max(overTime, difference(now, previous));
        previous = now;
      }
      out[def.id] = { vsBase: +vsBase.toFixed(2), overTime: +overTime.toFixed(2) };
    }
    return out;
  },
  async presetShots() {
    const out: { id: string; url: string }[] = [];
    for (const preset of PRESETS) {
      const settings = applyPresetToSettings(defaultProject().settings, preset);
      composer.backend.reset();
      await render(settings, {}, 2.6, 520);
      out.push({ id: preset.id, url: target.toDataURL('image/png') });
    }
    return out;
  },
};

(window as unknown as { harness: typeof api }).harness = api;
