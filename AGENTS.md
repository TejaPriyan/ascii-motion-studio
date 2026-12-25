# AGENTS.md

ASCII Motion Studio: a browser-only React + TypeScript studio that turns images and video into
animated, colorful ASCII art and exports PNG, JPG, TXT, HTML, GIF, WebM and MP4. No backend. The
user's media never leaves the browser.

**Read `docs/HANDOFF.md` first.** It has the status, what is and is not verified, the architecture,
the brief-to-code map and the prioritized next steps. The owner's original brief is
`docs/original-brief.md`. This file is only the working rules, kept short on purpose.

## Commands

```bash
npm install
npm run dev            # Vite dev server
npm run build          # Vite build into dist/
npm run preview
npm run typecheck      # tsc --noEmit -p tsconfig.json
npm run build:offline  # single-file build into dist-offline/index.html (esbuild, no Vite)
```

Tests need Playwright with Chromium, `ffmpeg`, `ffprobe` and Python 3 with Pillow and numpy. None
of these are in `package.json` yet (adding Playwright is a first task).

```bash
python3 -I tests/make-fixtures.py <fixtures dir>
node tests/run-ui.mjs dist-offline <fixtures dir> <out dir> [name filter]   # 57 tests, about 9 min
node tests/file-protocol.mjs dist-offline/index.html
```

## Do not assume these are fine

- The Vite build has **never been run**. `package.json`, `vite.config.ts` and `tsconfig.json` are
  untested. The app was built with `scripts/build-offline.mjs`.
- The code was type-checked against stand-ins in `tools/offline-types/`, not the real React and Vite
  types. Expect a few errors on the first real `npm run typecheck`.
- Only headless Chromium 158 with software WebGL was tested. Firefox and Safari are untested.
- FFmpeg.wasm is not included. In-browser AAC audio for MP4 never ran (no AAC encoder in the test
  Chromium); the MP4 writer was checked with real AAC packets in `tests/mux-check.ts`.

When you report results, say exactly which of these you ran and what you did not.

## Product rules (from the brief; do not break)

- Every control must do something real. No placeholder buttons, no fake previews, no TODOs for
  core features.
- No network requests from the app: no CDN scripts or fonts, no analytics, no AI services. The UI
  tests fail on any request to another origin.
- Never persist media. Only settings are stored, as `localStorage` keys prefixed `ams:`.
- User text (file names, titles, custom characters) is rendered as text, never as HTML.
- Exports are real files or an honest error. Never save a WebM under an `.mp4` name, never drop
  audio silently, never report success without bytes. Offer a format only if
  `detectExportSupport()` says this browser can make it.

## Engineering rules

- Preview, thumbnails and export all go through `engine/conversion.ts` and `engine/frameComposer.ts`.
  Do not fork them.
- Effects are pure functions of `(grid, settings, time)`; noise is deterministic (`utils/noise.ts`)
  so seeking and export reproduce frames exactly.
- No per-character DOM. Characters are drawn from a glyph atlas (WebGL2, 2D fallback).
- Heavy work stays off the main thread and never queues more than one conversion at a time.
- TypeScript is strict with `noUnusedLocals` and `noUnusedParameters`. Match the surrounding
  style: a short `/** ... */` header saying what a module is for, camelCase files in `engine/`,
  PascalCase components, state through the small observable store in `store/` (no state library).
- Styles are plain CSS by area in `src/styles/`, using the CSS variables defined there; both themes
  must work, and the stage is always dark. Check about 1200 px wide with both panels open, plus
  phone and tablet sizes, after any layout change.
- Do not edit generated output (`dist/`, `dist-offline/`). Rebuild instead.
- Add dependencies only when they do real work; the brief asks to avoid unnecessary ones.
- After a change: type-check, rebuild, run the affected tests, and run the full suite before you
  call anything finished.

## Code map

```
src/engine/       conversion, effects, WebGL and 2D renderers, export, muxers, transport
src/workers/      ASCII conversion worker, GIF encoder worker (imported with ?worker&inline)
src/runtime/      studioRuntime.ts: owns media, preview and exports
src/store/        observable store: project, undo/redo, persistence, toasts
src/studio/       studio screen: panels, stage, timeline, inspector, export dialog
src/pages/        home, preset gallery, documentation
src/components/   navbar, controls, dialogs, toasts, palette editor
src/presets/      defaults, the 12 presets, slider ranges
src/styles/       CSS by area      tests/  Playwright + engine checks      scripts/  single-file builder
```
