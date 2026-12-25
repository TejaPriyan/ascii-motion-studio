# Kickoff prompt for the next agent

Paste this into Google Antigravity (or any coding agent) with the project folder open. It is
written to be tool-neutral.

---

You are taking over **ASCII Motion Studio**, a browser-only React + TypeScript app that turns
images and video into animated, colorful ASCII art and exports PNG, JPG, TXT, HTML, GIF, WebM and
MP4. A previous agent built version 1.0; the owner has moved the project to you.

Start by reading, in this order:
1. `AGENTS.md` (working rules)
2. `docs/HANDOFF.md` (status, what is and is not verified, architecture, next steps)
3. `docs/original-brief.md` (the owner's original brief, verbatim)

Then do these, in order, and report after each:

1. **Prove the real toolchain.** The Vite build has never been run. Run `npm install`,
   `npm run typecheck` (fix real type errors; the code was only checked against stand-in types),
   `npm run build` and `npm run preview`. Open the app, load the built-in samples and click through
   the studio.
2. **Make the tests runnable and run them.** Add Playwright as a dev dependency and install
   Chromium. Generate fixtures with `python3 -I tests/make-fixtures.py <dir>`, then run
   `node tests/run-ui.mjs dist-offline <fixtures dir> <out dir>` (57 tests, all passing at
   handoff). Run it against the Vite `dist/` build too and explain any difference.
3. **Report status honestly**: what passes, what you changed, and what you could not verify.
4. Only then take on the next items in `docs/HANDOFF.md` section 10 (FFmpeg.wasm as a third export
   path, cross-browser pass, real-GPU performance pass). Ask the owner before starting FFmpeg.wasm:
   it is a large addition and may not be needed.

Rules that apply throughout: every control must really work; no network requests from the app;
never persist media; exports are real files or an honest error; do not weaken or delete a test to
make it pass; do not edit `dist/` or `dist-offline/` by hand. Use the built-in browser to look at
UI changes, in addition to the test suite. The owner prefers that you make reasonable decisions
yourself and keep updates short.
