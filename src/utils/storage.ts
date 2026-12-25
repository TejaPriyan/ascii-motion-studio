/**
 * Small settings that survive a reload: presets, the last project, preferences.
 * Never media. Every access is guarded because storage can be blocked or full;
 * the app works the same without it.
 */
const PREFIX = 'ams:';
const memory = new Map<string, string>();

function area(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readJson<T>(key: string, fallback: T): T {
  let raw: string | null | undefined;
  try {
    raw = area()?.getItem(PREFIX + key);
  } catch {
    raw = undefined;
  }
  raw ??= memory.get(key) ?? null;
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): boolean {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try {
    area()?.setItem(PREFIX + key, raw);
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string): void {
  memory.delete(key);
  try {
    area()?.removeItem(PREFIX + key);
  } catch {
    // Nothing to remove.
  }
}

/** Removes everything this app stored. */
export function clearAllStored(): number {
  memory.clear();
  let removed = 0;
  try {
    const store = area();
    if (!store) return 0;
    for (const key of Object.keys(store)) {
      if (key.startsWith(PREFIX)) {
        store.removeItem(key);
        removed++;
      }
    }
  } catch {
    // Blocked storage has nothing to clear.
  }
  return removed;
}
