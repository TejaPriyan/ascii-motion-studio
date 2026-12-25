export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '–';
  if (bytes < 1024) return `${bytes} B`;
  // Round numbers read as round numbers: "60 MB", not "60.0 MB".
  const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));
  if (bytes < 1024 ** 2) return `${trim(bytes / 1024, 0)} KB`;
  if (bytes < 1024 ** 3) return `${trim(bytes / 1024 ** 2, 1)} MB`;
  return `${trim(bytes / 1024 ** 3, 2)} GB`;
}

/** mm:ss.cc, or h:mm:ss for long media. */
export function formatTime(seconds: number): string {
  const s = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (s >= 3600) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  }
  const centis = Math.floor(s * 100 + 1e-6);
  const m = Math.floor(centis / 6000);
  const sec = Math.floor((centis % 6000) / 100);
  const c = centis % 100;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
}

export function baseName(name: string): string {
  const cleaned = name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}\-_ ]+/gu, '').trim();
  return cleaned.slice(0, 60).replace(/\s+/g, '-') || 'artwork';
}
