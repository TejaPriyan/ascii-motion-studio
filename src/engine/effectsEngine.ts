/** Turns effect settings plus a timestamp into the numbers the shaders need. */
import type { EffectId, Settings } from '../types';
import { noise1 } from '../utils/noise';
import { hexToRgb } from './colorEngine';

/** [amount, effect-local time] */
export type Pair = [number, number];
export type Vec3 = [number, number, number];

export interface PixelFx {
  zoom: Pair;
  wave: Pair;
  ripple: Pair;
  glitch: Pair;
  vhs: Pair;
  interference: Pair;
  shake: [number, number];
  drift: [number, number];
  datamosh: Pair;
  split: Pair;
  chromatic: Pair;
  shift: Pair;
  colorWave: Pair;
  waveA: Vec3;
  waveB: Vec3;
  neon: Pair;
  neonA: Vec3;
  neonB: Vec3;
  glow: number;
  glowTint: Vec3;
  /** Halo offset in pixels at a 1080-pixel-tall output. */
  glowSplit: number;
  scan: Pair;
  noise: Pair;
  flicker: Pair;
  geometryActive: boolean;
  colorActive: boolean;
  finalActive: boolean;
}

const OFF: Pair = [0, 0];

function unit(hex: string): Vec3 {
  const [r, g, b] = hexToRgb(hex);
  return [r / 255, g / 255, b / 255];
}

export function computePixelFx(settings: Settings, time: number): PixelFx {
  const speed = settings.animationSpeed / 100;
  const strength = settings.effectIntensity / 100;
  const fx = settings.effects;

  const pair = (id: EffectId): Pair => {
    const e = fx[id];
    if (!e.on) return OFF;
    const amount = Math.max(0, Math.min(1.5, (e.intensity / 100) * strength));
    if (amount <= 0) return OFF;
    return [amount, time * (e.speed / 100) * speed];
  };

  const zoom = pair('zoomPulse');
  const wave = pair('wave');
  const ripple = pair('ripple');
  const glitch = pair('glitch');
  const vhs = pair('vhs');
  const interference = pair('interference');
  const shakeP = pair('shake');
  const driftX = pair('driftX');
  const driftY = pair('driftY');
  const split = pair('rgbSplit');
  const chromatic = pair('chromatic');
  const shift = pair('colorShift');
  const colorWave = pair('colorWave');
  const neon = pair('neon');
  const glowP = pair('rgbGlow');
  const edge = pair('edgeGlow');

  const shake: [number, number] =
    shakeP[0] > 0
      ? [
          (noise1(shakeP[1] * 11, 1) - 0.5) * 0.06 * shakeP[0],
          (noise1(shakeP[1] * 13, 2) - 0.5) * 0.05 * shakeP[0],
        ]
      : [0, 0];
  const drift: [number, number] = [
    driftX[0] > 0 ? (driftX[1] * 0.22 * driftX[0]) % 1 : 0,
    driftY[0] > 0 ? -((driftY[1] * 0.22 * driftY[0]) % 1) : 0,
  ];

  const glow = Math.max(
    glowP[0] * 1.6 * (0.92 + 0.08 * Math.sin(glowP[1] * 3)),
    neon[0] * 0.8,
    edge[0] * 0.9,
  );

  const scan = pair('scanlines');
  const noise = pair('noise');
  const flicker = pair('flicker');
  const datamosh = pair('datamosh');

  return {
    zoom,
    wave,
    ripple,
    glitch,
    vhs,
    interference,
    shake,
    drift,
    datamosh,
    split,
    chromatic,
    shift,
    colorWave,
    waveA: unit(fx.colorWave.color),
    waveB: unit(fx.colorWave.color2),
    neon,
    neonA: unit(fx.neon.color),
    neonB: unit(fx.neon.color2),
    glow,
    glowTint: glowP[0] > 0 ? unit(fx.rgbGlow.color) : [1, 1, 1],
    glowSplit: glowP[0] * 9,
    scan,
    noise,
    flicker,
    geometryActive:
      [zoom, wave, ripple, glitch, vhs, interference].some((p) => p[0] > 0) ||
      shake[0] !== 0 ||
      shake[1] !== 0 ||
      drift[0] !== 0 ||
      drift[1] !== 0,
    colorActive: [split, chromatic, shift, colorWave, neon, vhs].some((p) => p[0] > 0),
    finalActive: glow > 0 || [scan, noise, flicker, interference, vhs].some((p) => p[0] > 0),
  };
}
