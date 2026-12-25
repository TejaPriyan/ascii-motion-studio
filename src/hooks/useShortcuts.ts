import { useEffect } from 'react';
import { loadProjectSettings, openExport, randomizeWithToast, saveProjectSettings } from '../studio/actions';
import { runtime } from '../runtime/studioRuntime';
import { redo, setUi, store, undo, type ViewMode } from '../store/store';
import { typingIn, usesOwnArrows, usesOwnSpace } from '../utils/dom';
import type { Route } from './useRuntime';

const VIEW_ORDER: ViewMode[] = ['ascii', 'original', 'split', 'compare'];

export const FULLSCREEN_EVENT = 'studio:fullscreen';

/** Keyboard shortcuts. Playback and view keys only act in the studio. */
export function useShortcuts(route: Route): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const ui = store.get().ui;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key;

      if (key === '?' && !typingIn(e.target)) {
        e.preventDefault();
        setUi({ shortcutsOpen: !ui.shortcutsOpen });
        return;
      }
      if (ui.exportOpen || ui.shortcutsOpen) return;

      if (mod && key.toLowerCase() === 's') {
        e.preventDefault();
        void saveProjectSettings();
        return;
      }
      if (mod && key.toLowerCase() === 'o') {
        e.preventDefault();
        loadProjectSettings();
        return;
      }
      if (mod && key.toLowerCase() === 'e') {
        e.preventDefault();
        openExport();
        return;
      }
      if (typingIn(e.target)) return;
      if (mod && key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod || e.altKey || route !== 'studio') return;

      const transport = runtime.transport;
      const lower = key.toLowerCase();
      // A focused button keeps Space; sliders, tabs and radio groups keep the arrow keys.
      const ownSpace = usesOwnSpace(e.target);
      const ownArrows = usesOwnArrows(e.target);

      switch (true) {
        case key === ' ' && !ownSpace:
          if (!transport) return;
          transport.toggle();
          break;
        case (key === 'ArrowLeft' || key === 'ArrowRight') && !ownArrows: {
          if (!transport) return;
          const jump = e.shiftKey ? Math.max(1, Math.round(transport.fps)) : 1;
          transport.step(key === 'ArrowLeft' ? -jump : jump);
          break;
        }
        case key === 'Home' && !ownArrows:
          transport?.seek(transport.snapshot.start);
          break;
        case key === 'End' && !ownArrows:
          transport?.seek(transport.snapshot.end);
          break;
        case lower === 'l':
          transport?.setLoop(!transport.snapshot.loop);
          break;
        case lower === 'm':
          if (runtime.media.get().info?.hasAudio) transport?.setMuted(!transport.snapshot.muted);
          break;
        case lower === 'c':
          setUi({ stageBg: ui.stageBg === 'checker' ? 'black' : 'checker' });
          break;
        case lower === 'o':
          setUi({ view: VIEW_ORDER[(VIEW_ORDER.indexOf(ui.view) + 1) % VIEW_ORDER.length]! });
          break;
        case lower === 'f':
          window.dispatchEvent(new CustomEvent(FULLSCREEN_EVENT));
          break;
        case lower === 'h':
          setUi({ focus: !ui.focus });
          break;
        case key === '+' || key === '=':
          setUi({ zoom: Math.min(8, ui.zoom * 1.25) });
          break;
        case key === '-' || key === '_':
          setUi({ zoom: Math.max(0.25, ui.zoom / 1.25) });
          break;
        case key === '0':
          setUi({ zoom: 1 });
          break;
        case lower === 'r':
          randomizeWithToast();
          break;
        case lower === 'e':
          openExport();
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route]);
}
