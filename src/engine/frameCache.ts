/** Converted grids by source frame number, bounded by memory. Cleared when settings change. */
export class FrameCache {
  private map = new Map<number, Uint8Array>();
  private bytes = 0;
  private key = '';
  /** Bumped on every change so the timeline knows when to redraw. */
  version = 0;

  constructor(readonly maxBytes = 192 * 1024 ** 2) {}

  use(key: string): void {
    if (key === this.key) return;
    this.clear();
    this.key = key;
  }

  get(frame: number): Uint8Array | undefined {
    const grid = this.map.get(frame);
    if (grid) {
      this.map.delete(frame);
      this.map.set(frame, grid);
    }
    return grid;
  }

  has(frame: number): boolean {
    return this.map.has(frame);
  }

  set(frame: number, grid: Uint8Array): void {
    const previous = this.map.get(frame);
    if (previous) {
      this.bytes -= previous.byteLength;
      this.map.delete(frame);
    }
    this.map.set(frame, grid);
    this.bytes += grid.byteLength;
    for (const [oldest, value] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(oldest);
      this.bytes -= value.byteLength;
    }
    this.version++;
  }

  get size(): number {
    return this.map.size;
  }

  get memory(): number {
    return this.bytes;
  }

  /** Cached frames as inclusive [first, last] runs, for the timeline. */
  ranges(): [number, number][] {
    const frames = [...this.map.keys()].sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (const f of frames) {
      const last = out[out.length - 1];
      if (last && f === last[1] + 1) last[1] = f;
      else out.push([f, f]);
    }
    return out;
  }

  clear(): void {
    this.map.clear();
    this.bytes = 0;
    this.version++;
  }
}
