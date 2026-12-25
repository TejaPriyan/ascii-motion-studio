/**
 * App state: the project being edited (with undo and redo), interface preferences,
 * saved presets, the processing log and toasts. Only settings are ever stored
 * on the device. Media never is.
 */
import { defaultEffects, EFFECT_BY_ID, EFFECT_GROUPS, EFFECTS } from '../engine/effectDefs';
import { defaultProject } from '../presets/defaults';
import { applyPresetToSettings, PRESETS, reelsFrame, reelsSettings } from '../presets/presets';
import {
  clamp,
  type CustomPreset,
  sanitizeCustomPresets,
  sanitizeProject,
} from '../presets/ranges';
import type { EffectId, EffectMap, FrameSettings, Project, Settings } from '../types';
import { clearAllStored, readJson, removeKey, writeJson } from '../utils/storage';
import { Observable, useSelected } from './observable';

export type SectionId = 'media' | 'image' | 'video' | 'characters' | 'color' | 'effects' | 'presets';
export type RightTab = 'adjust' | 'reels';
export type ViewMode = 'ascii' | 'original' | 'split' | 'compare';
export type ThemeId = 'dark' | 'light';

export interface Ui {
  theme: ThemeId;
  section: SectionId;
  leftOpen: boolean;
  rightOpen: boolean;
  /** The Adjust drawer on a tablet. It covers the art, so it starts closed and isn't remembered. */
  drawerOpen: boolean;
  rightTab: RightTab;
  stageBg: 'black' | 'checker';
  /** Hides every panel so only the art and its transport remain. */
  focus: boolean;
  view: ViewMode;
  zoom: number;
  exportOpen: boolean;
  /** Set when the export dialog was opened from a shortcut such as Reels. */
  exportIntent: 'reels' | null;
  shortcutsOpen: boolean;
  autoReduce: boolean;
  adaptive: boolean;
}

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface HistoryEntry {
  id: number;
  at: number;
  kind: 'media' | 'export' | 'project' | 'error';
  text: string;
}

export interface AppState {
  project: Project;
  canUndo: boolean;
  canRedo: boolean;
  ui: Ui;
  customPresets: CustomPreset[];
  recent: string[];
  /** The preset last applied, while the settings are still exactly what it produced. */
  applied: { id: string; settings: Settings } | null;
  /** Bumps whenever a preset is applied, so the stage can play its transition. */
  presetNonce: number;
  history: HistoryEntry[];
  toasts: Toast[];
}

const STORED_UI_KEYS = [
  'theme',
  'section',
  'leftOpen',
  'rightOpen',
  'rightTab',
  'stageBg',
  'autoReduce',
  'adaptive',
] as const satisfies readonly (keyof Ui)[];

const SECTIONS: SectionId[] = ['media', 'image', 'video', 'characters', 'color', 'effects', 'presets'];

function initialTheme(): ThemeId {
  // A host that picked a theme for the page wins over a remembered choice.
  const forced = document.documentElement.dataset.theme;
  if (forced === 'light' || forced === 'dark') return forced;
  const stored = readJson<{ theme?: string }>('ui', {}).theme;
  return stored === 'light' ? 'light' : 'dark';
}

function initialUi(): Ui {
  const stored = readJson<Partial<Record<(typeof STORED_UI_KEYS)[number], unknown>>>('ui', {});
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    theme: initialTheme(),
    section: SECTIONS.includes(stored.section as SectionId) ? (stored.section as SectionId) : 'media',
    leftOpen: bool(stored.leftOpen, true),
    rightOpen: bool(stored.rightOpen, true),
    drawerOpen: false,
    rightTab: stored.rightTab === 'reels' ? 'reels' : 'adjust',
    stageBg: stored.stageBg === 'checker' ? 'checker' : 'black',
    focus: false,
    view: 'ascii',
    zoom: 1,
    exportOpen: false,
    exportIntent: null,
    shortcutsOpen: false,
    autoReduce: bool(stored.autoReduce, true),
    adaptive: bool(stored.adaptive, true),
  };
}

function initialState(): AppState {
  const savedProject = readJson<unknown>('project', null);
  const history = readJson<HistoryEntry[]>('history', []);
  const recent = readJson<string[]>('recent', []);
  return {
    project: savedProject ? sanitizeProject(savedProject) : defaultProject(),
    canUndo: false,
    canRedo: false,
    ui: initialUi(),
    customPresets: sanitizeCustomPresets(readJson<unknown>('presets', [])),
    recent: Array.isArray(recent) ? recent.filter((x) => typeof x === 'string').slice(0, 6) : [],
    applied: null,
    presetNonce: 0,
    history: Array.isArray(history)
      ? history
          .filter((h) => h && typeof h.text === 'string' && typeof h.at === 'number')
          .slice(0, 40)
          .map((h, i) => ({ id: i, at: h.at, kind: h.kind, text: String(h.text).slice(0, 200) }))
      : [],
    toasts: [],
  };
}

export const store = new Observable<AppState>(initialState());

export function useApp<T>(select: (state: AppState) => T): T {
  return useSelected(store, select);
}

/* ── persistence ────────────────────────────────────────────────────────── */

let saveTimer = 0;
let saveDue = false;

function saveNow(): void {
  window.clearTimeout(saveTimer);
  saveDue = false;
  const s = store.get();
  writeJson('project', s.project);
  writeJson('ui', Object.fromEntries(STORED_UI_KEYS.map((k) => [k, s.ui[k]])));
  writeJson('presets', s.customPresets);
  writeJson('recent', s.recent);
  writeJson('history', s.history);
}

function scheduleSave(): void {
  saveDue = true;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 400);
}

/** Closing the tab or switching away within the delay must not lose the last edit. */
function flushSave(): void {
  if (saveDue) saveNow();
}
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
});

store.subscribe(scheduleSave);

export function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', theme === 'dark' ? '#07080a' : '#ecedf0');
}

/* ── project edits with undo ────────────────────────────────────────────── */

let past: Project[] = [];
let future: Project[] = [];
let lastKey = '';
const MAX_UNDO = 120;

function commit(next: Project, key?: string): void {
  const state = store.get();
  if (next === state.project) return;
  const merge = key !== undefined && key === lastKey && past.length > 0;
  if (!merge) {
    past.push(state.project);
    if (past.length > MAX_UNDO) past.shift();
  }
  future = [];
  lastKey = key ?? '';
  store.set({ ...state, project: next, canUndo: true, canRedo: false });
}

/** Rapid changes to the same control, like a slider drag, count as one undo step. */
export function setSettings(patch: Partial<Settings>, key?: string): void {
  const { project } = store.get();
  const changed = (Object.keys(patch) as (keyof Settings)[]).some((k) => !Object.is(project.settings[k], patch[k]));
  if (!changed) return;
  commit({ ...project, settings: { ...project.settings, ...patch } }, key ?? `s:${Object.keys(patch).join(',')}`);
}

export function setEffect(id: EffectId, patch: Partial<EffectMap[EffectId]>): void {
  const { project } = store.get();
  const effects = { ...project.settings.effects, [id]: { ...project.settings.effects[id], ...patch } };
  commit({ ...project, settings: { ...project.settings, effects } }, `e:${id}:${Object.keys(patch).join(',')}`);
}

export function resetEffect(id: EffectId): void {
  const { project } = store.get();
  const def = EFFECT_BY_ID[id];
  const effects = {
    ...project.settings.effects,
    [id]: {
      on: project.settings.effects[id].on,
      intensity: def.intensity,
      speed: def.speed,
      color: def.color?.value ?? project.settings.effects[id].color,
      color2: def.color2?.value ?? project.settings.effects[id].color2,
    },
  };
  commit({ ...project, settings: { ...project.settings, effects } });
}

export function resetAllEffects(): void {
  setSettings({ effects: defaultEffects() }, undefined);
}

export function setFrame(patch: Partial<FrameSettings>, key?: string): void {
  const { project } = store.get();
  const changed = (Object.keys(patch) as (keyof FrameSettings)[]).some((k) => !Object.is(project.frame[k], patch[k]));
  if (!changed) return;
  commit({ ...project, frame: { ...project.frame, ...patch } }, key ?? `f:${Object.keys(patch).join(',')}`);
}

export function setReelsMode(on: boolean): void {
  const { project } = store.get();
  if (on) {
    commit({ settings: reelsSettings(project.settings), frame: reelsFrame(project.frame) });
  } else {
    commit({
      settings: project.settings,
      frame: { ...project.frame, reels: false, aspect: 'source', watermark: false, progressBar: false, intro: false, outro: false },
    });
  }
}

export function resetProject(): void {
  commit(defaultProject());
}

export function loadProject(project: Project): void {
  commit(project);
}

export function undo(): boolean {
  const previous = past.pop();
  if (!previous) return false;
  const state = store.get();
  future.push(state.project);
  lastKey = '';
  store.set({ ...state, project: previous, canUndo: past.length > 0, canRedo: true });
  return true;
}

export function redo(): boolean {
  const next = future.pop();
  if (!next) return false;
  const state = store.get();
  past.push(state.project);
  lastKey = '';
  store.set({ ...state, project: next, canUndo: true, canRedo: future.length > 0 });
  return true;
}

/* ── presets ────────────────────────────────────────────────────────────── */

export interface GalleryPreset {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  /** The look this preset produces from default settings, used for thumbnails. */
  settings: Settings;
}

export function builtInPresets(): GalleryPreset[] {
  return PRESETS.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    builtIn: true,
    settings: applyPresetToSettings(defaultProject().settings, p),
  }));
}

const BUILT_IN = builtInPresets();
export const BUILT_IN_PRESETS: readonly GalleryPreset[] = BUILT_IN;

export function findPreset(id: string, custom: CustomPreset[]): GalleryPreset | null {
  const built = BUILT_IN.find((p) => p.id === id);
  if (built) return built;
  const mine = custom.find((p) => p.id === id);
  return mine
    ? { id: mine.id, name: mine.name, description: 'Saved on this device', builtIn: false, settings: mine.settings }
    : null;
}

export function applyPreset(id: string): boolean {
  const state = store.get();
  const preset = findPreset(id, state.customPresets);
  if (!preset) return false;
  const current = state.project.settings;
  const builtIn = PRESETS.find((p) => p.id === id);
  const settings = builtIn
    ? applyPresetToSettings(current, builtIn)
    : { ...preset.settings, quality: current.quality, autoRows: current.autoRows, rows: current.rows };
  commit({ ...state.project, settings });
  const after = store.get();
  store.set({
    ...after,
    applied: { id, settings },
    presetNonce: after.presetNonce + 1,
    recent: [id, ...after.recent.filter((r) => r !== id)].slice(0, 6),
  });
  return true;
}

export function saveCustomPreset(name: string): CustomPreset | null {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!clean) return null;
  const state = store.get();
  const existing = state.customPresets.find((p) => p.name.toLowerCase() === clean.toLowerCase());
  const preset: CustomPreset = {
    id: existing?.id ?? `custom-${Date.now().toString(36)}`,
    name: clean,
    createdAt: Date.now(),
    settings: state.project.settings,
  };
  const others = state.customPresets.filter((p) => p.id !== preset.id);
  store.set({ ...state, customPresets: [preset, ...others].slice(0, 40), applied: { id: preset.id, settings: preset.settings } });
  return preset;
}

export function deleteCustomPreset(id: string): void {
  const state = store.get();
  store.set({
    ...state,
    customPresets: state.customPresets.filter((p) => p.id !== id),
    recent: state.recent.filter((r) => r !== id),
    applied: state.applied?.id === id ? null : state.applied,
  });
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * c).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

const REVEAL_EFFECTS: EffectId[] = ['typewriter', 'dissolve', 'particles'];

/** Switches on a few effects that work well together, at varied strengths. */
export function randomizeEffects(): string[] {
  const rand = Math.random;
  const pool = (group: string) => EFFECTS.filter((e) => e.group === group).map((e) => e.id);
  const picked: EffectId[] = [pool('rgb')[Math.floor(rand() * pool('rgb').length)]!];
  const others = EFFECTS.filter((e) => e.group !== 'rgb').map((e) => e.id);
  const extra = 1 + Math.floor(rand() * 3);
  let guard = 0;
  while (picked.length < extra + 1 && guard++ < 50) {
    const id = others[Math.floor(rand() * others.length)]!;
    if (picked.includes(id)) continue;
    if (REVEAL_EFFECTS.includes(id) && picked.some((p) => REVEAL_EFFECTS.includes(p))) continue;
    picked.push(id);
  }
  const effects = defaultEffects();
  for (const id of picked) {
    const def = EFFECT_BY_ID[id];
    const hue = rand() * 360;
    effects[id] = {
      on: true,
      intensity: Math.round(clamp(def.intensity * (0.7 + rand() * 0.7), 20, 90)),
      speed: Math.round(clamp(def.speed * (0.7 + rand() * 0.8), 30, 220) / 5) * 5,
      color: def.color ? hslToHex(hue, 0.9, 0.58) : effects[id].color,
      color2: def.color2 ? hslToHex((hue + 150) % 360, 0.9, 0.58) : effects[id].color2,
    };
  }
  const { project } = store.get();
  commit({ ...project, settings: { ...project.settings, effects } });
  return picked.map((id) => EFFECT_BY_ID[id].name);
}

export const EFFECT_GROUP_LABELS = Object.fromEntries(EFFECT_GROUPS.map((g) => [g.id, g.label]));

/* ── interface state, toasts, history ───────────────────────────────────── */

export function setUi(patch: Partial<Ui>): void {
  const state = store.get();
  const next = { ...state.ui, ...patch };
  if ((Object.keys(patch) as (keyof Ui)[]).every((k) => Object.is(state.ui[k], patch[k]))) return;
  store.set({ ...state, ui: next });
  if (patch.theme) applyTheme(patch.theme);
}

let toastId = 0;

export function toast(text: string, kind: Toast['kind'] = 'info', ms?: number): number {
  const id = ++toastId;
  const state = store.get();
  store.set({ ...state, toasts: [...state.toasts.slice(-3), { id, kind, text }] });
  window.setTimeout(() => dismissToast(id), ms ?? (kind === 'error' ? 9000 : 4500));
  return id;
}

export function dismissToast(id: number): void {
  const state = store.get();
  if (!state.toasts.some((t) => t.id === id)) return;
  store.set({ ...state, toasts: state.toasts.filter((t) => t.id !== id) });
}

let historyId = 1000;

export function logHistory(kind: HistoryEntry['kind'], text: string): void {
  const state = store.get();
  const entry: HistoryEntry = { id: ++historyId, at: Date.now(), kind, text: text.slice(0, 200) };
  store.set({ ...state, history: [entry, ...state.history].slice(0, 40) });
}

export function clearHistory(): void {
  store.set({ ...store.get(), history: [] });
}

/** Forget everything this app keeps on the device: settings, presets, preferences, history. */
export function deleteStoredData(): void {
  window.clearTimeout(saveTimer);
  clearAllStored();
  for (const key of ['project', 'ui', 'presets', 'recent', 'history']) removeKey(key);
  past = [];
  future = [];
  lastKey = '';
  const state = store.get();
  store.set({
    ...state,
    project: defaultProject(),
    canUndo: false,
    canRedo: false,
    customPresets: [],
    recent: [],
    applied: null,
    history: [],
  });
  // Nothing is written again until the next change, not even when the tab closes.
  window.clearTimeout(saveTimer);
  saveDue = false;
  clearAllStored();
}

export function clearUndoHistory(): void {
  past = [];
  future = [];
  lastKey = '';
  store.set({ ...store.get(), canUndo: false, canRedo: false });
}

/** Keep the document in step with the starting theme. */
applyTheme(store.get().ui.theme);
