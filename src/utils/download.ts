/**
 * Saves a file the app generated. In a normal browser that is an ordinary download.
 * Inside a claude.ai artifact the sandbox blocks download links, so there the
 * viewer's `downloads` capability is used instead.
 */

interface ClaudeDownloads {
  save(request: { filename: string; data: Blob | string }): Promise<{ status: 'saved' | 'delivered' }>;
}

interface ClaudeGlobal {
  use?: (name: string) => Promise<unknown>;
}

export type SaveVia = 'browser' | 'host' | 'none';

export type SaveOutcome =
  | { ok: true; via: SaveVia }
  | { ok: false; reason: 'declined' | 'unavailable' | 'too-large' | 'failed'; message: string };

let hostDownloads: Promise<ClaudeDownloads | null> | null = null;

function host(): Promise<ClaudeDownloads | null> {
  const claude = (globalThis as { claude?: ClaudeGlobal }).claude;
  if (!claude || typeof claude.use !== 'function') return Promise.resolve(null);
  hostDownloads ??= claude
    .use('downloads')
    .then((value) => (value as ClaudeDownloads | null) ?? null)
    .catch(() => null);
  return hostDownloads;
}

/** True inside a claude.ai artifact view, where saving goes through the host. */
export function runsInHost(): boolean {
  return typeof (globalThis as { claude?: ClaudeGlobal }).claude?.use === 'function';
}

/** Tells the interface which way saving works, so it can hide the control if nothing does. */
export async function saveMethod(): Promise<SaveVia> {
  if (!runsInHost()) return 'browser';
  return (await host()) ? 'host' : 'none';
}

function anchorDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start reading the blob before releasing it.
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
}

/** Call from a click handler: both routes expect a user gesture. */
export async function saveFile(data: Blob | string, filename: string): Promise<SaveOutcome> {
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain' }) : data;
  if (!blob.size) return { ok: false, reason: 'failed', message: 'The file is empty, so nothing was saved.' };

  if (runsInHost()) {
    const downloads = await host();
    if (!downloads) {
      return {
        ok: false,
        reason: 'unavailable',
        message: "Saving files isn't available in this view. Open the app in its own browser tab to save.",
      };
    }
    try {
      await downloads.save({ filename, data: blob });
      return { ok: true, via: 'host' };
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'declined') return { ok: false, reason: 'declined', message: 'Save cancelled.' };
      if (code === 'too_large') {
        return { ok: false, reason: 'too-large', message: 'That file is too large to save here. Export a smaller size.' };
      }
      return {
        ok: false,
        reason: code === 'host_unavailable' || code === 'unavailable' ? 'unavailable' : 'failed',
        message:
          code === 'host_unavailable'
            ? 'This app view can’t save files. Open the artifact in a browser or on a computer.'
            : `Couldn't save the file${(error as { message?: string }).message ? `: ${(error as { message: string }).message}` : '.'}`,
      };
    }
  }

  try {
    anchorDownload(blob, filename);
    return { ok: true, via: 'browser' };
  } catch (error) {
    return { ok: false, reason: 'failed', message: `Couldn't start the download: ${(error as Error).message}` };
  }
}
