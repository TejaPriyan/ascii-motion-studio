# ASCII Motion Studio: handoff

For the next engineer or coding agent. The owner is moving this project to Google Antigravity
(with Gemini 4 Neon), so nothing here depends on any particular tool. Read this file once, then
`AGENTS.md` for the working rules. Everything below was checked against the code on 2026-12-08;
where something was *not* verified, it says so.

Version 1.0.0. About 13.7k lines of TypeScript/TSX, 3.5k lines of CSS, 2.2k lines of tests.

---

## 1. Where things stand

The app is complete against the owner's brief (`docs/original-brief.md`, copied verbatim), with
one item not done (FFmpeg.wasm) and a few disclosed substitutions (section 8). It runs entirely in
the browser: load an image or video, get colored ASCII art, edit it live, export it.

**Evidence it works**

- `tests/run-ui.mjs`: 57 real-browser tests, all passing on the final build (headless Chromium 158,
  software WebGL). They open every supported format and every broken-file case, play and scrub
  video, switch on every effect, color mode and preset, edit every setting, export every format and
  check the files with ffprobe, ffmpeg and Pillow, check phone/tablet/desktop layouts, keyboard
  shortcuts, fullscreen, saved data, accessible names, and that no request leaves the device.
- Lower-level checks: `run-engine.mjs` (every effect changes pixels), `run-export.mjs` (exports
  validated with ffmpeg), `mux-check.ts` (MP4 writer with real H.264 and AAC packets),
  `file-protocol.mjs` (the build opens from `file://` with no console errors).
- `tsc` strict type-check passes (against type stand-ins, see below).
- The owner saw the app only through a hosted preview in claude.ai and the delivered files. They
  gave no feedback on the design or behaviour, so nothing has been tuned to their taste yet.

**What was not verified. Treat these as open work, not as facts.**

1. **Vite has never been run.** The build container had no package installs. `npm install`,
   `npm run dev` and `npm run build` have never executed. `vite.config.ts`, `package.json` and
   `tsconfig.json` follow current docs (Vite 8 with Rolldown, `@vitejs/plugin-react` 6, Tailwind 4)
   but are untested. The app itself was bundled by `scripts/build-offline.mjs` (esbuild plus the
   Tailwind compiler), which is what `dist-offline/` is.
2. **Types were checked against stand-ins**, not the real `@types/react`, `@types/react-dom` or
   `vite/client`. See `tools/`. Expect a few type errors the first time you run `npm run typecheck`.
3. **FFmpeg.wasm is not included** (brief section 2 and 11 ask for it).
4. **Only headless Chromium 158 with software WebGL was tested.** No Firefox, Safari or Edge, and
   no real-GPU frame rates.
5. **MP4 with AAC sound** was verified only by muxing real AAC packets from ffmpeg and playing the
   result back. The test Chromium has no AAC encoder, so the in-browser AAC path never ran.

**Version notes you can rely on** (from the Vite and Tailwind release notes, not from running
anything): `@vitejs/plugin-react` 6 requires Vite 8 and no longer includes Babel;
`@tailwindcss/vite` added Vite 8 to its peer range in March 2026, so `^4.3.0` should be fine.

### First three moves

1. `npm install`, `npm run typecheck` (fix what real types reveal), `npm run build`,
   `npm run preview`, click through the studio.
2. Run the UI suite against the Vite build and compare with the 57/57 baseline (section 7).
3. Decide on FFmpeg.wasm with the owner (section 10).

---

## 2. The brief in one page

The owner asked for **ASCII MOTION STUDIO**: a production-quality, browser-only creative studio
that turns uploaded images and video into colorful animated ASCII art, in the style of the viral
RGB-ASCII portrait Reels. Not a converter: an editor with real-time preview, 27 effects, 12 presets,
a timeline, comparison, a vertical Reels mode and real exports.

Hard rules from the brief: every control must work (no dead buttons, no mockups, no placeholder
effects); media never leaves the browser; no backend, no paid API, no AI; no TODOs for core
features; never claim an export succeeded without a real file; never save a WebM under an `.mp4`
name; never silently drop audio; fall back or explain when a browser API is missing. The owner also
said to make all decisions without asking unnecessary questions.

---

## 3. What the app is and what it outputs

**In:** JPG, JPEG, PNG, WEBP, BMP (up to 60 MB and 120 megapixels) and MP4, MOV, WEBM (up to 1 GB;
a warning above 200 MB). Drag and drop, browse, or paste. Three built-in samples are generated in
the browser (Studio bust, Bloom, Turntable reel with sound) so it can be tried with no file.

**Processing:** each frame is sampled to a character grid; brightness is
`0.299 R + 0.587 G + 0.114 B`, corrected for the character cell's aspect ratio, mapped through a
70-level ramp (Paul Bourke's, the brief's default) or another set, keeping each cell's original RGB.
Characters are drawn from a glyph atlas on a canvas (WebGL2, with a 2D fallback). There is no
per-character DOM.

**Out (exports):**

| Format | Details |
| --- | --- |
| PNG / JPG | Canvas render at 1080, 1920, 2560, 3840 or 5120 px on the long side; PNG can be transparent |
| TXT | The character grid, one line per row |
| HTML | One self-contained page, colored characters on black, every character escaped, no script |
| GIF | 320-1024 px, 8-30 fps, 32-256 colors, dither off / ordered / error diffusion, loop option, at most 900 frames, always silent (the dialog says so before and after) |
| WebM | WebCodecs VP9 (VP8 if needed) plus Opus sound, written by the app's own muxer. Falls back to `MediaRecorder` in real time |
| MP4 | WebCodecs H.264 plus AAC where the browser can encode AAC, otherwise Opus-in-MP4 with a notice; written by the app's own muxer. Falls back to `MediaRecorder` where it records MP4. If neither exists the MP4 card says so and offers WebM |

Video: 640-3840 px long side, 12-60 fps, quality Small / Balanced / Best (0.08 / 0.15 / 0.26 bits
per pixel), trim range, sound on or off. **Reels mode** is 9:16 at 1080 x 1920 and 30 fps with
watermark, title, @username, caption, progress bar and animated intro and outro, rendered from the
real art, never from a screenshot of the editor.

Also: copy ASCII text, save the current frame, save and load a project (JSON; the look only, never
media), custom presets, undo and redo (120 steps, drags coalesce into one step), recent presets,
a short history of file names opened and exported, randomize, reset, fullscreen, hide panels,
keyboard shortcuts (press `?`), a custom palette editor, and light and dark themes (the stage is
always dark).

**UI map.** Hash routes: `#home` (welcome and examples), `#studio`, `#presets` (preset gallery),
`#docs`. Studio: left rail with Media, Image, Video, Characters, Color, Effects, Presets; centre
stage with ASCII / Original / Split / Compare views, zoom, pan, fit, checkerboard or black
backdrop; right inspector with Adjust and Reels tabs; bottom timeline. Three layouts: desktop
(1200 px and up), tablet (900-1199 px, the inspector becomes a drawer), phone (below 900 px,
stacked with a bottom dock).

---

## 4. What was delivered from the build session

| File | What it is |
| --- | --- |
| `ascii-motion-studio-handoff.zip` | This project (123 files, no `node_modules`). Supersedes the earlier `ascii-motion-studio-source.zip`, which lacks these notes |
| `ascii-motion-studio.html` | The same app as one file, about 856 KB. Double-click to run; works from `file://` |
| A private claude.ai page | A hosted copy of the same build, for the owner to look at. Not reachable from other tools; you do not need it |
| `docs/studio.png` | A screenshot of the studio |

`dist-offline/index.html` is the single-file build. `dist-offline/embed.html` (not in the zip) is a
body-only variant the builder also writes for the claude.ai page; ignore it elsewhere.

---

## 5. Brief to code: where each requirement lives

Status: **Done**, **Done differently** (reason in section 8) or **Not done**.

| Brief | Status | Where | Verified by |
| --- | --- | --- | --- |
| 1 Core flow: upload, convert, preview, edit, play, export | Done | `studio/`, `runtime/studioRuntime.ts` | `image-sample`, `video-playback`, export tests |
| 2 Stack: React, TypeScript, Canvas, Workers, WebCodecs, HTML5 video, Web Audio | Done | `engine/`, `workers/` | whole suite |
| 2 Vite | Configured, never run | `vite.config.ts`, `index.html` | not verified |
| 2 Tailwind | Done differently: installed and imported, but components use hand-written CSS | `src/index.css`, `src/styles/` | n/a |
| 2 FFmpeg.wasm | **Not done** | see section 10 | n/a |
| 2 Lucide icons | Done differently: `react-icons/lu` (same icons) | all components | n/a |
| 3 Premium dark design, responsive | Done | `styles/`, `index.css` | `layout-phone`, `layout-tablet`, `light-theme-pages`, `timeline-never-overlaps`; desktop is the default size of every other test |
| 4 Nav: logo, Home, Studio, Explore presets, Documentation, theme toggle, Export, LOCAL PROCESSING | Done | `components/Navbar.tsx` | `shortcuts-and-theme`, `route-round-trip` |
| 4 Left sidebar with the seven sections, collapsible | Done | `studio/MediaPanel`, `ImagePanel`, `VideoPanel`, `CharactersPanel`, `ColorPanel`, `EffectsPanel`, `PresetsPanel`, `Studio.tsx` | `settings-change-the-picture` |
| 4 Preview: original, ASCII, compare, zoom, fit, fullscreen, checkerboard or black | Done | `studio/Stage.tsx`, `hooks/useFullscreen.ts` | `views`, `zoom-and-fit`, `compare-slider`, `fullscreen` |
| 4 Right panel controls (brightness to effect intensity) | Done | `studio/Inspector.tsx`, `ImagePanel`, `CharactersPanel`, `ColorPanel` | `settings-change-the-picture` |
| 4 Timeline: play, pause, stop, loop, time, scrub, speed, frame step, audio toggle | Done | `studio/Timeline.tsx`, `engine/transport.ts` (`PLAYBACK_RATES`) | `video-playback`, `timeline-never-overlaps` |
| 5 Upload: formats, drop zone, browse, info, progress, preview, remove, replace, graceful errors | Done | `engine/media.ts`, `utils/fileUtils.ts`, `studio/MediaPanel.tsx` | `open-*` and `reject-*` cases, `drag-and-drop`, `remove-and-clear` |
| 6 ASCII engine: brightness formula, aspect correction, charsets, 8 modes, no DOM-per-char, OffscreenCanvas and Workers | Done | `engine/asciiRenderer.ts`, `imageProcessor.ts`, `conversion.ts`, `converter.ts`, `workers/asciiWorker.ts`, `colorEngine.ts`, `charsets.ts` | `run-engine.mjs`, `color-modes-sweep` |
| 7 Image controls (60-300 columns, manual rows, quality, charsets, custom, density, spacing, font, bold, adjustments, invert, edges, color) | Done | `presets/ranges.ts`, `studio/*Panel.tsx` | `settings-change-the-picture`, `custom-characters-and-palette` |
| 8 Video engine: sync, timing, aspect, five speeds, loop, seek, step, progress, any frame rate, adaptive quality, frame cache | Done. Conversion is real-time rather than a pre-pass; export is frame by frame with progress and cancel | `engine/previewController.ts`, `transport.ts`, `videoProcessor.ts`, `frameCache.ts`, `utils/containerProbe.ts` | `video-playback`, `export-trimmed-range` |
| 9 27 effects with toggle, intensity, speed, colors, reset | Done | `engine/effectDefs.ts`, `effectsEngine.ts`, `gridEffects.ts`, `shaders.ts`, `glRenderer.ts`, `studio/EffectsPanel.tsx` | `effects-sweep`, `effects-change-the-picture`, `run-engine.mjs` |
| 10 12 presets with thumbnails, custom presets, glitch transition | Done | `presets/presets.ts`, `engine/thumbnails.ts`, `components/PresetGallery.tsx`, `pages/Explore.tsx` | `presets-sweep`, `custom-preset` |
| 11 Export: PNG, JPG, HTML, TXT, MP4, WebM, GIF, progress, cancel, audio rules | Done (without FFmpeg.wasm) | `engine/exportEngine.ts`, `muxers/`, `gifEncoder.ts`, `workers/gifWorker.ts`, `audioProcessor.ts`, `textExport.ts`, `studio/ExportDialog.tsx` | `export-*` tests, `run-export.mjs`, `mux-check.ts` |
| 12 Reels mode and overlays | Done | `engine/overlays.ts`, `frameComposer.ts`, `studio/Inspector.tsx` (Reels tab) | `export-reels` |
| 13 Comparison: original, ASCII, slider, toggle, video | Done | `studio/Stage.tsx` | `compare-slider`, `views` |
| 14 Performance: workers, cache, adaptive preview, debounce, cleanup, lazy loading, chunking, auto width reduction | Done. Slider drags are coalesced by the rAF preview loop (one conversion at a time, stale ones dropped); saves are debounced 400 ms; Docs, Explore and the export dialog load lazily | `previewController.ts`, `frameCache.ts`, `App.tsx`, `store/store.ts`, `studio/VideoPanel.tsx` (auto-reduce switch) | `open-huge.jpg`, layout tests |
| 15 Privacy: local only, nothing stored permanently, clear project, safe HTML | Done | `store/store.ts`, `utils/storage.ts`, `engine/textExport.ts` | `privacy-storage`, `remove-and-clear`, request guard in every test |
| 16 Extras (randomize, reset, save/load, copy, frame, fullscreen, hide panels, shortcuts, undo, recent, history, palette editor, welcome, samples) | Done | `studio/actions.ts`, `hooks/useShortcuts.ts`, `components/PaletteEditor.tsx`, `engine/demoAssets.ts`, `pages/Home.tsx` | `randomize-and-reset`, `project-save-and-load`, `history-recent-and-delete`, `keyboard-shortcuts` |
| 17 UI animations, skeletons | Done | `styles/`, `App.tsx` | visual checks |
| 18 Suggested file structure | Done differently, see below | | |
| 19 No fakes, no TODOs | Done (no TODO, FIXME or HACK in `src`, `tests`, `scripts`) | | `grep` |

**Brief's suggested files to actual files**

| Suggested | Actual |
| --- | --- |
| `components/UploadPanel.tsx` | `studio/MediaPanel.tsx` (plus the empty state in `studio/Studio.tsx`) |
| `components/PreviewCanvas.tsx` | `studio/Stage.tsx` |
| `components/SettingsPanel.tsx` | `studio/ImagePanel`, `VideoPanel`, `CharactersPanel`, `ColorPanel`, `Inspector` |
| `components/ExportPanel.tsx` | `studio/ExportDialog.tsx` |
| `components/PresetGallery.tsx` | `components/PresetGallery.tsx`, `studio/PresetsPanel.tsx`, `pages/Explore.tsx` |
| `workers/videoWorker.ts` | not needed: video frames go through `workers/asciiWorker.ts`; `workers/gifWorker.ts` is extra |
| `hooks/useMedia`, `useAsciiRenderer`, `useVideoPlayback` | `runtime/studioRuntime.ts` owns media, preview and exports; `hooks/useRuntime.ts` subscribes to it |
| `utils/canvasUtils.ts`, `performanceUtils.ts` | folded into `engine/` (`layout.ts`, `frameCache.ts`) and `utils/` |

---

## 6. Architecture

```
file or sample --> engine/media.ts (decode; utils/containerProbe.ts reads codecs, real fps, audio)
                          |
        studioRuntime.ts owns media, preview and exports; components talk to it via observables
              |                                              |
   engine/transport.ts                                engine/exportEngine.ts
   (video clock, or a virtual clock                   Session: its own converter, composer and
    for stills so effects keep moving)                video element, so the preview never stutters
              |                                              |
   engine/previewController.ts                               |
   (rAF loop: convert only when the source frame or          |
    conversion settings change; one conversion at a time)    |
              |                                              |
   engine/converter.ts --> workers/asciiWorker.ts (OffscreenCanvas) or main-thread fallback
              |             uses conversion.ts, asciiRenderer.ts, imageProcessor.ts (pure code)
              v
   GRID = cols x rows x 4 bytes: r, g, b, glyph index        (frameCache.ts keeps recent grids)
              |
   engine/gridEffects.ts   effects that rewrite characters; pure f(grid, settings, time)
              |
   engine/frameComposer.ts   grid + settings + time -> finished frame
              |-- glRenderer.ts   WebGL2: glyph atlas pass, then only the enabled effect passes
              |                   (shaders.ts, effectsEngine.ts, glyphAtlas.ts)
              |-- canvas2dRenderer.ts   fallback; shader effects switch off with a message
              '-- overlays.ts   title, handles, watermark, progress bar, intro, outro
              |
   preview canvas / engine/thumbnails.ts / export frames: all the same code path
```

**Invariants. Break one of these and something visible breaks.**

- Preview, thumbnails and export all go through `conversion.ts` and `FrameComposer`. Never fork
  them, or "what you see is what you export" stops being true.
- Effects are pure functions of `(grid, settings, time)` and noise is deterministic
  (`utils/noise.ts`), so seeking and export can re-create any frame exactly.
- Media is never persisted. `localStorage` holds only settings under `ams:project`, `ams:ui`,
  `ams:presets`, `ams:recent` and `ams:history` (file names only). Every storage access is
  wrapped, and the app works with storage blocked.
- A format is offered only if `detectExportSupport()` says it can be produced for real, and an
  `ExportResult` exists only after bytes exist. Keep it that way.
- User-supplied text (file names, titles, custom characters) is rendered as text, never as HTML.
  The HTML export escapes everything it writes.
- No request may leave the device. The UI tests fail on any request to another origin.
- Heavy work is off the main thread and never queues more than one conversion at a time.

**Data model** (`src/types/index.ts`): `Settings` (columns, rows, quality, charset, density,
spacing, font, adjustments, color mode, gradient, palette, background, speed, `effects` map of 27
`EffectState`), `FrameSettings` (Reels and overlays), `Project = { settings, frame }`, `MediaInfo`.
`presets/defaults.ts` has the defaults, `presets/ranges.ts` the slider ranges, clamping and the
project-file format, `store/store.ts` the state, undo and redo, persistence and toasts.

**Styling.** Plain CSS split by area in `src/styles/` (about 3.2k lines), with design tokens as CSS
variables and both themes. `src/index.css` imports Tailwind (reset and base), then these files and
the inlined fonts (Fira Sans, Anonymous Pro, both OFL). Utility classes appear in only a handful of
places. Breakpoints are 900 and 1200 px, plus container queries on the stage toolbar, the status
line and the timeline (so a narrow stage inside a wide window still lays out correctly).

---

## 7. Build, run and test

Requires Node 20.19+ or 22.12+.

```bash
npm install
npm run dev            # Vite dev server
npm run build          # Vite build into dist/
npm run preview        # serve dist/
npm run typecheck      # tsc --noEmit -p tsconfig.json
npm run build:offline  # single-file build into dist-offline/ (esbuild + Tailwind compiler, no Vite)
```

`npm run build:offline` exists because the first version was built where Vite could not be
installed. It mirrors Vite's `?worker&inline` imports with a small esbuild plugin and inlines the
fonts. Keep it working until the Vite build is proven equal, then decide whether to keep it.
`tools/tsconfig.offline-*.json` and `tools/offline-types/` are the type-check stand-ins used in that
container; the real `tsconfig.json` does not use them.

**Test prerequisites** (none of these are in `package.json`):

- Playwright with Chromium: `npm i -D playwright && npx playwright install chromium`. The test
  scripts load it with `createRequire(import.meta.url)('playwright')`, so it must resolve from the
  project's `node_modules`.
- `ffmpeg` and `ffprobe` on the PATH.
- Python 3 with Pillow and numpy (`tests/make-fixtures.py` needs numpy as well).

```bash
python3 -I tests/make-fixtures.py <fixtures dir>
node tests/run-ui.mjs dist-offline <fixtures dir> <out dir> [name filter]   # 57 tests, about 9 minutes
node tests/file-protocol.mjs dist-offline/index.html
```

More (engine pixel checks, export harness, MP4 mux check) are in the README's Tests section.
`run-ui.mjs` takes a **directory** and serves it with `tests/serve.mjs`, so the same command can
target a Vite `dist/` once it exists: `node tests/run-ui.mjs dist <fixtures dir> <out dir>`. I
widened `serve.mjs`'s MIME table for that (stylesheets and fonts) but have not been able to run it.
Some tests may assume the single-file layout; fix those rather than weakening them.

Notes for running the suite: tests run one after another. In software-rendering Chromium the
generated "Turntable reel" sample takes 10-15 s to appear, so waits are generous; on a real GPU the
suite should be faster. The Python snippets inside `run-ui.mjs` print Pillow deprecation warnings
(`Image.getdata`); harmless today, but fix them before Pillow 14.

---

## 8. Decisions and deviations, with reasons

1. **Offline builder and type stand-ins.** No network meant no `npm install`. Rather than ship an
   unbuilt project, the app was bundled with the tools that were installed. This is why section 1
   lists Vite and real types as unverified.
2. **`react-icons/lu` instead of `lucide-react`.** Same Lucide icons, and it was the one that was
   available. Swap the imports if the owner insists on the package named in the brief.
3. **No FFmpeg.wasm.** It could not be installed, and the app does not need it: WebCodecs plus the
   app's own MP4, WebM and GIF writers cover every format. What is lost is a third path for
   browsers that have neither WebCodecs nor `MediaRecorder` for a format; the dialog says so there.
4. **Own muxers** (`muxers/mp4Muxer.ts`, `webmMuxer.ts`, `gifEncoder.ts`) so files are real,
   seekable (index before data) and not dependent on a library that could not be installed.
5. **Hand-written CSS** with Tailwind as the reset and base only. It gave tighter control over the
   studio's dense panels. A migration to utility classes is optional and has no functional effect.
6. **One conversion worker** serves preview, export and thumbnails, instead of a separate video
   worker.
7. **Reels default 30 fps** (the brief), not the source's rate.
8. **Light theme exists, the stage stays dark** so previews always read as a black canvas.
9. **Some code exists only because the first host was a sandboxed claude.ai page**: the save path
   in `utils/download.ts` (`runsInHost()` uses the host's `downloads` capability there and an
   ordinary download elsewhere), two-step "press again" buttons instead of `confirm()`, clipboard
   and fullscreen fallbacks, plain hash routes, and `dist-offline/embed.html`. All of it is safe
   in a normal browser. Leave it unless you are certain.
10. **No LICENSE file** was added. Ask the owner. The two fonts are SIL OFL (licenses in
    `src/assets/fonts/`).

---

## 9. Known limits and risks

- Section 1 items 1 to 5.
- Real-GPU performance is unmeasured. The adaptive-quality limits in `engine/previewController.ts`
  (`SIZE_CAPS`, the cap applied while playing in `auto` quality, and `previewColumns()`, which
  produces the "Preview reduced from N columns" message) were set against software rendering and
  should be re-tuned on real hardware with a long 1080p clip.
- Firefox and Safari differences are unknown. The likely trouble spots are WebCodecs codec
  strings, `MediaRecorder` MIME types, `OffscreenCanvas` in workers and `requestVideoFrameCallback`.
  Each has a fallback; none has been exercised outside Chromium.
- `.mov` files decode only if the browser can play them (usually H.264 in MOV); otherwise the app
  shows a specific "can't decode" message. That is by design, not a bug.
- Exports that need a lot of memory (4K, long clips) can fail in low-memory browsers; the dialog
  shows the error and the app stays usable.

---

## 10. Recommended next steps

Highest first. Each has a check that says when it is done.

1. **Prove the real toolchain.** `npm install`, fix type errors, `npm run build`, run the UI suite
   against `dist/`. Done when typecheck is clean, the build succeeds and the suite passes 57/57
   (or the differences are understood and recorded).
2. **Add Playwright as a devDependency and a `test` script** so the suite runs with one command.
3. **FFmpeg.wasm as a third export strategy**, if the owner still wants it. Plug in at
   `ExportSupport` (`exportEngine.ts`: today `'encoder' | 'recorder' | null`) and the
   `runExport()` dispatcher: render frames through the existing `Session`, hand them to ffmpeg.wasm,
   return an `ExportResult`. Constraints: self-host the wasm and core files (a CDN would break the
   no-request rule and the privacy test); prefer the single-thread core (the multi-thread one needs
   cross-origin isolation headers); check the licence of the core build you pick (some builds
   include GPL codecs such as x264); load it lazily so first paint is unaffected. Done when, with
   `VideoEncoder` and `MediaRecorder` disabled, MP4 and WebM still export and pass ffprobe/ffmpeg,
   and the privacy test still passes.
4. **Cross-browser pass**: run the suite on Firefox and WebKit in Playwright, then by hand on real
   Safari and Firefox. Record what differs in the README's browser section.
5. **Real-GPU performance pass**, as in section 9.
6. **In-browser AAC check** in desktop Chrome or Edge: export an MP4 from the Turntable reel sample
   with sound on and confirm the audio plays in QuickTime or VLC.
7. Optional: migrate styles to Tailwind utilities; replace `Image.getdata` in the tests;
   run an axe accessibility audit on top of the built-in scan.

**Questions only the owner can answer**: is FFmpeg.wasm a hard requirement, or is the native
pipeline acceptable? Where will it be hosted (any static host works; use HTTPS in production so
WebCodecs is available)? Which licence?

---

## 11. Gotchas

- The root `index.html` is the Vite entry; `dist-offline/index.html` is generated output. Never
  edit the second by hand. Rebuild with `npm run build:offline` after any change to `src/`.
- After any change, run the relevant tests, not only the type-check: the engine is pixel-based and
  type-correct code can still draw the wrong thing. `node tests/run-ui.mjs ... <filter>` runs a
  subset by name.
- Layout bugs here have usually been about width, not device: check about 1200 px with both
  panels open (the stage is only about 520 px wide) as well as phone and tablet sizes.
  `timeline-never-overlaps` guards the timeline row.
- Keep user-facing copy honest: if a format or feature depends on the browser, the UI must say what
  will happen before the user commits (the export dialog's `FormatNotes` and `Summary` do this).
- The test suite's request guard fails on any external request. Do not add web fonts, analytics or
  CDN scripts.
