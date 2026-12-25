# ASCII Motion Studio

**Live App:** [tejapriyan-ascii-motion.vercel.app](https://tejapriyan-ascii-motion.vercel.app/)

[![CI](https://github.com/TejaPriyan/ascii-motion-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/TejaPriyan/ascii-motion-studio/actions/workflows/ci.yml)

Turn images and video into animated, colorful ASCII art. Everything runs in the browser:
your files are never uploaded, there is no backend, no account and no API key.

![Studio](docs/studio.png)

> **Taking over this project?** Start with [`docs/HANDOFF.md`](docs/HANDOFF.md) (status, what is and
> isn't verified, architecture, next steps) and [`AGENTS.md`](AGENTS.md) (working rules).
> [`docs/KICKOFF-PROMPT.md`](docs/KICKOFF-PROMPT.md) is a paste-ready brief for a coding agent.

## Open it

There are two ways to run it.

**Just open the file.** `dist-offline/index.html` is the whole app in one file (fonts, workers and
styles are inlined). Double-click it, or drop it on any static host. It works from `file://`.

**Build it from source.**

```bash
npm install
npm run dev        # development server
npm run build      # production build into dist/
npm run preview    # serve the production build
npm run typecheck  # tsc --noEmit
```

Requires Node 20.19+ or 22.12+. Stack: React 19, Vite 8, TypeScript 6, Tailwind CSS 4, Canvas 2D,
WebGL2, Web Workers, WebCodecs, Web Audio. Icons are the Lucide set (through `react-icons/lu`).

> `npm run build:offline` runs `scripts/build-offline.mjs`, a small esbuild-based builder that
> produces the single-file build without Vite. It exists because the first version of this project
> was built where the Vite packages could not be installed (see "What was and wasn't verified").

## What it does

- **Media in.** Drag and drop, browse, or paste. JPG, PNG, WEBP, BMP up to 60 MB and 120 megapixels;
  MP4, MOV, WEBM up to 1 GB. Files that are the wrong type, empty, damaged, or use a codec the
  browser can't play get a specific message and leave the studio usable.
- **Real conversion.** Each frame is sampled to a character grid; brightness is
  `0.299 R + 0.587 G + 0.114 B`, corrected for the cell's aspect ratio, and mapped through a
  70-level character ramp (or one of the other sets, or your own). No DOM per character: the grid
  is a typed array drawn from a glyph atlas on a canvas.
- **Color modes.** Original colors, monochrome, grayscale, RGB mosaic, RGB gradient, custom
  gradient, green / red / blue terminal, custom color, and a palette you edit.
- **27 effects** in four groups (RGB, digital, motion, artistic). Each has a switch, intensity,
  speed and a reset, plus color pickers where a color makes sense: RGB split, chromatic aberration,
  RGB glow, color shift, neon RGB, color wave, glitch, digital noise, scanlines, VHS distortion,
  pixel flicker, signal interference, datamosh, wave distortion, ripple, zoom pulse, character
  flow, camera shake, horizontal drift, vertical drift, matrix rain, typewriter reveal, ASCII
  dissolve, particle transition, edge glow, digital fire, cyberpunk terminal. Images animate
  continuously; video effects stay in sync with playback.
- **12 presets** with live thumbnails made by the same engine on your media, plus presets you
  save yourself (kept in this browser). Randomize, reset, undo and redo.
- **Reels mode.** 9:16 at 1080 × 1920 and 30 fps, with title, caption, @username, watermark,
  progress bar and animated intro and outro.
- **Views.** ASCII, original, side by side, and a draggable before/after divider; zoom, pan, fit,
  checkerboard or black background, fullscreen, hide panels.
- **Timeline.** Play, pause, stop, loop, scrub, frame step, speed, trim, sound toggle.
- **Export.** PNG, JPG, TXT, HTML, GIF, WebM and MP4, with resolution, frame rate, length and
  quality, live progress and a cancel button. Copy the ASCII text or save the current frame.
- **Project files.** Save and load the look as a small JSON file. Media is never inside it.

Press `?` in the studio for every keyboard shortcut; the Documentation page covers the rest.

## Exports and sound

Nothing is faked: a file is only offered when this browser can produce it for real.

| Format | How it is made |
| --- | --- |
| PNG, JPG | Canvas render at the chosen size |
| TXT | The character grid, one line per row |
| HTML | One self-contained file; every character is escaped, no script, no external requests |
| GIF | Median-cut palette and LZW in a Web Worker |
| WebM | WebCodecs VP9 (VP8 if needed) with Opus sound, muxed by the app. Falls back to `MediaRecorder` in real time where WebCodecs is missing |
| MP4 | WebCodecs H.264 (High, Main, then Baseline) muxed by the app, with AAC sound where the browser can encode AAC. Falls back to `MediaRecorder` where it records MP4. If neither exists the MP4 card says so and WebM is offered; a WebM is never saved under an `.mp4` name |

Sound is never dropped silently. If a format or browser can't carry the sound, the export screen
says so before and after. In a browser without an AAC encoder the MP4 keeps its sound as Opus and
says that some players may not play it. GIF can't carry sound at all, so the dialog says the
export will be silent before you start and again when it is done.

## Privacy and safety

- All processing is local. The app never contacts another server, and the test suite fails any
  test that sees a request to one.
- Media is held in memory only. Settings, interface preferences, custom presets and a short log of
  the file names you opened and exported are saved in `localStorage` (a few KB). **Delete saved
  settings and presets** in the Media panel removes all of it, and **Clear project** removes the
  loaded file, resets every setting and empties the log.
- File names and the text you type (titles, captions, custom characters) are rendered as text, never
  as HTML. The HTML export escapes everything it writes.
- No AI services are used. Conversion is plain pixel math.

## Layout of the code

```
src/
  engine/      pixel pipeline, effects, WebGL and 2D renderers, export, muxers, transport
  workers/     ASCII conversion worker, GIF encoder worker
  runtime/     one object that owns media, preview and exports
  store/       small observable store with undo, persistence and toasts
  studio/      the studio screen: panels, stage, timeline, inspector, export dialog
  pages/       home, explore presets, documentation
  components/  navbar, controls, dialogs, toasts, palette editor
  presets/     defaults, the 12 presets, slider ranges
  styles/      plain CSS split by area (Tailwind v4 provides the reset and base)
tests/         browser and engine checks (see below)
scripts/       the single-file builder
tools/         type-check stand-ins for the React and Vite type packages (see the last section)
docs/          handoff notes, the original brief, and the screenshot above
AGENTS.md      short working rules for coding agents
```

Data flow: a worker turns each source frame into a grid of `(r, g, b, glyph)` cells; grid effects
run on that grid; the renderer draws the grid from a glyph atlas (WebGL2, with a 2D canvas
fallback) and applies pixel effects; one `FrameComposer` adds overlays. Preview, thumbnails and
export all go through the same composer, so what you see is what is exported.

## Browser support

Aimed at current Chrome, Edge, Firefox and Safari; only Chromium has been tested (see the end).
Chromium has the most complete support: WebCodecs for
fast MP4 and WebM export, WebGL2 for the pixel effects. Where WebGL2 is missing the preview falls
back to a 2D renderer and the effects that need shaders switch off with a message. Where
WebCodecs is missing, video export uses `MediaRecorder`. Very large videos get a warning and a
lower default width so the preview stays smooth.

## Tests

Run against the single-file build (or any built folder, since the runner serves a directory).
They need Playwright with Chromium (not yet a project dependency: `npm i -D playwright && npx
playwright install chromium`), `ffmpeg` and `ffprobe`, and Python with Pillow and numpy.

```bash
npm run build:offline                                          # dist-offline/index.html
python3 -I tests/make-fixtures.py <fixtures dir>               # images, videos and broken files
node tests/run-ui.mjs dist-offline <fixtures dir> <out dir> [name filter]
node tests/file-protocol.mjs dist-offline/index.html           # opens the build from file://

# lower-level checks, built from a separate entry point
node scripts/build-offline.mjs --entry tests/export-harness.ts --out <harness dir> --no-minify
mkdir -p <harness dir>/fixtures && cp <fixtures dir>/* <harness dir>/fixtures/
node tests/run-export.mjs <harness dir> <out dir> [case filter]  # exports validated with ffmpeg
node scripts/build-offline.mjs --entry tests/engine-harness.ts --out <engine dir> --no-minify
node tests/run-engine.mjs <engine dir> <out dir>               # every effect changes pixels
npx tsx tests/mux-check.ts <work dir>                          # MP4 writer with real H.264 + AAC packets
```

`run-ui.mjs` drives the real interface: it opens every supported format and every kind of broken
file, plays and scrubs video, switches on each effect, color mode and preset, edits every setting,
exports every format and checks the files with ffprobe, ffmpeg and Pillow (sizes, codecs, frame
counts, audio, overlays, text round-trips), then checks layouts at phone and tablet sizes,
keyboard shortcuts, fullscreen, saved data, accessibility names, and that nothing leaves the
device.

## What was and wasn't verified

Built and tested in a container with no package installs and no network, so:

- **Vite was never run.** `npm install` and `npm run build` have not been executed here. The code
  type-checks (against a local stand-in for the React type packages), and the same sources were
  bundled with esbuild and Tailwind's compiler, which is what `dist-offline/` is. The Vite
  config, `package.json` and `tsconfig.json` follow the current docs but are untested. If
  `npm run build` complains, `npm run build:offline` still works.
- **FFmpeg.wasm is not included.** It could not be installed here, and the app does not need it:
  WebCodecs plus the built-in WebM, MP4 and GIF writers cover every format offered. The cost is
  that a browser with neither WebCodecs nor `MediaRecorder` for a format can't export that
  format, and the dialog says so. Adding FFmpeg.wasm as a third path would be the next step.
- **`lucide-react` is replaced by `react-icons/lu`**, which ships the same Lucide icons.
- **MP4 with AAC sound** was checked by muxing real H.264 and AAC packets from ffmpeg and playing
  the result back, not by encoding AAC in a browser: the Chromium used for testing can't encode it.
- Tested in headless Chromium 158 with software WebGL. Firefox and Safari were not run, and real
  GPU frame rates were not measured.

Fonts: Fira Sans and Anonymous Pro, both SIL Open Font License (licenses in `src/assets/fonts/`).
