import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { Toasts } from './components/Toasts';
import { useRoute } from './hooks/useRuntime';
import type { Route } from './hooks/useRuntime';
import { useShortcuts } from './hooks/useShortcuts';
import { Home } from './pages/Home';
import { applyTheme, setUi, store, useApp } from './store/store';
import { Studio } from './studio/Studio';

// Pages and dialogs that are not needed to see the first screen load on demand.
const Docs = lazy(() => import('./pages/Docs').then((m) => ({ default: m.Docs })));
const Explore = lazy(() => import('./pages/Explore').then((m) => ({ default: m.Explore })));
const ExportDialog = lazy(() => import('./studio/ExportDialog').then((m) => ({ default: m.ExportDialog })));

const NAME = 'ASCII Motion Studio';
const TITLES: Record<Route, string> = {
  home: NAME,
  studio: `Studio - ${NAME}`,
  presets: `Explore presets - ${NAME}`,
  docs: `Documentation - ${NAME}`,
};

function PageSkeleton() {
  return (
    <div className="page-skeleton" role="status" aria-label="Loading the page">
      <span className="skeleton skeleton-title" />
      <span className="skeleton" />
      <span className="skeleton" />
      <span className="skeleton skeleton-short" />
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const theme = useApp((s) => s.ui.theme);
  const exportOpen = useApp((s) => s.ui.exportOpen);
  const main = useRef<HTMLElement>(null);
  const firstRoute = useRef(true);

  useShortcuts(route);

  useLayoutEffect(() => applyTheme(theme), [theme]);

  // If the page around us changes its theme, follow it.
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const forced = document.documentElement.dataset.theme;
      if ((forced === 'light' || forced === 'dark') && forced !== store.get().ui.theme) setUi({ theme: forced });
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    document.title = TITLES[route];
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    // A new page starts at its top, and a keyboard or screen reader user lands on it.
    main.current?.scrollTo({ top: 0 });
    main.current?.focus({ preventScroll: true });
  }, [route]);

  return (
    <div className="app" data-route={route}>
      <button type="button" className="skip-link" onClick={() => main.current?.focus()}>
        Skip to content
      </button>
      <Navbar />
      <main id="main" className="app-main" ref={main} tabIndex={-1} data-route={route}>
        <ErrorBoundary key={route}>
          {route === 'studio' ? (
            <Studio />
          ) : (
            <Suspense fallback={<PageSkeleton />}>
              <div className="page" key={route}>
                {route === 'home' && <Home />}
                {route === 'presets' && <Explore />}
                {route === 'docs' && <Docs />}
              </div>
            </Suspense>
          )}
        </ErrorBoundary>
      </main>
      {exportOpen && (
        <Suspense fallback={null}>
          <ExportDialog />
        </Suspense>
      )}
      <ShortcutsDialog />
      <Toasts />
    </div>
  );
}
