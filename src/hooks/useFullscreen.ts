import type { RefObject } from 'react';
import { useCallback, useEffect, useState } from 'react';

/** Real fullscreen where the page may use it, a full-window overlay where it may not. */
export function useFullscreen(target: RefObject<HTMLElement | null>) {
  const [native, setNative] = useState(false);
  const [pseudo, setPseudo] = useState(false);

  useEffect(() => {
    const onChange = () => setNative(document.fullscreenElement !== null && document.fullscreenElement === target.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [target]);

  useEffect(() => {
    if (!pseudo && !native) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPseudo(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pseudo, native]);

  const toggle = useCallback(async () => {
    if (native || pseudo) {
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      setPseudo(false);
      return;
    }
    const el = target.current;
    if (!el) return;
    try {
      if (!el.requestFullscreen) throw new Error('unsupported');
      await el.requestFullscreen();
    } catch {
      setPseudo(true);
    }
  }, [native, pseudo, target]);

  return { active: native || pseudo, pseudo, toggle };
}
