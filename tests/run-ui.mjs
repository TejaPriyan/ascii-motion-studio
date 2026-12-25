/**
 * Drives the built app in a real browser: opening media, playback, effects, presets,
 * undo, project files, shortcuts, layouts and real exports checked with ffprobe.
 *
 * Usage: node tests/run-ui.mjs <dist dir> <fixtures dir> <output dir> [name filter]
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [dist, fixtures, out, filter = ''] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const { server, url } = await serve(dist);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

const results = [];
const ART = 'canvas[aria-label="ASCII art preview"]';
const ORIGINAL = 'canvas[aria-label="Original picture"]';

function probe(file) {
  const raw = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,nb_frames,sample_rate,channels:format=duration,format_name', '-of', 'json', file]);
  return JSON.parse(raw.toString());
}

const sessions = [];

async function open(viewport = { width: 1440, height: 900 }, route = 'studio', extra = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, deviceScaleFactor: 1, ...extra });
  const page = await context.newPage();
  const problems = [];
  sessions.push({ context, page, problems });
  // Nothing may leave this device: every request must go to the local server or be an in-page blob/data URL.
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(url) && !/^(data|blob|about):/.test(u)) problems.push(`external request: ${u.slice(0, 120)}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto(`${url}#${route}`);
  await page.waitForSelector('.app');
  return { page, context, problems };
}

/** Pixel summary of the ASCII preview canvas. */
async function art(page) {
  return page.evaluate((sel) => {
    const c = document.querySelector(sel);
    if (!c || !c.width) return null;
    const ctx = c.getContext('2d');
    const { data } = ctx.getImageData(0, 0, c.width, c.height);
    let lit = 0;
    let hash = 0;
    for (let i = 0; i < data.length; i += 4 * 7) {
      if (data[i] + data[i + 1] + data[i + 2] > 60) lit++;
      hash = (hash * 31 + data[i] * 3 + data[i + 1] * 5 + data[i + 2] * 7) >>> 0;
    }
    return { w: c.width, h: c.height, lit, hash, ready: c.dataset.ready ?? null };
  }, ART);
}

async function waitArt(page, timeout = 15000) {
  await page.waitForFunction(
    (sel) => {
      const c = document.querySelector(sel);
      return c && c.dataset.ready && c.width > 10;
    },
    ART,
    { timeout },
  );
  await page.waitForTimeout(350);
}

async function loadSample(page, name) {
  await page.getByRole('button', { name: new RegExp(name, 'i') }).first().click();
  await waitArt(page);
}

async function openPanel(page, label) {
  const btn = page.locator('.rail-btn', { hasText: label }).first();
  if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click();
  await page.waitForTimeout(150);
}

const timeText = (page) => page.locator('.tl-times .time').first().innerText();
const seconds = (t) => {
  const [m, s] = t.split(':');
  return Number(m) * 60 + Number(s);
};

async function test(name, fn) {
  if (filter && !name.includes(filter)) return;
  const started = Date.now();
  sessions.length = 0;
  try {
    await fn();
    const problems = sessions.flatMap((s) => s.problems);
    results.push({ name, ok: problems.length === 0, note: problems.join(' | ').slice(0, 500), ms: Date.now() - started });
  } catch (error) {
    results.push({ name, ok: false, note: String(error.message ?? error).split('\n')[0].slice(0, 500), ms: Date.now() - started });
    try {
      const last = sessions.at(-1);
      if (last) await last.page.screenshot({ path: path.join(out, `FAIL-${name}.png`) });
    } catch {
      /* ignore */
    }
  } finally {
    for (const s of sessions) await s.context.close().catch(() => undefined);
  }
  const r = results.at(-1);
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${name}  (${(r.ms / 1000).toFixed(1)} s)${r.note ? `\n      ${r.note}` : ''}`);
}

function check(cond, message) {
  if (!cond) throw new Error(message);
}

/* ── scenarios ──────────────────────────────────────────────────────────── */

await test('image-sample', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  const a = await art(page);
  check(a && a.lit > 500, `preview looks empty: ${JSON.stringify(a)}`);
  await page.waitForFunction(() => /characters/.test(document.querySelector('.stage-status')?.textContent ?? ''), null, { timeout: 4000 });
  const status = await page.locator('.stage-status').innerText();
  check(!/\d+ fps/.test(status), `a still with no effects should not report a frame rate: ${status}`);
  await page.screenshot({ path: path.join(out, 'image-sample.png') });
  return s;
});

await test('views', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  const base = await art(page);
  for (const view of ['Original', 'Split', 'Compare', 'ASCII']) {
    await page.getByRole('button', { name: view, exact: true }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, `view-${view.toLowerCase()}.png`) });
  }
  const after = await art(page);
  check(after && after.lit > 500, 'ASCII view did not come back');
  check(Math.abs(after.w - base.w) < 4, 'canvas size changed unexpectedly');
  return s;
});

await test('zoom-and-fit', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  const before = await page.locator('.art-ascii').boundingBox();
  await page.getByRole('button', { name: /Zoom in/ }).click();
  await page.getByRole('button', { name: /Zoom in/ }).click();
  await page.waitForTimeout(500);
  const zoomed = await page.locator('.art-ascii').boundingBox();
  check(zoomed.width > before.width * 1.4, `zoom did not enlarge (${before.width} -> ${zoomed.width})`);
  check((await page.locator('.zoom-readout').innerText()) === '156%', 'zoom readout wrong');
  await page.getByRole('button', { name: /Fit to window/ }).click();
  await page.waitForTimeout(400);
  const fit = await page.locator('.art-ascii').boundingBox();
  check(Math.abs(fit.width - before.width) < 3, 'fit did not restore the size');
  return s;
});

await test('video-playback', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await page.waitForTimeout(800);
  const total = seconds((await page.locator('.tl-times .time-total').innerText()).replace('/', '').trim());
  check(total > 2.5 && total < 3.5, `unexpected duration ${total}`);
  const wrapped = (a, b) => (b - a + total) % total;
  const t1 = seconds(await timeText(page));
  await page.waitForTimeout(600);
  const t2 = seconds(await timeText(page));
  const moved = wrapped(t1, t2);
  check(moved > 0.3 && moved < 0.95, `time did not advance in real time while playing (${t1} -> ${t2})`);
  await page.getByRole('button', { name: /^Pause/ }).click();
  await page.waitForTimeout(300);
  const p1 = seconds(await timeText(page));
  await page.waitForTimeout(700);
  const p2 = seconds(await timeText(page));
  check(Math.abs(p2 - p1) < 0.05, 'time kept moving after pause');
  await page.getByRole('button', { name: /Next frame/ }).click();
  await page.waitForTimeout(250);
  const n1 = seconds(await timeText(page));
  check(Math.abs(n1 - p2 - 1 / 24) < 0.02 || n1 > p2, `next frame did not advance (${p2} -> ${n1})`);
  await page.getByRole('button', { name: /Previous frame/ }).click();
  await page.waitForTimeout(250);
  const n2 = seconds(await timeText(page));
  check(n2 < n1, 'previous frame did not go back');
  const track = await page.locator('.scrub').boundingBox();
  await page.mouse.click(track.x + track.width * 0.5, track.y + track.height / 2);
  await page.waitForTimeout(500);
  const mid = seconds(await timeText(page));
  check(Math.abs(mid - total / 2) < total * 0.12, `scrub landed at ${mid} of ${total}`);
  const midArt = await art(page);
  check(midArt && midArt.lit > 300, 'preview is empty after scrubbing');
  await page.getByRole('button', { name: /Stop and return/ }).click();
  await page.waitForTimeout(300);
  check(seconds(await timeText(page)) < 0.1, 'stop did not rewind');
  // loop off: play from near the end and it must stop at the end
  const loopBtn = page.getByRole('button', { name: /^Loop/ });
  if ((await loopBtn.getAttribute('aria-pressed')) === 'true') await loopBtn.click();
  await page.mouse.click(track.x + track.width * 0.93, track.y + track.height / 2);
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Play/ }).click();
  await page.waitForTimeout(1800);
  check((await page.getByRole('button', { name: /^Play/ }).count()) === 1, 'playback did not stop at the end with loop off');
  // speed
  await page.locator('.tl-speed select').selectOption({ index: 0 });
  const hasSound = await page.getByRole('button', { name: /Sound is/ }).count();
  check(hasSound === 1, 'sound button missing for a clip with sound');
  const soundBtn = page.getByRole('button', { name: /Sound is/ });
  const before = await soundBtn.getAttribute('aria-label');
  await soundBtn.click();
  await page.waitForTimeout(250);
  check((await soundBtn.getAttribute('aria-label')) !== before, 'sound toggle did not switch');
  await page.screenshot({ path: path.join(out, 'video-playback.png') });
});

await test('effects-change-the-picture', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /Pause|Play/ }).first().click().catch(() => undefined);
  await openPanel(page, 'Effects');
  const before = await art(page);
  const toggle = page.getByRole('switch', { name: 'RGB split' }).first();
  await toggle.click();
  await page.waitForTimeout(900);
  const after = await art(page);
  check(before.hash !== after.hash, 'RGB split did not change the picture');
  check((await toggle.getAttribute('aria-checked')) === 'true', 'switch did not turn on');
  await page.screenshot({ path: path.join(out, 'effects.png') });
  return s;
});

await test('presets-apply', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await openPanel(page, 'Presets');
  await page.waitForTimeout(2500);
  const before = await art(page);
  const card = page.locator('.preset-card', { hasText: 'Matrix Terminal' }).first();
  await card.click();
  await page.waitForTimeout(1200);
  const after = await art(page);
  check(before.hash !== after.hash, 'preset did not change the picture');
  check((await card.getAttribute('aria-pressed')) === 'true', 'preset not marked as in use');
  await page.screenshot({ path: path.join(out, 'presets-panel.png') });
  return s;
});

await test('undo-redo', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  const num = page.getByLabel('Brightness value');
  const original = await num.inputValue();
  await num.fill('40');
  await num.press('Enter');
  await page.waitForTimeout(300);
  check((await num.inputValue()) === '40', 'value not applied');
  await page.getByRole('button', { name: /^Undo/ }).click();
  await page.waitForTimeout(300);
  check((await num.inputValue()) === original, `undo did not restore ${original}`);
  await page.getByRole('button', { name: /^Redo/ }).click();
  await page.waitForTimeout(300);
  check((await num.inputValue()) === '40', 'redo did not reapply');
  return s;
});

await test('shortcuts-and-theme', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  await page.keyboard.press('?');
  check((await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).count()) === 1, 'shortcut dialog did not open');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check((await page.getByRole('dialog').count()) === 0, 'Escape did not close the dialog');
  await page.keyboard.press('o');
  await page.waitForTimeout(300);
  check((await page.locator('.art-row').getAttribute('data-view')) === 'original', 'O did not cycle the view');
  await page.keyboard.press('o');
  await page.keyboard.press('o');
  await page.keyboard.press('o');
  check((await page.locator('.art-row').getAttribute('data-view')) === 'ascii', 'O did not return to ASCII');
  await page.getByRole('button', { name: /Switch to the light theme/ }).click();
  await page.waitForTimeout(300);
  check((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'theme did not change');
  await page.screenshot({ path: path.join(out, 'theme-light.png') });
  return s;
});

/* ── files: every format, and the ways a file can be wrong ──────────────── */

async function chooseFixture(page, buttonName, file) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: buttonName }).first().click()]);
  await chooser.setFiles(path.join(fixtures, file));
}

async function settle(page, timeout = 25000) {
  // either a picture is ready or an error is shown
  await page.waitForFunction(
    (sel) => {
      const c = document.querySelector(sel);
      return (c && c.dataset.ready && c.width > 10) || document.querySelector('.notice[data-tone="error"]');
    },
    ART,
    { timeout },
  );
  await page.waitForTimeout(500);
}

for (const file of ['portrait.jpg', 'portrait.png', 'portrait.webp', 'portrait.bmp', 'cutout.png', 'clip.mp4', 'clip.mov', 'clip.webm', 'silent.mp4']) {
  await test(`open-${file}`, async () => {
    const s = await open();
    const { page } = s;
    await chooseFixture(page, /Choose a file/, file);
    await settle(page);
    const errors = await page.locator('.notice[data-tone="error"]').allInnerTexts();
    check(errors.length === 0, `unexpected error: ${errors.join(' / ')}`);
    const a = await art(page);
    check(a && a.lit > 300, `preview looks empty: ${JSON.stringify(a)}`);
    const card = await page.locator('.file-card').innerText();
    check(card.includes(file), `file card does not name the file: ${card.slice(0, 80)}`);
    if (file.startsWith('clip') || file === 'silent.mp4') {
      const sound = await page.getByRole('button', { name: /Sound is/ }).count();
      check(sound === (file === 'silent.mp4' ? 0 : 1), `sound button count ${sound} for ${file}`);
      const total = seconds((await page.locator('.tl-times .time-total').innerText()).replace('/', '').trim());
      check(total > 1.8 && total < 2.2, `duration ${total} for ${file}`);
    }
    await page.screenshot({ path: path.join(out, `open-${file}.png`) });
  });
}

for (const [file, hint] of [
  ['corrupt.png', /read|open|decode|damaged|valid/i],
  ['corrupt.mp4', /read|open|decode|play|damaged|valid/i],
  ['notes.pdf', /supported|type|format|JPG|MP4/i],
  ['empty.jpg', /empty|no data|0 bytes|valid/i],
  ['mpeg4.mp4', /codec|play|decode|support|H\.264|browser/i],
]) {
  await test(`reject-${file}`, async () => {
    const s = await open();
    const { page } = s;
    await chooseFixture(page, /Choose a file/, file);
    await page.waitForSelector('.notice[data-tone="error"]', { timeout: 25000 });
    const message = (await page.locator('.notice[data-tone="error"]').first().innerText()).replace(/\s+/g, ' ');
    check(message.length > 25, `error message too short: "${message}"`);
    check(hint.test(message), `error does not explain the problem: "${message}"`);
    check(!/undefined|\[object|TypeError|null/.test(message), `raw error text leaked: "${message}"`);
    // still usable afterwards
    await loadSample(page, 'Bloom');
    check((await page.locator('.notice[data-tone="error"]').count()) === 0, 'the error did not clear after a good file');
    console.log(`      ${file}: "${message}"`);
  });
}

await test('open-huge.jpg', async () => {
  const s = await open();
  const { page } = s;
  await chooseFixture(page, /Choose a file/, 'huge.jpg');
  await settle(page);
  const a = await art(page);
  check(a && a.lit > 300, 'a large photo did not render');
  const text = await page.locator('.file-card').innerText();
  console.log(`      huge.jpg card: ${text.replace(/\s+/g, ' ').slice(0, 140)}`);
});

await test('drag-and-drop', async () => {
  const s = await open();
  const { page } = s;
  const b64 = (await readFile(path.join(fixtures, 'portrait.png'))).toString('base64');
  await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'dropped.png', { type: 'image/png' }));
    for (const type of ['dragenter', 'dragover']) document.querySelector('.studio').dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 150));
    window.__sawOverlay = Boolean(document.querySelector('.drop-overlay'));
    document.querySelector('.studio').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  check(await page.evaluate(() => window.__sawOverlay), 'drop overlay did not appear while dragging');
  await settle(page);
  check((await page.locator('.file-card').innerText()).includes('dropped.png'), 'dropped file not loaded');
});

await test('remove-and-clear', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Remove/ }).click();
  await page.waitForSelector('.empty', { timeout: 5000 });
  await loadSample(page, 'Bloom');
  const clear = page.getByRole('button', { name: /Clear project/ });
  await clear.click();
  check((await page.locator('.empty').count()) === 0, 'the first press of Clear project already cleared everything');
  await page.getByRole('button', { name: /Press again|Yes, clear|Confirm/i }).first().click();
  await page.waitForSelector('.empty', { timeout: 5000 });
});

/* ── exports ────────────────────────────────────────────────────────────── */

await mkdir(path.join(out, 'exports'), { recursive: true });

async function openExportDialog(page) {
  await page.locator('.nav').getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('dialog').waitFor();
}
async function pickFormat(page, label) {
  await page.getByRole('radio', { name: new RegExp(`^${label}`) }).click();
}
async function pickSelect(page, label, value) {
  await page.getByLabel(label, { exact: true }).selectOption(String(value));
}
async function runExport(page, label, timeout = 180000) {
  await page.getByRole('button', { name: new RegExp(`^Export ${label}`) }).click();
  await page.locator('.done-name').waitFor({ timeout });
  const notes = (await page.locator('.done-info .notice').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
  const info = (await page.locator('.done-info .meta').innerText()).replace(/\s+/g, ' ');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Save (file|again)/ }).click()]);
  const file = path.join(out, 'exports', download.suggestedFilename());
  await download.saveAs(file);
  return { file, name: download.suggestedFilename(), notes, info, bytes: (await stat(file)).size };
}
function pyStats(file) {
  const code = `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
px = im.resize((min(w, 240), min(h, 240))).getdata()
lit = sum(1 for p in px if sum(p) > 60)
colors = len(set(px))
print(json.dumps({'w': w, 'h': h, 'lit': lit / len(px), 'colors': colors}))`;
  return JSON.parse(execFileSync('python3', ['-I', '-c', code, file]).toString());
}

await test('export-png-and-jpg', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await openExportDialog(page);
  await pickFormat(page, 'PNG');
  await pickSelect(page, 'Resolution', 1080);
  const png = await runExport(page, 'PNG');
  const bytes = await readFile(png.file);
  check(bytes.subarray(1, 4).toString() === 'PNG', 'not a PNG file');
  const p = pyStats(png.file);
  check(Math.max(p.w, p.h) === 1080, `PNG long side ${Math.max(p.w, p.h)}`);
  check(p.lit > 0.05 && p.colors > 100, `PNG looks blank: ${JSON.stringify(p)}`);
  await page.getByRole('button', { name: /Export something else/ }).click();
  await pickFormat(page, 'JPG');
  await pickSelect(page, 'Resolution', 1080);
  const jpg = await runExport(page, 'JPG');
  const jb = await readFile(jpg.file);
  check(jb[0] === 0xff && jb[1] === 0xd8, 'not a JPEG file');
  const j = pyStats(jpg.file);
  check(Math.max(j.w, j.h) === 1080 && j.lit > 0.05, `JPG wrong: ${JSON.stringify(j)}`);
  console.log(`      png ${png.bytes} B ${p.w}x${p.h}; jpg ${jpg.bytes} B ${j.w}x${j.h}; info: ${png.info}`);
});

await test('export-txt-and-html', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await openExportDialog(page);
  await pickFormat(page, 'TXT');
  const txt = await runExport(page, 'TXT');
  const text = await readFile(txt.file, 'utf8');
  const lines = text.replace(/\n+$/, '').split('\n');
  const cols = Math.max(...lines.map((l) => l.length));
  check(lines.length > 40 && cols > 60, `TXT too small: ${lines.length} x ${cols}`);
  check(!/[<>]\s*$/m.test('') && !/<html|<pre/i.test(text), 'TXT contains markup');
  const distinct = new Set(text.replace(/\s/g, '')).size;
  check(distinct > 8, `TXT has only ${distinct} distinct characters`);
  await page.getByRole('button', { name: /Export something else/ }).click();
  await pickFormat(page, 'HTML');
  const html = await runExport(page, 'HTML');
  const markup = await readFile(html.file, 'utf8');
  check(/^<!doctype html>/i.test(markup.trim()), 'HTML export has no doctype');
  check(!/<script|javascript:|\son[a-z]+\s*=|https?:\/\//i.test(markup), 'HTML export contains script, handlers or external URLs');
  const page2 = await s.context.newPage();
  await page2.setContent(markup);
  const rendered = await page2.evaluate(() => document.querySelector('pre')?.textContent ?? '');
  const renderedLines = rendered.replace(/\n+$/, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  const txtLines = lines.map((l) => l.replace(/\s+$/, ''));
  check(renderedLines.length === txtLines.length, `HTML has ${renderedLines.length} lines, TXT ${txtLines.length}`);
  const same = renderedLines.filter((l, i) => l === txtLines[i]).length;
  check(same / txtLines.length > 0.99, `HTML text differs from TXT on ${txtLines.length - same} lines (escaping?)`);
  await page2.screenshot({ path: path.join(out, 'html-export.png') });
  const colored = await page2.evaluate(() => new Set([...document.querySelectorAll('pre span, pre *')].map((e) => getComputedStyle(e).color)).size);
  check(colored > 20, `HTML export has only ${colored} distinct colors`);
  console.log(`      txt ${txt.bytes} B (${lines.length}x${cols}); html ${html.bytes} B, ${colored} colors`);
});

await test('export-gif', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await openExportDialog(page);
  await pickFormat(page, 'GIF');
  await pickSelect(page, 'Resolution', 320);
  await pickSelect(page, 'Frame rate', 8);
  const gif = await runExport(page, 'GIF');
  const code = `
import sys, json
from PIL import Image, ImageChops
im = Image.open(sys.argv[1])
n = im.n_frames
im.seek(0); a = im.convert('RGB')
im.seek(n // 2); b = im.convert('RGB')
diff = ImageChops.difference(a, b).getbbox() is not None
print(json.dumps({'n': n, 'size': im.size, 'loop': im.info.get('loop'), 'dur': im.info.get('duration'), 'moves': diff}))`;
  const g = JSON.parse(execFileSync('python3', ['-I', '-c', code, gif.file]).toString());
  check(g.n >= 20 && g.n <= 28, `GIF has ${g.n} frames, expected about 24`);
  check(g.moves, 'the GIF frames are identical');
  check(Math.max(...g.size) === 320, `GIF size ${g.size}`);
  check(g.dur >= 100 && g.dur <= 150, `GIF frame delay ${g.dur} ms, expected 125`);
  console.log(`      gif ${gif.bytes} B ${JSON.stringify(g)}`);
});

for (const format of ['WebM', 'MP4']) {
  await test(`export-${format.toLowerCase()}`, async () => {
    const s = await open();
    const { page } = s;
    await loadSample(page, 'Turntable reel');
    await openExportDialog(page);
    await pickFormat(page, format);
    await pickSelect(page, 'Resolution', 640);
    await pickSelect(page, 'Frame rate', 12);
    const res = await runExport(page, format);
    const info = probe(res.file);
    const v = info.streams.find((x) => x.codec_type === 'video');
    const a = info.streams.find((x) => x.codec_type === 'audio');
    check(v, 'no video stream');
    check(Math.max(v.width, v.height) === 640, `video size ${v.width}x${v.height}`);
    const dur = Number(info.format.duration);
    check(dur > 2.7 && dur < 3.4, `duration ${dur}`);
    if (format === 'MP4') check(/mp4|mov/.test(info.format.format_name) && v.codec_name === 'h264', `MP4 container ${info.format.format_name}, codec ${v.codec_name}`);
    else check(/webm|matroska/.test(info.format.format_name) && /vp8|vp9|av1/.test(v.codec_name), `WebM container ${info.format.format_name}, codec ${v.codec_name}`);
    const told = res.notes.some((n) => /sound|audio/i.test(n));
    check(a || told, 'the sound was dropped without telling the user');
    // decode every frame to prove the file is playable
    execFileSync('ffmpeg', ['-v', 'error', '-i', res.file, '-f', 'null', '-']);
    console.log(`      ${format}: ${res.bytes} B ${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate} dur ${dur}; audio ${a ? `${a.codec_name} ${a.sample_rate} Hz` : 'none'}; notes: ${res.notes.join(' / ') || '-'}`);
  });
}

await test('export-reels', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await page.getByRole('tab', { name: 'Reels' }).click();
  await page.getByRole('switch', { name: 'Reels mode' }).click();
  await page.getByLabel('Title', { exact: true }).fill('ASCII <b>test</b> & "quotes"');
  await page.getByLabel('Username', { exact: true }).fill('studio');
  for (const name of ['Watermark', 'Progress bar']) {
    check((await page.getByRole('switch', { name }).getAttribute('aria-checked')) === 'true', `${name} should be on in Reels mode`);
  }
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(out, 'reels-studio.png') });
  await openExportDialog(page);
  await pickFormat(page, 'WebM');
  const res = await runExport(page, 'WebM', 240000);
  const info = probe(res.file);
  const v = info.streams.find((x) => x.codec_type === 'video');
  check(v.width === 1080 && v.height === 1920, `Reels size ${v.width}x${v.height}`);
  const fps = eval(v.r_frame_rate);
  check(Math.abs(fps - 30) < 1, `Reels frame rate ${fps}`);
  execFileSync('ffmpeg', ['-v', 'error', '-ss', '1.5', '-i', res.file, '-frames:v', '1', '-y', path.join(out, 'reels-frame.png')]);
  const overlay = JSON.parse(
    execFileSync('python3', ['-I', '-W', 'ignore', '-c', `
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
w, h = im.size
bar = [sum(im.getpixel((x, h - 3))) // 3 for x in range(0, w, 12)]
lit = [i for i, v in enumerate(bar) if v > 80]
mark = im.crop((w - 460, h - 130, w, h))
mark_lit = sum(1 for p in mark.getdata() if sum(p) > 300)
print(json.dumps({'barLit': len(lit) / len(bar), 'barEnd': (max(lit) / len(bar)) if lit else 0, 'markLit': mark_lit}))`, path.join(out, 'reels-frame.png')]).toString(),
  );
  check(overlay.barLit > 0.3 && overlay.barEnd > 0.35 && overlay.barEnd < 0.7, `progress bar not drawn at the halfway point: ${JSON.stringify(overlay)}`);
  check(overlay.markLit > 150, `watermark not found in the corner: ${JSON.stringify(overlay)}`);
  console.log(`      reels: ${res.bytes} B ${v.codec_name} ${v.width}x${v.height} ${v.r_frame_rate} dur ${info.format.duration}`);
});

await test('export-cancel', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await openExportDialog(page);
  await pickFormat(page, 'WebM');
  await pickSelect(page, 'Resolution', 1920);
  await pickSelect(page, 'Frame rate', 30);
  let downloaded = false;
  page.on('download', () => (downloaded = true));
  await page.getByRole('button', { name: /^Export WebM/ }).click();
  await page.getByRole('button', { name: 'Cancel export' }).waitFor();
  await page.waitForFunction(() => /[1-9]\d?%/.test(document.querySelector('.percent')?.textContent ?? ''), null, { timeout: 60000 });
  await page.getByRole('button', { name: 'Cancel export' }).click();
  await page.getByText(/Export cancelled/).waitFor({ timeout: 20000 });
  await page.waitForTimeout(800);
  check(!downloaded, 'a file was produced after cancelling');
  check((await page.getByRole('button', { name: /^Export WebM/ }).count()) === 1, 'the form did not come back after cancelling');
});

await test('export-close-while-running', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await openExportDialog(page);
  await pickFormat(page, 'WebM');
  await pickSelect(page, 'Resolution', 640);
  await pickSelect(page, 'Frame rate', 12);
  await page.getByRole('button', { name: /^Export WebM/ }).click();
  await page.getByRole('button', { name: 'Cancel export' }).waitFor();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check((await page.getByRole('dialog').count()) === 0, 'Escape did not close the dialog');
  const running = page.locator('.nav .export-btn[data-state="running"]');
  await running.waitFor({ timeout: 4000 });
  check(/Exporting \d+%/.test(await running.innerText()), `the button does not show progress: "${await running.innerText()}"`);
  await page.locator('.nav .export-btn[data-state="ready"]').waitFor({ timeout: 120000 });
  check(/ready/i.test(await page.locator('.toasts').innerText()), 'no toast announced the finished export');
  await page.locator('.nav .export-btn').click();
  await page.locator('.done-name').waitFor({ timeout: 5000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Save (file|again)/ }).click()]);
  await download.saveAs(path.join(out, 'exports', 'background-' + download.suggestedFilename()));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const label = (await page.locator('.nav .export-btn').innerText()).trim();
  check(label === 'Export' && !(await page.locator('.nav .export-btn[data-state]').count()), `the button still shows a state after saving: "${label}"`);
});

await test('project-save-and-load', async () => {
  const s = await open();
  const { page } = s;
  await page.context().grantPermissions([], { origin: url }).catch(() => undefined);
  await loadSample(page, 'Studio bust');
  const num = page.getByLabel('Brightness value');
  await num.fill('33');
  await num.press('Enter');
  await page.waitForTimeout(300);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save settings to a file/ }).click()]);
  const file = path.join(out, 'exports', download.suggestedFilename());
  await download.saveAs(file);
  const json = await readFile(file, 'utf8');
  const parsed = JSON.parse(json);
  check(JSON.stringify(parsed).includes('"brightness":33') || JSON.stringify(parsed).includes('"brightness": 33'), 'saved settings lack the brightness');
  check(json.length < 20000 && !/data:|blob:|base64/i.test(json), 'project file holds media or is too large');
  await num.fill('-20');
  await num.press('Enter');
  await page.waitForTimeout(200);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /Load settings from a file/ }).click()]);
  await chooser.setFiles(file);
  await page.waitForFunction(() => /Loaded settings/.test(document.querySelector('.toasts')?.textContent ?? ''), null, { timeout: 5000 });
  check((await num.inputValue()) === '33', `brightness after loading is ${await num.inputValue()}`);
  // a bad file is refused and nothing changes
  const bad = path.join(out, 'exports', 'bad.json');
  await (await import('node:fs/promises')).writeFile(bad, '{"nope": 1');
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /Load settings from a file/ }).click()]);
  await chooser2.setFiles(bad);
  await page.waitForFunction(() => /valid|read|project|settings/i.test(document.querySelector('.toasts')?.textContent ?? ''), null, { timeout: 5000 });
  check((await num.inputValue()) === '33', 'a bad project file changed the settings');
});

await test('copy-and-save-frame', async () => {
  const s = await open();
  const { page, context } = s;
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /Copy ASCII text/ }).click();
  await page.waitForTimeout(500);
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const lines = text.replace(/\n+$/, '').split('\n');
  check(lines.length > 40 && lines[0].length > 60, `clipboard text is ${lines.length} lines`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Save this frame as PNG/ }).click()]);
  const file = path.join(out, 'exports', download.suggestedFilename());
  await download.saveAs(file);
  const st = pyStats(file);
  check(st.lit > 0.03 && st.colors > 50, `saved frame looks blank: ${JSON.stringify(st)}`);
});

await test('route-round-trip', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  for (const name of ['Home', 'Explore presets', 'Documentation', 'Studio']) {
    await page.locator('.nav-links').getByRole('link', { name, exact: true }).click();
    await page.waitForTimeout(500);
  }
  await waitArt(page);
  const a = await art(page);
  check(a && a.lit > 500, 'the picture did not come back after visiting other pages');
  check((await page.locator('.file-card').innerText()).includes('studio-bust'), 'the loaded file was lost');
});

await test('light-theme-pages', async () => {
  const s = await open({ width: 1440, height: 900 }, 'home');
  const { page } = s;
  await page.getByRole('button', { name: /Switch to the light theme/ }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, 'light-home.png') });
  await page.locator('.nav-links').getByRole('link', { name: 'Studio', exact: true }).click();
  await loadSample(page, 'Bloom');
  await page.screenshot({ path: path.join(out, 'light-studio.png') });
  await openExportDialog(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, 'light-export.png') });
});

/* ── small screens ──────────────────────────────────────────────────────── */

async function overflowing(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      let p = el.parentElement;
      let clipped = false;
      while (p && p !== document.body) {
        const cs = getComputedStyle(p);
        if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && p.scrollWidth >= p.clientWidth) {
          const pr = p.getBoundingClientRect();
          if (pr.right <= vw + 1 && pr.left >= -1) {
            clipped = true;
            break;
          }
        }
        p = p.parentElement;
      }
      if (!clipped) bad.push(`${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(' ')[0]} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return bad.slice(0, 6);
  });
}

for (const [label, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['tablet', { width: 1024, height: 768 }],
]) {
  await test(`layout-${label}`, async () => {
    const s = await open(viewport, 'home', label === 'phone' ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {});
    const { page } = s;
    for (const route of ['home', 'presets', 'docs']) {
      await page.evaluate((r) => (location.hash = r), route);
      await page.waitForTimeout(900);
      const bad = await overflowing(page);
      check(bad.length === 0, `${route}: content spills past the screen edge: ${bad.join('; ')}`);
      await page.screenshot({ path: path.join(out, `${label}-${route}.png`) });
    }
    await page.evaluate(() => (location.hash = 'studio'));
    await page.waitForSelector('.studio');
    await page.waitForTimeout(500);
    check((await overflowing(page)).length === 0, `studio (empty): ${(await overflowing(page)).join('; ')}`);
    await page.screenshot({ path: path.join(out, `${label}-studio-empty.png`) });
    await loadSample(page, 'Studio bust');
    await page.waitForTimeout(600);
    const bad = await overflowing(page);
    check(bad.length === 0, `studio: ${bad.join('; ')}`);
    await page.screenshot({ path: path.join(out, `${label}-studio.png`) });
    if (label === 'tablet') {
      check((await page.locator('.drawer').count()) === 0, 'the Adjust drawer should start closed on a tablet');
      await page.getByRole('button', { name: 'Show the Adjust panel' }).click();
      await page.locator('.drawer').waitFor();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, 'tablet-drawer.png') });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      check((await page.locator('.drawer').count()) === 0, 'Escape did not close the drawer');
      await page.getByRole('button', { name: 'Show the Adjust panel' }).click();
      await page.locator('.drawer-scrim').click({ position: { x: 20, y: 300 } });
      await page.waitForTimeout(300);
      check((await page.locator('.drawer').count()) === 0, 'the scrim did not close the drawer');
    }
  });
}

/* The timeline row is the tightest strip in the studio: at 1200px wide the stage is only about
   520px once both panels are open. No control or readout may ever land on top of another. */
await test('timeline-never-overlaps', async () => {
  const sizes = [
    [1200, 800], [1280, 800], [1366, 768], [1440, 900], // side by side: the panels take about 670px
    [900, 800], [1024, 768], [1199, 800], // tablet: the Adjust panel is a drawer
    [800, 900], [390, 844], // stacked
  ];
  for (const sample of ['Studio bust', 'Turntable reel']) {
    // One page per sample (the video is generated in the browser, which takes a while);
    // the window is resized between measurements, so every layout is measured on live content.
    const { page } = await open({ width: sizes[0][0], height: sizes[0][1] }, 'studio');
    await loadSample(page, sample);
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(350);
      const bad = await page.evaluate(() => {
        const row = document.querySelector('.tl-row');
        const rowBox = row.getBoundingClientRect();
        const boxes = [];
        for (const el of row.querySelectorAll('.tl-group > *, .time, .time-total, .tl-frame')) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) boxes.push({ name: String(el.getAttribute('aria-label') || el.className || el.tagName).slice(0, 28), r });
        }
        const problems = [];
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i].r;
            const b = boxes[j].r;
            const dx = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const dy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (dx > 0.5 && dy > 0.5) problems.push(`${boxes[i].name} overlaps ${boxes[j].name}`);
          }
        }
        for (const { name, r } of boxes) {
          if (r.right > rowBox.right + 1 || r.left < rowBox.left - 1) problems.push(`${name} sticks out of the row`);
        }
        const times = row.querySelector('.tl-times');
        if (times.scrollWidth > times.clientWidth + 1) problems.push('the time readout is wider than its box');
        return problems.slice(0, 4);
      });
      check(bad.length === 0, `${sample} at ${w}px: ${bad.join('; ')}`);
    }
  }
});

/* ── every effect, color mode and preset ────────────────────────────────── */

const tilesDir = path.join(out, 'tiles');
await mkdir(tilesDir, { recursive: true });
const safeName = (n) => n.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function grabTile(page, name) {
  const data = await page.locator(ART).evaluate((c) => c.toDataURL('image/png'));
  await writeFile(path.join(tilesDir, `${safeName(name)}.png`), Buffer.from(data.split(',')[1], 'base64'));
}

function makeSheet(names, outFile, cols = 6, tile = 210) {
  const code = `
import sys
from PIL import Image, ImageDraw, ImageFont
d, outp, cols, tile = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
names = sys.argv[5:]
rows = (len(names) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tile, rows * (tile + 22)), (12, 12, 16))
dr = ImageDraw.Draw(sheet)
try:
    font = ImageFont.load_default(size=13)
except TypeError:
    font = ImageFont.load_default()
for i, n in enumerate(names):
    try:
        im = Image.open(f'{d}/{n}.png').convert('RGB')
    except Exception:
        continue
    im.thumbnail((tile - 6, tile - 6))
    x, y = (i % cols) * tile, (i // cols) * (tile + 22)
    sheet.paste(im, (x + 3 + (tile - 6 - im.width) // 2, y + 3))
    dr.text((x + 6, y + tile + 3), n.replace('-', ' ')[:30], fill=(220, 222, 230), font=font)
sheet.save(outp)`;
  execFileSync('python3', ['-I', '-W', 'ignore', '-c', code, tilesDir, outFile, String(cols), String(tile), ...names]);
}

await test('effects-sweep', async () => {
  const s = await open({ width: 1440, height: 1100 });
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Pause/ }).first().click();
  await page.waitForTimeout(300);
  await openPanel(page, 'Effects');
  for (const title of ['Digital effects', 'Motion effects', 'Artistic effects']) {
    const head = page.getByRole('button', { name: title, exact: true });
    if ((await head.getAttribute('aria-expanded')) === 'false') await head.click();
  }
  await page.waitForTimeout(500);
  const count = await page.locator('.effect').count();
  check(count === 27, `expected 27 effects, found ${count}`);
  const base = await art(page);
  const names = [];
  const weak = [];
  for (let i = 0; i < count; i++) {
    const row = page.locator('.effect').nth(i);
    await row.scrollIntoViewIfNeeded();
    const name = (await row.innerText()).split('\n')[0].trim();
    const toggle = row.getByRole('switch').first();
    await toggle.click();
    await page.waitForTimeout(650);
    let a = await art(page);
    let moved = a.hash !== base.hash;
    for (let k = 0; !moved && k < 10; k++) {
      await page.getByRole('button', { name: /Next frame/ }).click();
      await page.waitForTimeout(140);
      a = await art(page);
      moved = a.hash !== base.hash;
    }
    if (!moved) weak.push(name);
    // the effect's own controls are present
    const body = page.locator('.effect').nth(i).locator('.effect-body');
    const hasControls = (await body.getByLabel('Intensity value').count()) === 1 && (await body.getByLabel('Speed value').count()) === 1;
    check(hasControls, `${name}: intensity and speed controls missing`);
    check((await body.getByRole('button', { name: /Reset/ }).count()) === 1, `${name}: reset button missing`);
    names.push(`${String(i + 1).padStart(2, '0')}-${safeName(name)}`);
    await grabTile(page, names.at(-1));
    await page.locator('.effect').nth(i).getByRole('switch').first().click();
    await page.waitForTimeout(450);
    // back to the first frame of the sweep after any stepping
    await page.getByRole('button', { name: /Stop and return/ }).click();
    await page.waitForTimeout(250);
  }
  makeSheet(names, path.join(out, 'effects-sheet.png'), 6, 210);
  check(weak.length === 0, `no visible change from: ${weak.join(', ')}`);
  console.log(`      ${count} effects switched on and off; contact sheet written`);
});

await test('color-modes-sweep', async () => {
  const s = await open({ width: 1440, height: 1000 });
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Pause/ }).first().click();
  await openPanel(page, 'Color');
  const modes = page.getByRole('radiogroup', { name: 'Color mode' }).getByRole('radio');
  const count = await modes.count();
  check(count >= 10, `only ${count} color modes`);
  const seen = new Map();
  const names = [];
  for (let i = 0; i < count; i++) {
    const m = modes.nth(i);
    const name = (await m.innerText()).split('\n')[0].trim();
    await m.click();
    await page.waitForTimeout(550);
    const a = await art(page);
    check(a.lit > 200, `${name}: picture is empty`);
    if (seen.has(a.hash)) throw new Error(`${name} looks identical to ${seen.get(a.hash)}`);
    seen.set(a.hash, name);
    names.push(`${String(i + 1).padStart(2, '0')}-${safeName(name)}`);
    await grabTile(page, names.at(-1));
  }
  makeSheet(names, path.join(out, 'color-sheet.png'), 6, 210);
  console.log(`      ${count} color modes, all different`);
});

await test('presets-sweep', async () => {
  const s = await open({ width: 1440, height: 1000 });
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Pause/ }).first().click();
  await openPanel(page, 'Presets');
  await page.waitForTimeout(2500);
  const cards = page.locator('.preset-card');
  const count = await cards.count();
  check(count === 12, `expected 12 presets, found ${count}`);
  const names = [];
  let last = (await art(page)).hash;
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    const name = (await card.locator('.preset-name').innerText()).trim();
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await page.waitForTimeout(1100);
    await page.getByRole('button', { name: /Stop and return/ }).click();
    await page.waitForTimeout(350);
    const a = await art(page);
    check(a.lit > 100, `${name}: empty picture`);
    check(a.hash !== last, `${name}: the picture did not change`);
    last = a.hash;
    check((await card.getAttribute('aria-pressed')) === 'true', `${name}: not marked as in use`);
    names.push(`${String(i + 1).padStart(2, '0')}-${safeName(name)}`);
    await grabTile(page, names.at(-1));
  }
  makeSheet(names, path.join(out, 'presets-sheet.png'), 4, 260);
  // thumbnails in the gallery are real drawings, not blank placeholders
  const blank = await page.evaluate(() =>
    [...document.querySelectorAll('.preset-card canvas')].filter((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      for (let i = 0; i < d.length; i += 16) if (d[i] + d[i + 1] + d[i + 2] > 60) lit++;
      return lit < 40;
    }).length,
  );
  check(blank === 0, `${blank} gallery thumbnails are blank`);
});

await test('custom-preset', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  const bright = page.getByLabel('Brightness value');
  await bright.fill('35');
  await bright.press('Enter');
  await openPanel(page, 'Presets');
  await page.getByLabel('Preset name', { exact: true }).fill('My test look');
  await page.getByRole('button', { name: 'Save as preset' }).click();
  await page.locator('.preset-card', { hasText: 'My test look' }).waitFor({ timeout: 5000 });
  await page.reload();
  await page.waitForSelector('.app');
  await loadSample(page, 'Studio bust');
  await openPanel(page, 'Presets');
  const card = page.locator('.preset-card', { hasText: 'My test look' });
  check((await card.count()) === 1, 'the saved preset did not survive a reload');
  await page.getByLabel('Brightness value').fill('0');
  await page.getByLabel('Brightness value').press('Enter');
  await card.click();
  await page.waitForTimeout(400);
  check((await page.getByLabel('Brightness value').inputValue()) === '35', 'applying the saved preset did not restore its settings');
  await page.getByRole('button', { name: 'Delete My test look' }).click();
  await page.getByRole('button', { name: 'Press again to delete My test look' }).click();
  await page.waitForTimeout(300);
  check((await page.locator('.preset-card', { hasText: 'My test look' }).count()) === 0, 'delete did not remove the preset');
});

await test('randomize-and-reset', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await openPanel(page, 'Effects');
  await page.getByRole('button', { name: /Randomize/ }).click();
  await page.waitForTimeout(500);
  check(/\d+ on/.test(await page.locator('.panel-count').innerText()), 'randomize switched nothing on');
  check(/Random effects/.test(await page.locator('.toasts').innerText()), 'no toast named the random effects');
  await page.getByRole('button', { name: /Turn all off/ }).first().click();
  await page.waitForTimeout(300);
  check((await page.locator('.panel-count').innerText()).includes('None on'), 'effects were not cleared');
});

/* ── keyboard, fullscreen, compare ──────────────────────────────────────── */

await test('keyboard-shortcuts', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await page.getByRole('button', { name: /^Pause/ }).click();
  const readout = () => page.locator('.zoom-readout').innerText();
  await page.keyboard.press('+');
  await page.waitForTimeout(150);
  check((await readout()) === '125%', `+ gave ${await readout()}`);
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await page.waitForTimeout(150);
  check((await readout()) === '80%', `- - gave ${await readout()}`);
  await page.keyboard.press('0');
  await page.waitForTimeout(150);
  check((await readout()) === '100%', `0 gave ${await readout()}`);
  await page.keyboard.press('c');
  await page.waitForTimeout(150);
  check((await page.locator('.art-ascii').getAttribute('data-bg')) === 'checker', 'C did not switch the background');
  await page.keyboard.press('c');
  const t0 = seconds(await timeText(page));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  const t1 = seconds(await timeText(page));
  check(t1 > t0, 'ArrowRight did not step forward');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(250);
  check(seconds(await timeText(page)) < t1, 'ArrowLeft did not step back');
  const loop = page.getByRole('button', { name: /^Loop/ });
  const before = await loop.getAttribute('aria-pressed');
  await page.keyboard.press('l');
  await page.waitForTimeout(150);
  check((await loop.getAttribute('aria-pressed')) !== before, 'L did not toggle looping');
  const sound = page.getByRole('button', { name: /Sound is/ });
  const was = await sound.getAttribute('aria-label');
  await page.keyboard.press('m');
  await page.waitForTimeout(150);
  check((await sound.getAttribute('aria-label')) !== was, 'M did not toggle the sound');
  await page.keyboard.press('h');
  await page.waitForTimeout(300);
  check((await page.locator('.leftpanel').count()) === 0 && (await page.locator('.inspector').count()) === 0, 'H did not hide the panels');
  await page.keyboard.press('h');
  await page.waitForTimeout(300);
  check((await page.locator('.inspector').count()) === 1, 'H did not bring the panels back');
  await page.keyboard.press('Control+e');
  await page.getByRole('dialog').waitFor({ timeout: 3000 });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const bright = page.getByLabel('Brightness value');
  await bright.fill('50');
  await bright.press('Enter');
  await page.locator('.stage').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(250);
  check((await bright.inputValue()) === '0', `Ctrl+Z left brightness at ${await bright.inputValue()}`);
  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(250);
  check((await bright.inputValue()) === '50', `Ctrl+Shift+Z left brightness at ${await bright.inputValue()}`);
});

await test('fullscreen', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Fullscreen/ }).click();
  await page.waitForTimeout(600);
  const real = await page.evaluate(() => Boolean(document.fullscreenElement));
  const pseudo = (await page.locator('.stage-body[data-pseudo-fs]').count()) === 1;
  check(real || pseudo, 'fullscreen did not start');
  check((await page.locator('.fs-bar').count()) === 1, 'no fullscreen controls');
  const a = await art(page);
  check(a && a.lit > 300, 'preview is empty in fullscreen');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  check(!(await page.evaluate(() => Boolean(document.fullscreenElement))) && (await page.locator('.stage-body[data-pseudo-fs]').count()) === 0, 'fullscreen did not end');
});

await test('fullscreen-fallback', async () => {
  const s = await open();
  const { page } = s;
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new Error('blocked'));
  });
  await page.reload();
  await page.waitForSelector('.app');
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Fullscreen/ }).click();
  await page.waitForTimeout(500);
  check((await page.locator('.stage-body[data-pseudo-fs]').count()) === 1, 'the in-page fullscreen fallback did not start');
  const box = await page.locator('.stage-body[data-pseudo-fs]').boundingBox();
  check(box.width >= 1430 && box.height >= 890, `fallback covers only ${box.width}x${box.height}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  check((await page.locator('.stage-body[data-pseudo-fs]').count()) === 0, 'Escape did not leave the fallback');
});

await test('compare-slider', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: 'Compare', exact: true }).click();
  const handle = page.getByRole('slider', { name: 'Comparison position' });
  await handle.focus();
  const start = Number(await handle.getAttribute('aria-valuenow'));
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  const moved = Number(await handle.getAttribute('aria-valuenow'));
  check(moved < start, `keyboard did not move the divider (${start} -> ${moved})`);
  const box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const dragged = Number(await handle.getAttribute('aria-valuenow'));
  check(dragged > moved, `dragging did not move the divider (${moved} -> ${dragged})`);
  await page.screenshot({ path: path.join(out, 'compare.png') });
});

await test('pan-when-zoomed', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  for (let i = 0; i < 4; i++) await page.keyboard.press('+');
  await page.waitForTimeout(600);
  const view = page.locator('.viewport');
  const before = await view.evaluate((v) => ({ x: v.scrollLeft, y: v.scrollTop, sw: v.scrollWidth, cw: v.clientWidth, sh: v.scrollHeight, ch: v.clientHeight }));
  check(before.sh > before.ch + 50, 'zoomed art does not overflow the viewport');
  const box = await view.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2 - 120, { steps: 5 });
  await page.mouse.up();
  const after = await view.evaluate((v) => ({ x: v.scrollLeft, y: v.scrollTop }));
  check(after.y > before.y || after.x > before.x, `dragging did not pan (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);
});


await test('history-recent-and-delete', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await openPanel(page, 'Presets');
  await page.waitForTimeout(1500);
  for (const name of ['Matrix Terminal', 'Neon Dream']) {
    await page.locator('.preset-card', { hasText: name }).first().click();
    await page.waitForTimeout(500);
  }
  const recent = await page.locator('.group', { hasText: 'Recent' }).first().innerText();
  check(/Matrix Terminal/.test(recent) && /Neon Dream/.test(recent), `recent presets missing: ${recent.replace(/\s+/g, ' ')}`);
  await openExportDialog(page);
  await pickFormat(page, 'PNG');
  await pickSelect(page, 'Resolution', 1080);
  await runExport(page, 'PNG');
  await page.keyboard.press('Escape');
  await openPanel(page, 'Media');
  await page.getByRole('button', { name: 'History', exact: true }).click();
  await page.waitForTimeout(300);
  const history = (await page.locator('.history').innerText()).replace(/\s+/g, ' ');
  check(/Loaded studio-bust/.test(history) && /PNG/i.test(history), `history lacks the load or the export: ${history}`);
  const before = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ams:')).length);
  check(before >= 3, `expected saved settings, found ${before} keys`);
  await page.waitForTimeout(600);
  const privacy = page.getByRole('button', { name: 'Privacy', exact: true });
  if ((await privacy.getAttribute('aria-expanded')) === 'false') await privacy.click();
  await page.getByRole('button', { name: 'Delete saved settings and presets' }).click();
  await page.getByRole('button', { name: 'Press again to delete saved data' }).click();
  await page.waitForTimeout(900);
  const after = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ams:')));
  check(after.length === 0, `data remained after deleting: ${after.join(', ')}`);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  const again = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ams:')));
  check(again.length === 0, `closing the page wrote data back: ${again.join(', ')}`);
});

/* ── trimming, privacy, accessibility ───────────────────────────────────── */

await test('export-trimmed-range', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await openExportDialog(page);
  await pickFormat(page, 'WebM');
  await pickSelect(page, 'Resolution', 640);
  await pickSelect(page, 'Frame rate', 12);
  const from = page.getByLabel('From value');
  const to = page.getByLabel('To value');
  await from.fill('0.5');
  await from.press('Enter');
  await to.fill('1.5');
  await to.press('Enter');
  const res = await runExport(page, 'WebM');
  const info = probe(res.file);
  const dur = Number(info.format.duration);
  check(dur > 0.85 && dur < 1.2, `trimmed export lasts ${dur} s, expected about 1`);
  const audio = info.streams.find((x) => x.codec_type === 'audio');
  check(audio, 'the trimmed export lost its sound');
  const adur = Number(audio.duration ?? info.format.duration);
  check(adur > 0.8 && adur < 1.3, `trimmed audio lasts ${adur} s`);
});

await test('privacy-storage', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await chooseFixture(page, /Replace/, 'portrait.jpg');
  await settle(page);
  await openExportDialog(page);
  await pickFormat(page, 'PNG');
  await pickSelect(page, 'Resolution', 1080);
  const res = await runExport(page, 'PNG');
  check(res.bytes > 1000, 'export produced nothing');
  const stored = await page.evaluate(async () => {
    const local = Object.entries(localStorage).map(([k, v]) => [k, v.length]);
    const session = Object.entries(sessionStorage).map(([k, v]) => [k, v.length]);
    const dbs = (await indexedDB.databases?.()) ?? [];
    const cacheNames = (await self.caches?.keys?.().catch(() => [])) ?? [];
    return { local, session, dbs: dbs.map((d) => d.name), caches: cacheNames };
  });
  const biggest = Math.max(0, ...stored.local.map(([, n]) => n));
  check(biggest < 60000, `localStorage holds a large value (${biggest} chars): ${JSON.stringify(stored.local)}`);
  check(stored.dbs.length === 0, `IndexedDB databases exist: ${stored.dbs}`);
  const blobbish = await page.evaluate(() => Object.values(localStorage).some((v) => /data:(image|video)|blob:|base64,/.test(v)));
  check(!blobbish, 'localStorage contains media data');
  console.log(`      stored: ${JSON.stringify(stored.local)}; databases: ${stored.dbs.length}`);
});

await test('accessibility-scan', async () => {
  const s = await open({ width: 1440, height: 900 }, 'home');
  const { page } = s;
  const scan = () =>
    page.evaluate(() => {
      const issues = [];
      const name = (el) =>
        (el.getAttribute('aria-label') || '').trim() ||
        (el.getAttribute('aria-labelledby') ? [...el.getAttribute('aria-labelledby').split(' ')].map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim() : '') ||
        (el.labels ? [...el.labels].map((l) => l.textContent).join(' ').trim() : '') ||
        (el.textContent || '').trim() ||
        (el.getAttribute('title') || '').trim() ||
        (el.getAttribute('alt') || '').trim();
      for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role="slider"], [role="switch"], [role="radio"], [role="tab"]')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        if (el.type === 'file' || el.hidden) continue;
        if (!name(el)) issues.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} has no accessible name`);
      }
      for (const img of document.querySelectorAll('img:not([alt])')) issues.push('img without alt');
      for (const c of document.querySelectorAll('canvas')) {
        if (!c.getAttribute('aria-label') && c.getAttribute('aria-hidden') !== 'true' && c.getBoundingClientRect().width) issues.push(`canvas without label or aria-hidden (${c.parentElement?.className})`);
      }
      const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      if (dup.length) issues.push(`duplicate ids: ${[...new Set(dup)].join(', ')}`);
      if (document.querySelectorAll('h1').length !== 1) issues.push(`${document.querySelectorAll('h1').length} h1 elements`);
      if (!document.documentElement.lang) issues.push('html has no lang');
      if (!document.title) issues.push('no document title');
      return issues;
    });
  const all = [];
  for (const route of ['home', 'presets', 'docs', 'studio']) {
    await page.evaluate((r) => (location.hash = r), route);
    await page.waitForTimeout(1200);
    if (route === 'studio') {
      for (const issue of await scan()) all.push(`studio (empty): ${issue}`);
      await loadSample(page, 'Turntable reel');
      for (const section of ['Media', 'Image', 'Video', 'Characters', 'Color', 'Effects', 'Presets']) {
        await openPanel(page, section);
        await page.waitForTimeout(250);
        for (const issue of await scan()) all.push(`studio ${section}: ${issue}`);
      }
      await page.getByRole('tab', { name: 'Reels' }).click();
      for (const issue of await scan()) all.push(`studio reels: ${issue}`);
    } else {
      for (const issue of await scan()) all.push(`${route}: ${issue}`);
    }
  }
  const unique = [...new Set(all)];
  check(unique.length === 0, unique.slice(0, 8).join(' | '));
});

/* ── every setting does something ───────────────────────────────────────── */

async function setValue(page, label, value) {
  const input = page.getByLabel(`${label} value`, { exact: true });
  await input.fill(String(value));
  await input.press('Enter');
  await page.waitForTimeout(550);
}

await test('settings-change-the-picture', async () => {
  const s = await open({ width: 1440, height: 1000 });
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Pause/ }).first().click();
  await page.waitForTimeout(300);
  const weak = [];
  const note = (label, before, after) => {
    if (before.hash === after.hash) weak.push(label);
  };

  // Adjust sliders (right panel)
  const sliders = [
    ['Brightness', 40, 0],
    ['Contrast', 70, 10],
    ['Saturation', 30, 110],
    ['Sharpness', 90, 20],
    ['Gamma', 2.2, 1],
    ['Character density', 85, 50],
    ['Character spacing', 0.7, 1],
    ['Font size', 18, 12],
    ['Color intensity', 30, 100],
  ];
  let base = await art(page);
  for (const [label, value, normal] of sliders) {
    await setValue(page, label, value);
    const a = await art(page);
    note(label, base, a);
    await setValue(page, label, normal);
    const back = await art(page);
    if (back.hash !== base.hash) weak.push(`${label} (does not return to the original)`);
  }
  const bg = page.getByLabel('Background color').first();
  await bg.fill('#3a0a55');
  await bg.press('Enter');
  await page.waitForTimeout(500);
  note('Background color', base, await art(page));
  await bg.fill('#000000');
  await bg.press('Enter');
  await page.waitForTimeout(400);

  // Image panel
  await openPanel(page, 'Image');
  base = await art(page);
  for (const name of ['Invert', 'Edge detection']) {
    await page.getByRole('switch', { name }).first().click();
    await page.waitForTimeout(700);
    note(name, base, await art(page));
    await page.getByRole('switch', { name }).first().click();
    await page.waitForTimeout(500);
  }
  await setValue(page, 'Width', 90);
  const status = await page.locator('.stage-status').innerText();
  if (!/^\s*[\s\S]*90 × \d+ characters/.test(status)) weak.push(`Width (status says: ${status.replace(/\s+/g, ' ').slice(0, 60)})`);
  await setValue(page, 'Width', 150);

  // Characters panel
  await openPanel(page, 'Characters');
  base = await art(page);
  const set = page.getByLabel('Set', { exact: true });
  const options = await set.locator('option').allInnerTexts();
  check(options.length >= 5, `only ${options.length} character sets`);
  for (const [i, text] of options.entries()) {
    if (i === 0) continue;
    await set.selectOption({ index: i });
    await page.waitForTimeout(500);
    const a = await art(page);
    if (a.hash === base.hash) weak.push(`character set "${text}"`);
    check(a.lit > 100, `character set "${text}" draws nothing`);
  }
  await set.selectOption({ index: 0 });
  await page.waitForTimeout(400);
  base = await art(page);
  const font = page.getByLabel('Font', { exact: true });
  const fonts = await font.locator('option').allInnerTexts();
  await font.selectOption({ index: Math.min(1, fonts.length - 1) });
  await page.waitForTimeout(600);
  note(`Font "${fonts[1]}"`, base, await art(page));
  await font.selectOption({ index: 0 });
  await page.waitForTimeout(400);
  await page.getByRole('switch', { name: 'Bold' }).first().click();
  await page.waitForTimeout(600);
  note('Bold', base, await art(page));
  await page.getByRole('switch', { name: 'Bold' }).first().click();

  // Color panel
  await openPanel(page, 'Color');
  base = await art(page);
  await setValue(page, 'Cell backdrop', 60);
  note('Cell backdrop', base, await art(page));
  await setValue(page, 'Cell backdrop', 0);

  // Video panel (trim) on a clip
  check(weak.length === 0, `no visible change from: ${weak.join('; ')}`);
});

await test('custom-characters-and-palette', async () => {
  const s = await open({ width: 1440, height: 1000 });
  const { page } = s;
  await loadSample(page, 'Studio bust');
  await page.getByRole('button', { name: /^Pause/ }).first().click();
  await openPanel(page, 'Characters');
  const setSelect = page.getByLabel('Set', { exact: true });
  const custom = (await setSelect.locator('option').allInnerTexts()).findIndex((t) => /custom/i.test(t));
  check(custom > 0, 'no custom character set offered');
  await setSelect.selectOption({ index: custom });
  const mine = page.getByLabel('Your characters', { exact: true });
  await mine.fill('01');
  await mine.press('Tab');
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /^Copy ASCII/ }).click().catch(() => undefined);
  const used = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  const a = await art(page);
  check(a.lit > 100, 'custom characters draw nothing');
  // an unsafe or empty set is handled, not fatal
  await mine.fill('');
  await mine.press('Tab');
  await page.waitForTimeout(600);
  check((await art(page)).lit > 100, 'an empty character list broke the preview');
  await mine.fill('<script>alert(1)</script>&"\'');
  await mine.press('Tab');
  await page.waitForTimeout(600);
  check((await art(page)).lit > 100, 'special characters broke the preview');
  // palette editor
  await openPanel(page, 'Color');
  const modes = page.getByRole('radiogroup', { name: 'Color mode' }).getByRole('radio');
  await modes.filter({ hasText: 'Palette' }).click();
  await page.waitForTimeout(600);
  const before = await art(page);
  const add = page.getByRole('button', { name: /Add a color|Add color/ }).first();
  await add.click();
  await page.waitForTimeout(600);
  const after = await art(page);
  const count = await page.locator('.palette .chip, .palette-chip, .palette > *').count();
  check(count >= 2, 'the palette editor shows no colors');
  console.log(`      palette swatches: ${count}; picture changed after adding a color: ${before.hash !== after.hash}`);
});

await test('video-trim-in-panel', async () => {
  const s = await open();
  const { page } = s;
  await loadSample(page, 'Turntable reel');
  await openPanel(page, 'Video');
  await setValue(page, 'Start', 1);
  await setValue(page, 'End', 2);
  await page.waitForTimeout(400);
  const seen = [];
  for (let i = 0; i < 14; i++) {
    seen.push(seconds(await timeText(page)));
    await page.waitForTimeout(220);
  }
  const lo = Math.min(...seen);
  const hi = Math.max(...seen);
  check(lo >= 0.95 && hi <= 2.08, `playback left the trimmed range: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
  check(hi - lo > 0.5, `playback did not move through the range: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
});

console.log('\n' + results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.name}`).join('\n'));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed`);
await browser.close();
server.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);
