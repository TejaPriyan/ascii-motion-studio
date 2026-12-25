/**
 * Opens the built app in a real browser, optionally runs some steps, and saves a screenshot.
 * Usage: node tests/ui-shot.mjs <dist dir> <out.png> [route] [width] [height] [wait ms]
 */
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const [dist, out, route = '', w = '1440', h = '900', wait = '2500'] = process.argv.slice(2);
const { server, url } = await serve(dist);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 5).join('\n')}`));
await page.goto(url + (route ? `#${route}` : ''));
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
console.log(logs.length ? logs.join('\n') : 'no console errors');
await browser.close();
server.close();
