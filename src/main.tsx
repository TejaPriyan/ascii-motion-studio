import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { resetGlyphSets } from './engine/conversion';
import { applyTheme, store } from './store/store';

// Set the theme before anything draws, so there is no flash of the wrong one.
applyTheme(store.get().ui.theme);

/**
 * Characters are ordered by how much ink they use in the chosen font, so the
 * fonts must be ready before the first conversion. A slow font never blocks the app for long.
 */
async function fontsReady(): Promise<void> {
  if (!document.fonts) return;
  const wanted = [
    '400 14px "Fira Sans"',
    '500 14px "Fira Sans"',
    '700 14px "Fira Sans"',
    '400 14px "Anonymous Pro"',
    '700 14px "Anonymous Pro"',
  ];
  const loads = Promise.all(wanted.map((font) => document.fonts.load(font).catch(() => [])));
  await Promise.race([loads, new Promise((resolve) => window.setTimeout(resolve, 2500))]);
}

const host = document.getElementById('root');
if (!host) throw new Error('The page is missing its #root element.');

void fontsReady().then(() => {
  resetGlyphSets();
  createRoot(host).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
