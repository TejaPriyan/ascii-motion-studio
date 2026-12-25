/** Shared by preview, export and thumbnails so all three convert identically. */
import type { Settings } from '../types';
import type { ConvertParams } from './asciiRenderer';
import { buildGlyphSet, measureCoverage, resolveRamp, type GlyphSet } from './charsets';
import { FONT_STACKS } from './glyphAtlas';

const glyphSets = new Map<string, GlyphSet>();

export function glyphSetFor(settings: Settings): GlyphSet {
  const key = [settings.charset, settings.customChars, settings.autoSortChars, settings.font, settings.bold].join('\u0001');
  let set = glyphSets.get(key);
  if (!set) {
    const ramp = resolveRamp(settings, (chars) =>
      measureCoverage(chars, FONT_STACKS[settings.font].css, settings.bold),
    );
    set = buildGlyphSet(ramp);
    if (glyphSets.size > 40) glyphSets.clear();
    glyphSets.set(key, set);
  }
  return set;
}

/** Call after web fonts finish loading: measured orders may change. */
export function resetGlyphSets(): void {
  glyphSets.clear();
}

export function buildConvertParams(
  settings: Settings,
  cols: number,
  rows: number,
  glyphs: GlyphSet,
): ConvertParams {
  return {
    cols,
    rows,
    rampSize: glyphs.rampSize,
    edgeStart: glyphs.edgeStart,
    density: settings.density,
    invert: settings.invert,
    edges: settings.edges,
    edgeStrength: settings.edgeStrength,
    background: settings.background,
    adjustments: {
      brightness: settings.brightness,
      contrast: settings.contrast,
      saturation: settings.saturation,
      gamma: settings.gamma,
      sharpness: settings.sharpness,
    },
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
}
