/** Converts sampled frames to character grids off the main thread. */
import { convertToGrid, type ConvertParams } from '../engine/asciiRenderer';

export type AsciiRequest =
  | { type: 'ping'; id: number }
  | { type: 'convert'; id: number; bitmap: ImageBitmap; params: ConvertParams };

export type AsciiResponse =
  | { id: number; ok: true; grid?: Uint8Array }
  | { id: number; ok: false; error: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<AsciiRequest>) => void) | null;
  postMessage(message: AsciiResponse, transfer?: Transferable[]): void;
};

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;

function context(width: number, height: number): OffscreenCanvasRenderingContext2D {
  if (!canvas || !ctx) {
    canvas = new OffscreenCanvas(width, height);
    ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available in this worker');
  }
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return ctx;
}

scope.onmessage = (event) => {
  const msg = event.data;
  try {
    if (msg.type === 'ping') {
      context(2, 2);
      scope.postMessage({ id: msg.id, ok: true });
      return;
    }
    const width = msg.params.cols * 2;
    const height = msg.params.rows * 2;
    const c = context(width, height);
    c.clearRect(0, 0, width, height);
    c.drawImage(msg.bitmap, 0, 0, width, height);
    msg.bitmap.close();
    const pixels = c.getImageData(0, 0, width, height).data;
    const grid = convertToGrid(pixels, msg.params);
    scope.postMessage({ id: msg.id, ok: true, grid }, [grid.buffer]);
  } catch (error) {
    scope.postMessage({ id: msg.id, ok: false, error: String(error) });
  }
};
