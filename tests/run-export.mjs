/**
 * Exports real files in a real browser and validates them with ffmpeg.
 * Usage: node tests/run-export.mjs <harness dir containing fixtures/> <output dir> [case filter]
 */
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [harness, out, filter = ''] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const { server, url } = await serve(harness);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.evaluate(() => window.harness.init());
console.log('support', await page.evaluate(() => window.harness.support()));

const probe = (file) => {
  const info = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', file]),
  );
  return {
    container: info.format?.format_name,
    seconds: Number(info.format?.duration),
    streams: info.streams.map((s) => ({
      codec: s.codec_name,
      ...(s.width ? { size: `${s.width}x${s.height}`, frames: Number(s.nb_read_frames), rate: s.r_frame_rate } : {}),
      ...(s.sample_rate ? { rate: s.sample_rate, channels: s.channels, seconds: Number(s.duration) } : {}),
    })),
  };
};
const decodes = (file) => {
  try {
    const log = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    return log.length ? String(log) : 'clean';
  } catch (e) {
    return `FAILED ${e.stderr}`;
  }
};

export const results = [];
async function run(name, fixture, options, extra) {
  if (filter && !name.includes(filter)) return;
  const loaded = await page.evaluate((f) => window.harness.load(f), fixture);
  if (loaded.error) return console.log(name, 'LOAD ERROR', loaded.error);
  const r = await page.evaluate(([o, e]) => window.harness.export(o, e), [options, extra]);
  if (r.error) return console.log(name, '→', r.error, `${r.ms} ms`);
  const file = path.join(out, `${name}.${r.format}`);
  await writeFile(file, Buffer.from(r.data, 'base64'));
  const summary = { ...r, data: undefined };
  const check = ['mp4', 'webm', 'gif', 'png', 'jpg'].includes(r.format)
    ? { probe: JSON.stringify(probe(file)), decode: decodes(file) }
    : {};
  console.log(name, { ...summary, ...check });
}

const video = { longSide: 640, fps: 30 };
await run('mp4-from-mp4', 'clip.mp4', { format: 'mp4', ...video }, { effects: ['rgbSplit', 'rgbGlow'] });
await run('webm-from-webm', 'clip.webm', { format: 'webm', ...video });
await run('mp4-from-mov-noaudio', 'clip.mov', { format: 'mp4', ...video, audio: false });
await run('webm-trim', 'clip.mp4', { format: 'webm', ...video, start: 0.5, end: 1.5 });
await run('gif-from-video', 'clip.mp4', { format: 'gif', longSide: 400, fps: 12 });
await run('gif-floyd', 'portrait.png', { format: 'gif', longSide: 320, fps: 10, duration: 1.5, gifDither: 'floyd', gifColors: 64 }, { effects: ['wave'] });
await run('mp4-reels', 'portrait.jpg', { format: 'mp4', exact: { width: 1080, height: 1920 }, duration: 2, quality: 'medium' }, {
  frame: { reels: true, aspect: '9:16', watermark: true, progressBar: true, title: 'ASCII portrait', username: 'tester', caption: 'made locally', intro: true, outro: true },
  effects: ['rgbSplit', 'rgbGlow', 'chromatic'],
});
await run('png-1080', 'portrait.png', { format: 'png', longSide: 1920 }, { effects: ['rgbGlow'] });
await run('png-transparent', 'portrait.webp', { format: 'png', longSide: 1200, transparent: true });
await run('jpg-bmp', 'portrait.bmp', { format: 'jpg', longSide: 1200, quality: 'high' });
await run('png-frame', 'clip.mp4', { format: 'png', longSide: 640 }, { time: 1.0 });
await run('txt', 'portrait.png', { format: 'txt' }, { settings: { columns: 80 } });
await run('html', 'portrait.png', { format: 'html' }, { settings: { columns: 100 }, effects: ['matrixRain', 'rgbGlow'] });
await run('recorder-webm', 'clip.mp4', { format: 'webm', ...video, recorder: true });
await run('recorder-mp4', 'clip.mp4', { format: 'mp4', ...video, recorder: true });
await run('cancel', 'portrait.png', { format: 'mp4', longSide: 1280, duration: 8, cancelAfterMs: 700 });
await run('gif-too-long', 'portrait.png', { format: 'gif', longSide: 320, fps: 20, duration: 60 });

console.log('console errors:', errors.length ? errors.slice(0, 10) : 'none');
await browser.close();
server.close();
