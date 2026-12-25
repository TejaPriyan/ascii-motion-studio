export type ColorMode =
  | 'original'
  | 'mono'
  | 'grayscale'
  | 'rgb'
  | 'green'
  | 'red'
  | 'blue'
  | 'custom'
  | 'gradient'
  | 'customGradient'
  | 'palette';

export type CharsetId =
  | 'detailed'
  | 'standard'
  | 'blocks'
  | 'binary'
  | 'digits'
  | 'letters'
  | 'matrix'
  | 'dots'
  | 'custom';

export type FontId = 'anonymous' | 'system' | 'courier' | 'consolas' | 'dejavu';
export type QualityId = 'auto' | 'low' | 'medium' | 'high';
export type AspectId = 'source' | '9:16' | '4:5' | '1:1' | '16:9';
export type FitId = 'cover' | 'contain';

export const EFFECT_IDS = [
  'rgbSplit',
  'chromatic',
  'rgbGlow',
  'colorShift',
  'neon',
  'colorWave',
  'glitch',
  'noise',
  'scanlines',
  'vhs',
  'flicker',
  'interference',
  'datamosh',
  'wave',
  'ripple',
  'zoomPulse',
  'charFlow',
  'shake',
  'driftX',
  'driftY',
  'matrixRain',
  'typewriter',
  'dissolve',
  'particles',
  'edgeGlow',
  'fire',
  'terminal',
] as const;

export type EffectId = (typeof EFFECT_IDS)[number];

export interface EffectState {
  on: boolean;
  /** 0 – 100 */
  intensity: number;
  /** Percent of normal speed, 0 – 300 */
  speed: number;
  color: string;
  color2: string;
}

export type EffectMap = Record<EffectId, EffectState>;

export interface Settings {
  columns: number;
  autoRows: boolean;
  rows: number;
  quality: QualityId;

  charset: CharsetId;
  customChars: string;
  autoSortChars: boolean;
  density: number;
  spacing: number;
  fontSize: number;
  font: FontId;
  bold: boolean;

  brightness: number;
  contrast: number;
  saturation: number;
  gamma: number;
  sharpness: number;
  invert: boolean;
  edges: boolean;
  edgeStrength: number;

  colorMode: ColorMode;
  monoColor: string;
  tint: string;
  gradient: string[];
  gradientAngle: number;
  palette: string[];
  colorIntensity: number;
  background: string;
  backdrop: number;

  animationSpeed: number;
  effectIntensity: number;
  effects: EffectMap;
}

export interface FrameSettings {
  reels: boolean;
  aspect: AspectId;
  fit: FitId;
  watermark: boolean;
  title: string;
  username: string;
  caption: string;
  intro: boolean;
  introText: string;
  outro: boolean;
  outroText: string;
  progressBar: boolean;
}

export interface Project {
  settings: Settings;
  frame: FrameSettings;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type MediaKind = 'image' | 'video';

export interface MediaInfo {
  id: string;
  kind: MediaKind;
  name: string;
  size: number;
  width: number;
  height: number;
  /** Seconds. Zero for still images. */
  duration: number;
  fps: number;
  fpsSource: 'container' | 'measured' | 'assumed' | 'none';
  hasAudio: boolean;
  codec: string;
  isDemo: boolean;
  thumbnail: string;
  warnings: string[];
}
