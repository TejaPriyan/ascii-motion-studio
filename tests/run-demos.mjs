/** Generates each built-in sample in a real browser and loads it through the normal path. */
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [harness, out] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const { server, url } = await serve(harness);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.evaluate(() => window.harness.init());
for (const id of ['bust', 'bloom', 'reel']) {
  const r = await page.evaluate((i) => window.harness.loadDemo(i), id);
  if (r.error) { console.log(id, 'ERROR', r.error); continue; }
  const ext = r.type.split('/')[1];
  const file = path.join(out, `demo-${id}.${ext}`);
  await writeFile(file, Buffer.from(r.data, 'base64'));
  const { thumbnail, ...info } = r.info;
  console.log(id, { made_ms: r.made, size: r.size, ...info });
  if (id === 'reel') {
    const p = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file]));
    console.log('  ffprobe', p.format.format_name, Number(p.format.duration).toFixed(3), p.streams.map((s) => `${s.codec_name} ${s.width ? s.width + 'x' + s.height + ' frames=' + s.nb_read_frames : s.sample_rate + 'Hz'}`));
    console.log('  decode:', execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).length ? 'ERRORS' : 'clean');
  }
}
// Exports from a loaded demo prove the whole chain works on generated media.
const r = await page.evaluate(() => window.harness.export({ format: 'mp4', longSide: 480, fps: 24, quality: 'medium' }));
console.log('reel -> mp4', r.error ?? { codecs: r.codecs, frames: r.frames, notes: r.notes });
console.log('console:', errors.length ? errors.slice(0, 8) : 'clean');
await browser.close();
server.close();
