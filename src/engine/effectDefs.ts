import { EFFECT_IDS, type EffectId, type EffectMap, type EffectState } from '../types';

export type EffectGroup = 'rgb' | 'digital' | 'motion' | 'artistic';

export interface EffectDef {
  id: EffectId;
  name: string;
  group: EffectGroup;
  hint: string;
  /** `grid` changes characters; `pixel` is a shader pass and needs WebGL 2. */
  stage: 'grid' | 'pixel';
  intensity: number;
  speed: number;
  color?: { label: string; value: string };
  color2?: { label: string; value: string };
}

export const EFFECT_GROUPS: { id: EffectGroup; label: string }[] = [
  { id: 'rgb', label: 'RGB effects' },
  { id: 'digital', label: 'Digital effects' },
  { id: 'motion', label: 'Motion effects' },
  { id: 'artistic', label: 'Artistic effects' },
];

export const EFFECTS: EffectDef[] = [
  { id: 'rgbSplit', name: 'RGB split', group: 'rgb', stage: 'pixel', intensity: 40, speed: 100, hint: 'Pulls red and blue apart sideways' },
  { id: 'chromatic', name: 'Chromatic aberration', group: 'rgb', stage: 'pixel', intensity: 45, speed: 100, hint: 'Lens fringing that grows toward the edges' },
  { id: 'rgbGlow', name: 'RGB glow', group: 'rgb', stage: 'pixel', intensity: 45, speed: 100, hint: 'Bloom with a colored halo', color: { label: 'Glow tint', value: '#ffffff' } },
  { id: 'colorShift', name: 'Color shift', group: 'rgb', stage: 'pixel', intensity: 70, speed: 60, hint: 'Rotates hue over time' },
  { id: 'neon', name: 'Neon RGB', group: 'rgb', stage: 'pixel', intensity: 60, speed: 80, hint: 'Saturated two-color neon wash', color: { label: 'Neon A', value: '#ff2bd6' }, color2: { label: 'Neon B', value: '#22d3ee' } },
  { id: 'colorWave', name: 'Color wave', group: 'rgb', stage: 'pixel', intensity: 55, speed: 100, hint: 'Bands of color sweep across', color: { label: 'Wave A', value: '#ff3b5c' }, color2: { label: 'Wave B', value: '#7c5cff' } },

  { id: 'glitch', name: 'Glitch', group: 'digital', stage: 'pixel', intensity: 45, speed: 100, hint: 'Bursts of torn slices and corrupted characters' },
  { id: 'noise', name: 'Digital noise', group: 'digital', stage: 'pixel', intensity: 35, speed: 100, hint: 'Animated grain' },
  { id: 'scanlines', name: 'Scanlines', group: 'digital', stage: 'pixel', intensity: 45, speed: 60, hint: 'CRT line pattern with a rolling sweep' },
  { id: 'vhs', name: 'VHS distortion', group: 'digital', stage: 'pixel', intensity: 50, speed: 100, hint: 'Tracking error, chroma bleed and tape noise' },
  { id: 'flicker', name: 'Pixel flicker', group: 'digital', stage: 'grid', intensity: 40, speed: 100, hint: 'Cells flash brighter and darker' },
  { id: 'interference', name: 'Signal interference', group: 'digital', stage: 'pixel', intensity: 45, speed: 100, hint: 'Rolling bars and static lines' },
  { id: 'datamosh', name: 'Datamosh', group: 'digital', stage: 'pixel', intensity: 55, speed: 100, hint: 'Blocks smear earlier frames forward' },

  { id: 'wave', name: 'Wave distortion', group: 'motion', stage: 'pixel', intensity: 40, speed: 100, hint: 'Liquid horizontal waves' },
  { id: 'ripple', name: 'Ripple', group: 'motion', stage: 'pixel', intensity: 50, speed: 100, hint: 'Rings expand from the center' },
  { id: 'zoomPulse', name: 'Zoom pulse', group: 'motion', stage: 'pixel', intensity: 40, speed: 100, hint: 'Rhythmic punch-in' },
  { id: 'charFlow', name: 'Character flow', group: 'motion', stage: 'grid', intensity: 55, speed: 100, hint: 'Characters stream down through the image' },
  { id: 'shake', name: 'Camera shake', group: 'motion', stage: 'pixel', intensity: 35, speed: 100, hint: 'Handheld jitter' },
  { id: 'driftX', name: 'Horizontal drift', group: 'motion', stage: 'pixel', intensity: 30, speed: 60, hint: 'Scrolls sideways and wraps around' },
  { id: 'driftY', name: 'Vertical drift', group: 'motion', stage: 'pixel', intensity: 30, speed: 60, hint: 'Scrolls upward and wraps around' },

  { id: 'matrixRain', name: 'Matrix rain', group: 'artistic', stage: 'grid', intensity: 65, speed: 100, hint: 'Falling code that keeps the subject visible', color: { label: 'Rain color', value: '#39ff7a' } },
  { id: 'typewriter', name: 'Typewriter reveal', group: 'artistic', stage: 'grid', intensity: 100, speed: 100, hint: 'Types the picture in, then repeats', color: { label: 'Cursor', value: '#ffffff' } },
  { id: 'dissolve', name: 'ASCII dissolve', group: 'artistic', stage: 'grid', intensity: 80, speed: 100, hint: 'Breaks into symbols and reforms', color: { label: 'Edge color', value: '#ff4058' } },
  { id: 'particles', name: 'Particle transition', group: 'artistic', stage: 'grid', intensity: 60, speed: 100, hint: 'Scatters into particles and reassembles' },
  { id: 'edgeGlow', name: 'Edge glow', group: 'artistic', stage: 'grid', intensity: 65, speed: 80, hint: 'Lights up outlines', color: { label: 'Edge color', value: '#35e6ff' } },
  { id: 'fire', name: 'Digital fire', group: 'artistic', stage: 'grid', intensity: 55, speed: 100, hint: 'Character flames rising from the bottom', color: { label: 'Flame', value: '#ff5a1f' } },
  { id: 'terminal', name: 'Cyberpunk terminal', group: 'artistic', stage: 'grid', intensity: 60, speed: 100, hint: 'Console readouts layered over the art', color: { label: 'Text color', value: '#22d3ee' } },
];

export const EFFECT_BY_ID = Object.fromEntries(EFFECTS.map((e) => [e.id, e])) as Record<
  EffectId,
  EffectDef
>;

export function defaultEffect(id: EffectId): EffectState {
  const def = EFFECT_BY_ID[id];
  return {
    on: false,
    intensity: def.intensity,
    speed: def.speed,
    color: def.color?.value ?? '#ffffff',
    color2: def.color2?.value ?? '#22d3ee',
  };
}

export function defaultEffects(): EffectMap {
  return Object.fromEntries(EFFECT_IDS.map((id) => [id, defaultEffect(id)])) as EffectMap;
}

export function activeEffects(effects: EffectMap): EffectId[] {
  return EFFECT_IDS.filter((id) => effects[id].on && effects[id].intensity > 0);
}
