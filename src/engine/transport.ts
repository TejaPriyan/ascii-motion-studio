/**
 * One playback interface for both kinds of media. Video uses the element's clock;
 * stills use a virtual clock that drives the animated effects.
 */

export interface TransportState {
  time: number;
  duration: number;
  playing: boolean;
  rate: number;
  loop: boolean;
  muted: boolean;
  /** Trim range, used for looping and export. */
  start: number;
  end: number;
}

export const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2];

export class Transport {
  readonly video: HTMLVideoElement | null;
  fps: number;
  private state: TransportState;
  private listeners = new Set<(s: TransportState) => void>();
  private lastTick = 0;
  private lastEmit = 0;
  private cleanup: (() => void)[] = [];

  constructor(options: { video: HTMLVideoElement | null; duration: number; fps: number }) {
    this.video = options.video;
    this.fps = options.fps || 30;
    this.state = {
      time: 0,
      duration: options.duration,
      playing: false,
      rate: 1,
      loop: true,
      muted: true,
      start: 0,
      end: options.duration,
    };
    const video = this.video;
    if (video) {
      const listen = (type: string, fn: () => void) => {
        video.addEventListener(type, fn);
        this.cleanup.push(() => video.removeEventListener(type, fn));
      };
      listen('play', () => this.patch({ playing: true }));
      listen('pause', () => this.patch({ playing: false, time: video.currentTime }));
      listen('seeked', () => this.patch({ time: video.currentTime }));
      listen('ended', () => {
        if (this.state.loop) {
          video.currentTime = this.state.start;
          void this.play();
        } else {
          this.patch({ playing: false, time: this.state.end });
        }
      });
    }
  }

  get snapshot(): TransportState {
    return this.state;
  }

  get time(): number {
    return this.video ? this.video.currentTime : this.state.time;
  }

  subscribe(listener: (s: TransportState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  private patch(patch: Partial<TransportState>): void {
    this.state = { ...this.state, ...patch };
    this.lastEmit = performance.now();
    for (const l of this.listeners) l(this.state);
  }

  async play(): Promise<void> {
    const { start, end } = this.state;
    if (this.time >= end - 0.5 / this.fps || this.time < start - 0.001) this.seek(start);
    if (!this.video) {
      this.lastTick = 0;
      this.patch({ playing: true });
      return;
    }
    this.video.playbackRate = this.state.rate;
    try {
      await this.video.play();
    } catch (error) {
      // Autoplay with sound can be refused; retry silently.
      if ((error as DOMException).name === 'NotAllowedError') {
        this.setMuted(true);
        await this.video.play().catch(() => undefined);
      }
    }
  }

  pause(): void {
    if (this.video) this.video.pause();
    else this.patch({ playing: false });
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else void this.play();
  }

  stop(): void {
    this.pause();
    this.seek(this.state.start);
  }

  seek(time: number): void {
    const t = Math.max(0, Math.min(this.state.duration, time));
    if (this.video) this.video.currentTime = Math.min(t, Math.max(0, this.state.duration - 0.001));
    this.patch({ time: t });
  }

  get frameIndex(): number {
    return Math.max(0, Math.floor(this.time * this.fps + 0.001));
  }

  /** Move by whole frames and stay paused. */
  step(frames: number): void {
    this.pause();
    const last = Math.max(0, Math.ceil(this.state.duration * this.fps - 0.001) - 1);
    const next = Math.max(0, Math.min(last, this.frameIndex + frames));
    // Aim at the middle of the frame so rounding can't land on its neighbour.
    this.seek((next + 0.5) / this.fps);
  }

  setRate(rate: number): void {
    if (this.video) this.video.playbackRate = rate;
    this.patch({ rate });
  }

  setLoop(loop: boolean): void {
    this.patch({ loop });
  }

  setMuted(muted: boolean): void {
    if (this.video) this.video.muted = muted;
    this.patch({ muted });
  }

  setRange(start: number, end: number): void {
    const min = 1 / this.fps;
    const s = Math.max(0, Math.min(this.state.duration - min, start));
    const e = Math.max(s + min, Math.min(this.state.duration, end));
    this.patch({ start: s, end: e });
  }

  /** Stills only: change the length of the animation clip. */
  setDuration(duration: number): void {
    if (this.video) return;
    this.patch({ duration, start: 0, end: duration, time: Math.min(this.state.time, duration) });
  }

  /** Call once per animation frame. */
  tick(now: number): void {
    const { playing, loop, start, end, rate } = this.state;
    if (!playing) {
      this.lastTick = 0;
      return;
    }
    if (this.video) {
      const t = this.video.currentTime;
      if (end < this.state.duration - 0.001 && t >= end - 0.25 / this.fps) {
        if (loop) this.video.currentTime = start;
        else this.video.pause();
      }
      if (now - this.lastEmit > 60) this.patch({ time: this.video.currentTime });
      return;
    }
    const dt = this.lastTick ? Math.min(0.1, (now - this.lastTick) / 1000) : 0;
    this.lastTick = now;
    let time = this.state.time + dt * rate;
    let still = true;
    if (time >= end) {
      if (loop) time = start + ((time - end) % Math.max(0.001, end - start));
      else {
        time = end;
        still = false;
      }
    }
    // The clock itself advances every frame; listeners are told ~15 times a second.
    this.state = { ...this.state, time, playing: still };
    if (!still || now - this.lastEmit > 60) this.patch({});
  }

  dispose(): void {
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
    this.listeners.clear();
  }
}
