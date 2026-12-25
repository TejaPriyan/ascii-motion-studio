import type { CSSProperties } from 'react';
import { LuBookOpen, LuCheck, LuDownload, LuHouse, LuLayoutGrid, LuLoader, LuMoon, LuShieldCheck, LuSun } from 'react-icons/lu';
import { IconButton } from './controls';
import { Logo } from './Logo';
import { LuClapperboard } from 'react-icons/lu';
import { navigate, useExportState, useMediaInfo, useRoute, type Route } from '../hooks/useRuntime';
import { setUi, useApp } from '../store/store';
import { openDocsSection } from '../pages/docsTarget';

const LINKS: { id: Route; label: string; icon: typeof LuHouse }[] = [
  { id: 'home', label: 'Home', icon: LuHouse },
  { id: 'studio', label: 'Studio', icon: LuClapperboard },
  { id: 'presets', label: 'Explore presets', icon: LuLayoutGrid },
  { id: 'docs', label: 'Documentation', icon: LuBookOpen },
];

export function Navbar() {
  const route = useRoute();
  const theme = useApp((s) => s.ui.theme);
  const hasMedia = useMediaInfo() !== null;
  const exporter = useExportState();
  const exportOpen = useApp((s) => s.ui.exportOpen);
  const percent = Math.round((exporter.progress?.fraction ?? 0) * 100);
  // An export keeps running when its dialog is closed, so the button says where it is.
  const exportState = exporter.running ? 'running' : exporter.result && !exportOpen ? 'ready' : undefined;
  const exportLabel = exportState === 'running' ? `Exporting ${percent}%` : exportState === 'ready' ? 'Export ready' : 'Export';

  return (
    <header className="nav">
      <a className="brand" href="#home" aria-label="ASCII Motion Studio, home">
        <Logo />
        <span className="brand-name">ASCII Motion Studio</span>
      </a>

      <nav className="nav-links" aria-label="Main">
        {LINKS.map(({ id, label, icon: Icon }) => (
          <a
            key={id}
            className="nav-link"
            href={`#${id}`}
            aria-current={route === id ? 'page' : undefined}
            title={label}
          >
            <Icon size={16} aria-hidden="true" />
            <span className="nav-label">{label}</span>
          </a>
        ))}
      </nav>

      <div className="nav-right">
        <button
          type="button"
          className="local-pill"
          title="Your files are converted on this device. Nothing is uploaded. Click to read how."
          onClick={() => {
            openDocsSection('privacy');
            navigate('docs');
          }}
        >
          <span className="live-dot" aria-hidden="true" />
          <LuShieldCheck size={14} aria-hidden="true" className="pill-icon" />
          <span className="pill-text">LOCAL PROCESSING</span>
        </button>
        <IconButton
          icon={theme === 'dark' ? LuSun : LuMoon}
          label={theme === 'dark' ? 'Switch to the light theme' : 'Switch to the dark theme'}
          onClick={() => setUi({ theme: theme === 'dark' ? 'light' : 'dark' })}
        />
        <button
          type="button"
          className="btn btn-gradient export-btn"
          data-state={exportState}
          style={exportState === 'running' ? ({ '--progress': `${percent}%` } as CSSProperties) : undefined}
          title={
            exportState === 'running'
              ? 'An export is running. Open it to watch or cancel.'
              : exportState === 'ready'
                ? 'Your export is ready. Open it to save the file.'
                : hasMedia
                  ? 'Export (Ctrl+E)'
                  : 'Open the export options'
          }
          onClick={() => setUi({ exportOpen: true })}
        >
          {exportState === 'running' ? (
            <LuLoader size={16} className="spin" aria-hidden="true" />
          ) : exportState === 'ready' ? (
            <LuCheck size={16} aria-hidden="true" />
          ) : (
            <LuDownload size={16} aria-hidden="true" />
          )}
          <span className="export-label">{exportLabel}</span>
        </button>
      </div>
    </header>
  );
}
