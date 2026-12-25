/**
 * Engine checks in a real browser: every effect must change pixels, animated ones
 * must change over time. Usage: node tests/run-engine.mjs <harness dir> <output dir>
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [harness, out] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const { server, url } = await serve(harness);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
const errors = [];
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.evaluate(() => window.harness.init());

const save = (name, dataUrl) => writeFile(path.join(out, name), Buffer.from(dataUrl.split(',')[1], 'base64'));

const first = await page.evaluate(() => window.harness.shot({}));
await save('default.png', first.url);
console.log({ ...first, url: undefined });

const report = await page.evaluate(() => window.harness.effectReport());
console.table(report);
const weak = Object.entries(report).filter(([, v]) => v.vsBase < 1 || v.overTime < 0.3);
console.log(weak.length ? `WEAK OR DEAD EFFECTS: ${weak.map(([k]) => k).join(', ')}` : 'all effects change pixels and animate');

const presets = await page.evaluate(() => window.harness.presetShots());
for (const p of presets) await save(`preset-${p.id}.png`, p.url);

console.log('console problems:', errors.length ? errors.slice(0, 12) : 'none');
await browser.close();
server.close();
