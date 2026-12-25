/**
 * Allowed values for every setting. Sliders read these, and so does the loader
 * that checks a saved project file, so a hand-edited file can never push the
 * engine outside what it was built for.
 */
import { EFFECT_IDS } from '../types';
import type {
  AspectId,
  CharsetId,
  ColorMode,
  EffectId,
  EffectMap,
  FitId,
  FontId,
  FrameSettings,
  Project,
  QualityId,
  Settings,
} from '../types';
import { defaultFrame, defaultSettings } from './defaults';

export interface Range {
  min: number;
  max: number;
  step: number;
}

export const RANGES = {
  columns: { min: 60, max: 300, step: 1 },
  rows: { min: 20, max: 400, step: 1 },
  density: { min: 0, max: 100, step: 1 },
  spacing: { min: 0.6, max: 1.6, step: 0.05 },
  fontSize: { min: 6, max: 24, step: 1 },
  brightness: { min: -100, max: 100, step: 1 },
  contrast: { min: -100, max: 100, step: 1 },
  saturation: { min: 0, max: 200, step: 1 },
  gamma: { min: 0.2, max: 3, step: 0.05 },
  sharpness: { min: 0, max: 100, step: 1 },
  edgeStrength: { min: 0, max: 100, step: 1 },
  gradientAngle: { min: 0, max: 360, step: 1 },
  colorIntensity: { min: 0, max: 200, step: 1 },
  backdrop: { min: 0, max: 100, step: 1 },
  animationSpeed: { min: 0, max: 300, step: 1 },
  effectIntensity: { min: 0, max: 200, step: 1 },
} as const satisfies Record<string, Range>;

export const EFFECT_RANGES = {
  intensity: { min: 0, max: 100, step: 1 },
  speed: { min: 0, max: 300, step: 5 },
} as const satisfies Record<string, Range>;

export const CLIP_SECONDS: Range = { min: 2, max: 30, step: 1 };

export const COLOR_MODES: { id: ColorMode; label: string; hint: string }[] = [
  { id: 'original', label: 'Original colors', hint: 'Each character takes the color of the pixels it replaces' },
  { id: 'mono', label: 'Monochrome', hint: 'One color for every character' },
  { id: 'grayscale', label: 'Grayscale', hint: 'Brightness only' },
  { id: 'rgb', label: 'RGB mosaic', hint: 'Neighboring characters carry red, green or blue' },
  { id: 'gradient', label: 'RGB gradient', hint: 'A fixed pink, violet and cyan sweep' },
  { id: 'customGradient', label: 'Custom gradient', hint: 'Your own two to five colors' },
  { id: 'green', label: 'Green terminal', hint: 'Phosphor green' },
  { id: 'red', label: 'Red terminal', hint: 'Warning-light red' },
  { id: 'blue', label: 'Blue terminal', hint: 'Cool blue' },
  { id: 'custom', label: 'Custom color', hint: 'Any single tint, shaded by brightness' },
  { id: 'palette', label: 'Palette', hint: 'Snap every character to a palette you build' },
];

export const CHARSET_IDS: CharsetId[] = [
  'detailed',
  'standard',
  'blocks',
  'binary',
  'digits',
  'letters',
  'matrix',
  'dots',
  'custom',
];
export const FONT_IDS: FontId[] = ['anonymous', 'system', 'courier', 'consolas', 'dejavu'];
export const QUALITY_IDS: QualityId[] = ['auto', 'low', 'medium', 'high'];
export const ASPECT_IDS: AspectId[] = ['source', '9:16', '4:5', '1:1', '16:9'];
export const FIT_IDS: FitId[] = ['cover', 'contain'];
const COLOR_MODE_IDS = COLOR_MODES.map((m) => m.id);

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function clampTo(value: number, range: Range): number {
  const stepped = Math.round(value / range.step) * range.step;
  const decimals = Math.max(0, Math.ceil(-Math.log10(range.step) - 1e-9));
  return Number(clamp(stepped, range.min, range.max).toFixed(decimals));
}

/* ── tolerant readers ───────────────────────────────────────────────────── */

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;

export function isHex(value: unknown): value is string {
  return typeof value === 'string' && HEX6.test(value);
}

function num(value: unknown, range: Range, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clampTo(value, range) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function pick<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : fallback;
}

function hex(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const s = value.trim();
  if (HEX6.test(s)) return s.toLowerCase();
  if (HEX3.test(s)) return `#${s.slice(1).replace(/./g, (c) => c + c)}`.toLowerCase();
  return fallback;
}

function hexList(value: unknown, min: number, max: number, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const colors = value.map((v) => hex(v, '')).filter(Boolean).slice(0, max);
  return colors.length >= min ? colors : fallback;
}

// Control characters never belong in a title or character set.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function text(value: unknown, max: number, fallback: string): string {
  return typeof value === 'string' ? value.replace(CONTROL, '').slice(0, max) : fallback;
}

/* ── sanitizers ─────────────────────────────────────────────────────────── */

export function sanitizeEffects(raw: unknown): EffectMap {
  const base = defaultSettings().effects;
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const id of EFFECT_IDS) {
    const entry = source[id];
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const fallback = base[id];
    base[id] = {
      on: bool(e.on, fallback.on),
      intensity: num(e.intensity, EFFECT_RANGES.intensity, fallback.intensity),
      speed: num(e.speed, EFFECT_RANGES.speed, fallback.speed),
      color: hex(e.color, fallback.color),
      color2: hex(e.color2, fallback.color2),
    };
  }
  return base;
}

export function sanitizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  const s = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    columns: num(s.columns, RANGES.columns, d.columns),
    autoRows: bool(s.autoRows, d.autoRows),
    rows: num(s.rows, RANGES.rows, d.rows),
    quality: pick(s.quality, QUALITY_IDS, d.quality),

    charset: pick(s.charset, CHARSET_IDS, d.charset),
    customChars: text(s.customChars, 120, d.customChars) || d.customChars,
    autoSortChars: bool(s.autoSortChars, d.autoSortChars),
    density: num(s.density, RANGES.density, d.density),
    spacing: num(s.spacing, RANGES.spacing, d.spacing),
    fontSize: num(s.fontSize, RANGES.fontSize, d.fontSize),
    font: pick(s.font, FONT_IDS, d.font),
    bold: bool(s.bold, d.bold),

    brightness: num(s.brightness, RANGES.brightness, d.brightness),
    contrast: num(s.contrast, RANGES.contrast, d.contrast),
    saturation: num(s.saturation, RANGES.saturation, d.saturation),
    gamma: num(s.gamma, RANGES.gamma, d.gamma),
    sharpness: num(s.sharpness, RANGES.sharpness, d.sharpness),
    invert: bool(s.invert, d.invert),
    edges: bool(s.edges, d.edges),
    edgeStrength: num(s.edgeStrength, RANGES.edgeStrength, d.edgeStrength),

    colorMode: pick(s.colorMode, COLOR_MODE_IDS, d.colorMode),
    monoColor: hex(s.monoColor, d.monoColor),
    tint: hex(s.tint, d.tint),
    gradient: hexList(s.gradient, 2, 5, d.gradient),
    gradientAngle: num(s.gradientAngle, RANGES.gradientAngle, d.gradientAngle),
    palette: hexList(s.palette, 2, 16, d.palette),
    colorIntensity: num(s.colorIntensity, RANGES.colorIntensity, d.colorIntensity),
    background: hex(s.background, d.background),
    backdrop: num(s.backdrop, RANGES.backdrop, d.backdrop),

    animationSpeed: num(s.animationSpeed, RANGES.animationSpeed, d.animationSpeed),
    effectIntensity: num(s.effectIntensity, RANGES.effectIntensity, d.effectIntensity),
    effects: sanitizeEffects(s.effects),
  };
}

export function sanitizeFrame(raw: unknown): FrameSettings {
  const d = defaultFrame();
  const f = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    reels: bool(f.reels, d.reels),
    aspect: pick(f.aspect, ASPECT_IDS, d.aspect),
    fit: pick(f.fit, FIT_IDS, d.fit),
    watermark: bool(f.watermark, d.watermark),
    title: text(f.title, 80, d.title),
    username: text(f.username, 40, d.username),
    caption: text(f.caption, 140, d.caption),
    intro: bool(f.intro, d.intro),
    introText: text(f.introText, 60, d.introText),
    outro: bool(f.outro, d.outro),
    outroText: text(f.outroText, 60, d.outroText),
    progressBar: bool(f.progressBar, d.progressBar),
  };
}

export function sanitizeProject(raw: unknown): Project {
  const p = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { settings: sanitizeSettings(p.settings), frame: sanitizeFrame(p.frame) };
}

/* ── project files ──────────────────────────────────────────────────────── */

export const PROJECT_FORMAT = 'ascii-motion-studio-project';
const PROJECT_VERSION = 1;

export function serializeProject(project: Project): string {
  return JSON.stringify(
    { format: PROJECT_FORMAT, version: PROJECT_VERSION, savedAt: new Date().toISOString(), ...project },
    null,
    2,
  );
}

export type ParsedProject = { ok: true; project: Project } | { ok: false; error: string };

export function parseProjectFile(source: string): ParsedProject {
  let data: unknown;
  try {
    data = JSON.parse(source);
  } catch {
    return { ok: false, error: "That file isn't valid JSON, so it can't be a saved project." };
  }
  if (!data || typeof data !== 'object' || (data as { format?: unknown }).format !== PROJECT_FORMAT) {
    return { ok: false, error: "That file wasn't saved by ASCII Motion Studio." };
  }
  const version = (data as { version?: unknown }).version;
  if (typeof version !== 'number' || version > PROJECT_VERSION) {
    return { ok: false, error: 'That project was saved by a newer version of the studio.' };
  }
  return { ok: true, project: sanitizeProject(data) };
}

/* ── custom presets ─────────────────────────────────────────────────────── */

export interface CustomPreset {
  id: string;
  name: string;
  createdAt: number;
  settings: Settings;
}

export function sanitizeCustomPresets(raw: unknown): CustomPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomPreset[] = [];
  for (const item of raw.slice(0, 60)) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const name = text(p.name, 40, '').trim();
    if (!name || typeof p.id !== 'string') continue;
    out.push({
      id: text(p.id, 40, ''),
      name,
      createdAt: typeof p.createdAt === 'number' ? p.createdAt : 0,
      settings: sanitizeSettings(p.settings),
    });
  }
  return out;
}

export const isEffectId = (value: string): value is EffectId => (EFFECT_IDS as readonly string[]).includes(value);
