/** Deterministic noise, so any frame can be re-created exactly (seeking and export). */

export function hash3(x: number, y: number, z: number): number {
  let h =
    Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x2545f491);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth 1-D noise, 0 – 1. */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = smooth(x - i);
  const a = hash3(i, seed, 911);
  const b = hash3(i + 1, seed, 911);
  return a + (b - a) * f;
}

/** Smooth 2-D value noise, 0 – 1. */
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash3(ix, iy, 77);
  const b = hash3(ix + 1, iy, 77);
  const c = hash3(ix, iy + 1, 77);
  const d = hash3(ix + 1, iy + 1, 77);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
