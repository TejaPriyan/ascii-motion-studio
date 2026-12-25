import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ThumbSource } from '../engine/thumbnails';
import { runtime } from '../runtime/studioRuntime';
import { useObservable, useSelected } from '../store/observable';

export const useMediaState = () => useObservable(runtime.media);
export const useTransportState = () => useObservable(runtime.transportState);
export const useStats = () => useObservable(runtime.stats);
export const useExportState = () => useObservable(runtime.exporter);
export const useCacheState = () => useObservable(runtime.cacheState);
export const useSupport = () => useObservable(runtime.support);
export const useSaveVia = () => useObservable(runtime.saveVia);
export const usePreviewError = () => useObservable(runtime.previewError);
export const useMediaInfo = () => useSelected(runtime.media, (m) => m.info);

/** A small picture of the loaded media (or the built-in portrait) for preset thumbnails. */
export function useThumbSource(): ThumbSource | null {
  const id = useSelected(runtime.media, (m) => (m.info?.thumbnail ? m.info.id : 'demo'));
  const [source, setSource] = useState<ThumbSource | null>(null);
  useEffect(() => {
    let alive = true;
    runtime
      .thumbSource()
      .then((s) => alive && setSource(s))
      .catch(() => alive && setSource(null));
    return () => {
      alive = false;
    };
  }, [id]);
  return source;
}

/* ── routing: plain #name hashes only ───────────────────────────────────── */

export type Route = 'home' | 'studio' | 'presets' | 'docs';
export const ROUTES: Route[] = ['home', 'studio', 'presets', 'docs'];

function readRoute(): Route {
  const name = window.location.hash.replace(/^#/, '');
  return (ROUTES as string[]).includes(name) ? (name as Route) : 'home';
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener('hashchange', notify);
      return () => window.removeEventListener('hashchange', notify);
    },
    readRoute,
    () => 'home' as Route,
  );
}

export function navigate(route: Route): void {
  if (readRoute() === route && window.location.hash === `#${route}`) return;
  window.location.hash = route;
}

/* ── layout ─────────────────────────────────────────────────────────────── */

export type LayoutMode = 'phone' | 'tablet' | 'desktop';

function readMode(): LayoutMode {
  const w = window.innerWidth;
  return w < 900 ? 'phone' : w < 1200 ? 'tablet' : 'desktop';
}

export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener('resize', notify);
      return () => window.removeEventListener('resize', notify);
    },
    readMode,
    () => 'desktop' as LayoutMode,
  );
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia('(prefers-reduced-motion: reduce)');
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false,
  );
}
