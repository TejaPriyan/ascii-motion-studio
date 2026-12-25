/** Runs GIF quantisation and compression away from the interface. */
import { GifSession, type GifOptions } from '../engine/gifEncoder';

export type GifRequest =
  | { id: number; type: 'init'; options: GifOptions }
  | { id: number; type: 'sample'; rgba: Uint8Array }
  | { id: number; type: 'frame'; rgba: Uint8Array; delay: number }
  | { id: number; type: 'finish' };

export type GifResponse = { id: number; ok: true; bytes?: Uint8Array } | { id: number; ok: false; error: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<GifRequest>) => void) | null;
  postMessage(message: GifResponse, transfer?: Transferable[]): void;
};

let session: GifSession | null = null;

scope.onmessage = (event) => {
  const msg = event.data;
  try {
    if (msg.type === 'init') {
      session = new GifSession(msg.options);
      scope.postMessage({ id: msg.id, ok: true });
      return;
    }
    if (!session) throw new Error('The GIF encoder was not started');
    if (msg.type === 'sample') session.sample(msg.rgba);
    else if (msg.type === 'frame') session.frame(msg.rgba, msg.delay);
    else {
      const bytes = session.finish();
      session = null;
      scope.postMessage({ id: msg.id, ok: true, bytes }, [bytes.buffer as ArrayBuffer]);
      return;
    }
    scope.postMessage({ id: msg.id, ok: true });
  } catch (error) {
    scope.postMessage({ id: msg.id, ok: false, error: (error as Error).message });
  }
};
