import { defaultEffects } from '../engine/effectDefs';
import type { EffectId, EffectState, FrameSettings, Settings } from '../types';
import { defaultSettings } from './defaults';

export interface Preset {
  id: string;
  name: string;
  description: string;
  settings: Partial<Omit<Settings, 'effects'>>;
  /** Every effect listed here is switched on. */
  effects: Partial<Record<EffectId, Partial<EffectState>>>;
}

export const PRESETS: Preset[] = [
  {
    id: 'viral-rgb-portrait',
    name: 'Viral RGB Portrait',
    description: 'Punchy source color, soft glow, a light RGB split',
    settings: { columns: 150, contrast: 22, saturation: 150, colorIntensity: 135, gamma: 1.05, sharpness: 35, backdrop: 7 },
    effects: {
      rgbSplit: { intensity: 28, speed: 90 },
      rgbGlow: { intensity: 45 },
      charFlow: { intensity: 18, speed: 60 },
    },
  },
  {
    id: 'cyberpunk-glitch',
    name: 'Cyberpunk Glitch',
    description: 'Magenta to cyan, torn slices and scanlines',
    settings: { columns: 130, charset: 'standard', colorMode: 'customGradient', gradient: ['#ff2d75', '#8a3cff', '#00e5ff'], gradientAngle: 65, contrast: 30, brightness: 8, colorIntensity: 135, backdrop: 6 },
    effects: {
      glitch: { intensity: 55 },
      rgbSplit: { intensity: 45 },
      scanlines: { intensity: 30 },
      chromatic: { intensity: 40 },
      rgbGlow: { intensity: 35 },
    },
  },
  {
    id: 'matrix-terminal',
    name: 'Matrix Terminal',
    description: 'Green katakana with code falling over the subject',
    settings: { columns: 110, charset: 'matrix', colorMode: 'green', contrast: 28, brightness: 6, colorIntensity: 115 },
    effects: {
      matrixRain: { intensity: 60, color: '#39ff7a' },
      scanlines: { intensity: 28 },
      rgbGlow: { intensity: 38, color: '#52ff8d' },
    },
  },
  {
    id: 'retro-vhs',
    name: 'Retro VHS',
    description: 'Washed tape color, tracking error and grain',
    settings: { columns: 140, saturation: 82, contrast: 4, brightness: 8, colorIntensity: 118, backdrop: 14, gamma: 1.08 },
    effects: {
      vhs: { intensity: 60 },
      noise: { intensity: 28 },
      scanlines: { intensity: 42, speed: 40 },
      chromatic: { intensity: 22 },
      shake: { intensity: 12 },
    },
  },
  {
    id: 'neon-dream',
    name: 'Neon Dream',
    description: 'Pink and cyan bloom with a slow liquid wave',
    settings: { columns: 140, contrast: 18, saturation: 160, colorIntensity: 125, backdrop: 6 },
    effects: {
      neon: { intensity: 68 },
      rgbGlow: { intensity: 70 },
      colorWave: { intensity: 38, color: '#ff4fd8', color2: '#4fd8ff' },
      wave: { intensity: 14, speed: 60 },
    },
  },
  {
    id: 'digital-rain',
    name: 'Digital Rain',
    description: 'Ice-blue binary that streams downward',
    settings: { columns: 120, charset: 'digits', colorMode: 'custom', tint: '#7fdcff', contrast: 26, colorIntensity: 115 },
    effects: {
      matrixRain: { intensity: 85, speed: 120, color: '#8fecff' },
      charFlow: { intensity: 45 },
      rgbGlow: { intensity: 30, color: '#9fdcff' },
    },
  },
  {
    id: 'monochrome-film',
    name: 'Monochrome Film',
    description: 'Fine greyscale detail with grain and gate weave',
    settings: { columns: 180, colorMode: 'grayscale', contrast: 34, brightness: -2, gamma: 1.12, sharpness: 40, colorIntensity: 112, backdrop: 8 },
    effects: {
      noise: { intensity: 30 },
      flicker: { intensity: 12, speed: 60 },
      shake: { intensity: 8, speed: 60 },
      scanlines: { intensity: 12, speed: 25 },
    },
  },
  {
    id: 'red-terminal',
    name: 'Red Terminal',
    description: 'Alarm-red console with live readouts',
    settings: { columns: 120, charset: 'standard', colorMode: 'red', contrast: 25, brightness: 14, colorIntensity: 138, backdrop: 5 },
    effects: {
      scanlines: { intensity: 38 },
      terminal: { intensity: 55, color: '#ff4058' },
      interference: { intensity: 18 },
      rgbGlow: { intensity: 30, color: '#ff4058' },
    },
  },
  {
    id: 'blue-cyber',
    name: 'Blue Cyber',
    description: 'Glowing outlines on deep blue',
    settings: { columns: 150, colorMode: 'blue', contrast: 24, sharpness: 45, colorIntensity: 112 },
    effects: {
      edgeGlow: { intensity: 72, color: '#35e6ff' },
      interference: { intensity: 26 },
      ripple: { intensity: 22, speed: 70 },
      rgbGlow: { intensity: 34, color: '#6ab4ff' },
    },
  },
  {
    id: 'rgb-explosion',
    name: 'RGB Explosion',
    description: 'Scatters into particles with heavy channel split',
    settings: { columns: 140, saturation: 170, contrast: 26, colorIntensity: 140 },
    effects: {
      rgbSplit: { intensity: 75 },
      chromatic: { intensity: 60 },
      particles: { intensity: 65 },
      zoomPulse: { intensity: 40 },
      colorShift: { intensity: 35 },
      rgbGlow: { intensity: 42 },
    },
  },
  {
    id: 'cinematic-ascii',
    name: 'Cinematic ASCII',
    description: 'High resolution, restrained color, gentle bloom',
    settings: { columns: 220, contrast: 18, saturation: 95, gamma: 1.05, sharpness: 30, colorIntensity: 118, backdrop: 20 },
    effects: {
      rgbGlow: { intensity: 22 },
      noise: { intensity: 9 },
    },
  },
  {
    id: 'hacker-mode',
    name: 'Hacker Mode',
    description: 'Binary typed in behind a terminal overlay',
    settings: { columns: 110, charset: 'binary', colorMode: 'green', contrast: 35, brightness: 6, colorIntensity: 120 },
    effects: {
      terminal: { intensity: 75, color: '#39ff7a' },
      typewriter: { intensity: 92 },
      glitch: { intensity: 22 },
      matrixRain: { intensity: 28 },
      scanlines: { intensity: 25 },
    },
  },
];

/** A preset defines the whole look; preview quality and manual row count are left alone. */
export function applyPresetToSettings(current: Settings, preset: Preset): Settings {
  const base = defaultSettings();
  const effects = defaultEffects();
  for (const [id, override] of Object.entries(preset.effects) as [EffectId, Partial<EffectState>][]) {
    effects[id] = { ...effects[id], ...override, on: true };
  }
  return {
    ...base,
    quality: current.quality,
    autoRows: current.autoRows,
    rows: current.rows,
    columns: current.columns,
    font: current.font,
    customChars: current.customChars,
    palette: current.palette,
    ...preset.settings,
    effects,
  };
}

/** The Instagram Reels / TikTok / Shorts starting point. */
export function reelsFrame(current: FrameSettings): FrameSettings {
  return {
    ...current,
    reels: true,
    aspect: '9:16',
    fit: 'cover',
    watermark: true,
    progressBar: true,
  };
}

export function reelsSettings(current: Settings): Settings {
  const effects = { ...current.effects };
  const on = (id: EffectId, patch: Partial<EffectState>) => {
    effects[id] = { ...effects[id], ...patch, on: true };
  };
  on('rgbSplit', { intensity: 24, speed: 80 });
  on('rgbGlow', { intensity: 42 });
  on('chromatic', { intensity: 30 });
  return {
    ...current,
    columns: Math.min(current.columns, 140),
    colorMode: 'original',
    background: '#000000',
    colorIntensity: Math.max(current.colorIntensity, 128),
    saturation: Math.max(current.saturation, 130),
    contrast: Math.max(current.contrast, 18),
    effects,
  };
}
