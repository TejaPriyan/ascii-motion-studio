/** Opens the single-file build straight from disk (file://), the way a double-click would. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const file = path.resolve(process.argv[2] ?? 'dist-offline/index.html');
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
const problems = [];
page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('request', (r) => {
  const u = r.url();
  if (!u.startsWith('file:') && !/^(data|blob|about):/.test(u)) problems.push(`external request: ${u}`);
});
await page.goto(`${pathToFileURL(file).href}#studio`);
await page.waitForSelector('.app');
console.log('secure context:', await page.evaluate(() => window.isSecureContext));
await page.getByRole('button', { name: /Turntable reel/ }).first().click();
await page.waitForFunction(() => {
  const c = document.querySelector('canvas[aria-label="ASCII art preview"]');
  return c && c.dataset.ready && c.width > 10;
}, null, { timeout: 20000 });
await page.waitForTimeout(1200);
const lit = await page.evaluate(() => {
  const c = document.querySelector('canvas[aria-label="ASCII art preview"]');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 28) if (d[i] + d[i + 1] + d[i + 2] > 60) n++;
  return n;
});
console.log('lit samples:', lit);
await page.locator('.nav').getByRole('button', { name: 'Export', exact: true }).click();
await page.getByRole('radio', { name: /^PNG/ }).click();
await page.getByRole('button', { name: /^Export PNG/ }).click();
await page.locator('.done-name').waitFor({ timeout: 60000 });
const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Save (file|again)/ }).click()]);
console.log('download:', download.suggestedFilename());
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'no console errors, no external requests');
await browser.close();
process.exit(problems.length || lit < 300 ? 1 : 0);
