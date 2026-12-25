import { defaultEffects } from '../engine/effectDefs';
import type { FrameSettings, Project, Settings } from '../types';

export function defaultSettings(): Settings {
  return {
    columns: 150,
    autoRows: true,
    rows: 100,
    quality: 'auto',

    charset: 'detailed',
    customChars: '@%#*+=-:. ',
    autoSortChars: true,
    density: 50,
    spacing: 1,
    fontSize: 12,
    font: 'anonymous',
    bold: true,

    brightness: 0,
    contrast: 10,
    saturation: 110,
    gamma: 1,
    sharpness: 20,
    invert: false,
    edges: false,
    edgeStrength: 55,

    colorMode: 'original',
    monoColor: '#e9eaef',
    tint: '#ffab2e',
    gradient: ['#ff4058', '#8f6bff', '#2fd3f0'],
    gradientAngle: 90,
    palette: ['#ff4058', '#ffb02e', '#f4efe2', '#39d98a', '#2fd3f0', '#8f6bff', '#3a3f52'],
    colorIntensity: 100,
    background: '#000000',
    backdrop: 0,

    animationSpeed: 100,
    effectIntensity: 100,
    effects: defaultEffects(),
  };
}

export function defaultFrame(): FrameSettings {
  return {
    reels: false,
    aspect: 'source',
    fit: 'cover',
    watermark: false,
    title: '',
    username: '',
    caption: '',
    intro: false,
    introText: '',
    outro: false,
    outroText: '',
    progressBar: false,
  };
}

export function defaultProject(): Project {
  return { settings: defaultSettings(), frame: defaultFrame() };
}
