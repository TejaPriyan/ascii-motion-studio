import type { DragEvent as ReactDragEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { IconType } from 'react-icons';
import {
  LuChevronDown,
  LuKeyboard,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuSlidersHorizontal,
  LuSmartphone,
  LuUpload,
} from 'react-icons/lu';
import { useLayoutMode } from '../hooks/useRuntime';
import { runtime } from '../runtime/studioRuntime';
import { setUi, useApp, type SectionId } from '../store/store';
import { typingIn } from '../utils/dom';
import { CharactersPanel } from './CharactersPanel';
import { ColorPanel } from './ColorPanel';
import { EffectsPanel } from './EffectsPanel';
import { ImagePanel } from './ImagePanel';
import { AdjustPanel, Inspector, ReelsPanel } from './Inspector';
import { MediaPanel } from './MediaPanel';
import { PresetsPanel } from './PresetsPanel';
import { SECTIONS } from './sections';
import { Stage } from './Stage';
import { Timeline } from './Timeline';
import { VideoPanel } from './VideoPanel';

type DockTab = SectionId | 'adjust' | 'reels';

const DOCK_TABS: { id: DockTab; label: string; icon: IconType }[] = [
  ...SECTIONS,
  { id: 'adjust', label: 'Adjust', icon: LuSlidersHorizontal },
  { id: 'reels', label: 'Reels', icon: LuSmartphone },
];

function PanelFor({ id }: { id: DockTab }) {
  switch (id) {
    case 'media':
      return <MediaPanel />;
    case 'image':
      return <ImagePanel />;
    case 'video':
      return <VideoPanel />;
    case 'characters':
      return <CharactersPanel />;
    case 'color':
      return <ColorPanel />;
    case 'effects':
      return <EffectsPanel />;
    case 'presets':
      return <PresetsPanel />;
    case 'adjust':
      return <AdjustPanel />;
    case 'reels':
      return <ReelsPanel />;
  }
}

function Rail() {
  const section = useApp((s) => s.ui.section);
  const leftOpen = useApp((s) => s.ui.leftOpen);
  return (
    <nav className="rail" aria-label="Studio sections">
      {SECTIONS.map(({ id, label, icon: Icon }) => {
        const active = leftOpen && section === id;
        return (
          <button
            key={id}
            type="button"
            className="rail-btn"
            aria-pressed={active}
            title={active ? `Collapse the ${label} panel` : label}
            onClick={() => setUi(active ? { leftOpen: false } : { section: id, leftOpen: true })}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{label}</span>
          </button>
        );
      })}
      <div className="rail-spacer" />
      <button type="button" className="rail-btn" title="Keyboard shortcuts (?)" onClick={() => setUi({ shortcutsOpen: true })}>
        <LuKeyboard size={19} aria-hidden="true" />
        <span>Keys</span>
      </button>
      <button type="button" className="rail-btn" title={leftOpen ? 'Collapse the side panel' : 'Expand the side panel'} onClick={() => setUi({ leftOpen: !leftOpen })}>
        {leftOpen ? <LuPanelLeftClose size={19} aria-hidden="true" /> : <LuPanelLeftOpen size={19} aria-hidden="true" />}
        <span>{leftOpen ? 'Collapse' : 'Expand'}</span>
      </button>
    </nav>
  );
}

export function Studio() {
  const mode = useLayoutMode();
  const focus = useApp((s) => s.ui.focus);
  const leftOpen = useApp((s) => s.ui.leftOpen);
  const rightOpen = useApp((s) => s.ui.rightOpen);
  const drawerOpen = useApp((s) => s.ui.drawerOpen);
  const section = useApp((s) => s.ui.section);
  const [dock, setDock] = useState<DockTab | null>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  // Escape closes the tablet drawer.
  useEffect(() => {
    if (mode !== 'tablet' || !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUi({ drawerOpen: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, drawerOpen]);

  // Leaving the studio stops playback, so nothing keeps playing out of sight.
  useEffect(
    () => () => {
      runtime.transport?.pause();
    },
    [],
  );

  // Pasting a picture opens it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (typingIn(e.target)) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (!files.length) return;
      e.preventDefault();
      void runtime.loadFiles(files);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const hasFiles = (e: ReactDragEvent<HTMLElement>) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const dragProps = {
    onDragEnter: (e: ReactDragEvent<HTMLElement>) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current++;
      setDragging(true);
    },
    onDragOver: (e: ReactDragEvent<HTMLElement>) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: ReactDragEvent<HTMLElement>) => {
      if (!hasFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    },
    onDrop: (e: ReactDragEvent<HTMLElement>) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth.current = 0;
      setDragging(false);
      void runtime.loadFiles(Array.from(e.dataTransfer.files));
    },
  };

  const showSide = mode !== 'phone' && !focus;
  return (
    <div className="studio" data-mode={mode} data-focus={focus || undefined} {...dragProps}>
      <h1 className="sr-only">Studio</h1>
      {showSide && <Rail />}
      {showSide && leftOpen && (
        <aside className="leftpanel" aria-label="Settings">
          <div className="panel-scroll">
            <PanelFor id={section} />
          </div>
        </aside>
      )}

      <div className="studio-main">
        <Stage />
        <Timeline />
      </div>

      {mode === 'desktop' && !focus && rightOpen && <Inspector />}
      {mode === 'tablet' && !focus && drawerOpen && (
        <>
          <div className="drawer-scrim" onClick={() => setUi({ drawerOpen: false })} />
          <div className="drawer">
            <Inspector />
          </div>
        </>
      )}

      {mode === 'phone' && (
        <div className="dock">
          {dock && (
            <div className="dock-sheet" role="region" aria-label="Settings">
              <button type="button" className="dock-close" aria-label="Close the panel" onClick={() => setDock(null)}>
                <LuChevronDown size={18} aria-hidden="true" />
              </button>
              <div className="panel-scroll">
                <PanelFor id={dock} />
              </div>
            </div>
          )}
          <nav className="dock-tabs" aria-label="Studio sections">
            {DOCK_TABS.map(({ id, label, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={dock === id} onClick={() => setDock(dock === id ? null : id)}>
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>
      )}

      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-box">
            <LuUpload size={28} />
            <strong>Drop to open</strong>
            <span>JPG, PNG, WEBP, BMP, MP4, MOV or WEBM</span>
          </div>
        </div>
      )}
    </div>
  );
}
