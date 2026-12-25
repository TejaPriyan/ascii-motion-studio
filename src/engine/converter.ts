/**
 * Front end for frame conversion. Uses a Web Worker with OffscreenCanvas when the
 * browser allows it, and falls back to the main thread otherwise.
 */
import AsciiWorker from '../workers/asciiWorker?worker&inline';
import type { AsciiRequest, AsciiResponse } from '../workers/asciiWorker';
import type { Rect } from '../types';
import { convertToGrid, type ConvertParams } from './asciiRenderer';

export type ConverterMode = 'worker' | 'main';

type Pending = { resolve: (r: AsciiResponse) => void; reject: (e: Error) => void };

export class Converter {
  mode: ConverterMode = 'main';
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private ready: Promise<void>;
  private fallbackCanvas: HTMLCanvasElement | null = null;
  private disposed = false;

  constructor() {
    this.ready = this.start();
  }

  private async start(): Promise<void> {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    if (typeof createImageBitmap !== 'function') return;
    try {
      const worker = new AsciiWorker();
      worker.onmessage = (e: MessageEvent<AsciiResponse>) => {
        const entry = this.pending.get(e.data.id);
        if (!entry) return;
        this.pending.delete(e.data.id);
        entry.resolve(e.data);
      };
      worker.onerror = () => this.dropWorker('The conversion worker stopped');
      this.worker = worker;
      const reply = await Promise.race([
        this.request({ type: 'ping', id: ++this.seq }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
      ]);
      if (!reply.ok) throw new Error(reply.error);
      this.mode = 'worker';
    } catch {
      this.dropWorker('Worker unavailable');
    }
  }

  private dropWorker(reason: string): void {
    this.worker?.terminate();
    this.worker = null;
    this.mode = 'main';
    for (const p of this.pending.values()) p.reject(new Error(reason));
    this.pending.clear();
  }

  private request(msg: AsciiRequest, transfer: Transferable[] = []): Promise<AsciiResponse> {
    return new Promise((resolve, reject) => {
      if (!this.worker) {
        reject(new Error('No worker'));
        return;
      }
      this.pending.set(msg.id, { resolve, reject });
      this.worker.postMessage(msg, transfer);
    });
  }

  async convert(source: CanvasImageSource, crop: Rect, params: ConvertParams): Promise<Uint8Array> {
    await this.ready;
    if (this.disposed) throw new Error('Converter disposed');
    const width = params.cols * 2;
    const height = params.rows * 2;
    const sx = Math.max(0, Math.round(crop.x));
    const sy = Math.max(0, Math.round(crop.y));
    const sw = Math.max(1, Math.round(crop.w));
    const sh = Math.max(1, Math.round(crop.h));

    if (this.worker) {
      try {
        const bitmap = await createImageBitmap(source as ImageBitmapSource, sx, sy, sw, sh, {
          resizeWidth: width,
          resizeHeight: height,
          resizeQuality: 'high',
        });
        const reply = await this.request({ type: 'convert', id: ++this.seq, bitmap, params }, [
          bitmap,
        ]);
        if (reply.ok && reply.grid) return reply.grid;
        throw new Error(reply.ok ? 'Empty reply' : reply.error);
      } catch (error) {
        if (this.disposed) throw error;
        // Fall through to the main thread for this frame.
      }
    }
    return this.convertHere(source, sx, sy, sw, sh, params);
  }

  private convertHere(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    params: ConvertParams,
  ): Uint8Array {
    const width = params.cols * 2;
    const height = params.rows * 2;
    if (!this.fallbackCanvas) this.fallbackCanvas = document.createElement('canvas');
    const canvas = this.fallbackCanvas;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D is not available');
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, width, height);
    return convertToGrid(ctx.getImageData(0, 0, width, height).data, params);
  }

  dispose(): void {
    this.disposed = true;
    this.dropWorker('Converter disposed');
  }
}
