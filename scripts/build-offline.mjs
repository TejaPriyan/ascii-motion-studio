/**
 * Builds the whole app into one self-contained HTML file with esbuild and the
 * Tailwind compiler, without Vite. `npm run dev` / `npm run build` use Vite as normal.
 *
 *   node scripts/build-offline.mjs              → dist-offline/index.html
 *   node scripts/build-offline.mjs --no-minify  → readable output for debugging
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = require('esbuild');
const { compile } = require('tailwindcss');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const minify = !args.includes('--no-minify');
const entry = path.resolve(root, flag('entry', 'src/main.tsx'));
const outDir = path.resolve(root, flag('out', 'dist-offline'));

const resolveSource = (base) =>
  ['', '.ts', '.tsx', '.js'].map((ext) => base + ext).find((p) => existsSync(p)) ?? base;

/** Mirrors Vite's `import Worker from './x?worker&inline'`. */
const inlineWorker = {
  name: 'inline-worker',
  setup(build) {
    build.onResolve({ filter: /\?worker&inline$/ }, (a) => ({
      path: resolveSource(path.resolve(a.resolveDir, a.path.replace(/\?worker&inline$/, ''))),
      namespace: 'inline-worker',
    }));
    build.onLoad({ filter: /.*/, namespace: 'inline-worker' }, async (a) => {
      const result = await esbuild.build({
        entryPoints: [a.path],
        bundle: true,
        write: false,
        format: 'iife',
        target: 'es2022',
        minify,
      });
      const code = result.outputFiles[0].text;
      return {
        loader: 'js',
        resolveDir: path.dirname(a.path),
        contents: `
          const code = ${JSON.stringify(code)};
          let url;
          export default function InlineWorker(options) {
            url ??= URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
            return new Worker(url, options);
          }`,
      };
    });
  },
};

const skipCss = {
  name: 'skip-css',
  setup(build) {
    build.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
  },
};

async function sourceFiles(dir) {
  const out = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) out.push(...(await sourceFiles(full)));
    else if (/\.(tsx?|html)$/.test(item.name)) out.push(full);
  }
  return out;
}

async function buildCss() {
  const cssPath = path.join(root, 'src/index.css');
  if (!existsSync(cssPath)) return '';
  const compiler = await compile(await readFile(cssPath, 'utf8'), {
    base: path.dirname(cssPath),
    loadStylesheet: async (id, base) => {
      const file =
        id === 'tailwindcss' ? require.resolve('tailwindcss/index.css') : path.resolve(base, id);
      return { path: file, base: path.dirname(file), content: await readFile(file, 'utf8') };
    },
  });
  const candidates = new Set();
  for (const file of await sourceFiles(path.join(root, 'src'))) {
    for (const token of (await readFile(file, 'utf8')).match(/[^\s"'`{}]+/g) ?? []) {
      candidates.add(token);
    }
  }
  let css = compiler.build([...candidates]);
  // Inline the fonts so the single file needs no network.
  for (const match of [...css.matchAll(/url\((['"]?)(\.\/assets\/fonts\/[^'")]+)\1\)/g)]) {
    const data = await readFile(path.resolve(path.dirname(cssPath), match[2]));
    css = css.replace(match[0], `url(data:font/woff;base64,${data.toString('base64')})`);
  }
  if (minify) css = (await esbuild.transform(css, { loader: 'css', minify: true })).code;
  return css;
}

const result = await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  minify,
  jsx: 'automatic',
  legalComments: 'none',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff': 'dataurl' },
  plugins: [inlineWorker, skipCss],
  logLevel: 'warning',
});

const js = result.outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1');
const css = (await buildCss()).replace(/<\/(style)/gi, '<\\/$1');
if (js.includes('<!--')) console.warn('warning: bundle contains "<!--"');

const favicon = (await readFile(path.join(root, 'index.html'), 'utf8')).match(/<link\s+rel="icon"[\s\S]*?\/>/)?.[0] ?? '';

const head = `<title>ASCII Motion Studio</title>\n<style>${css}</style>`;
const body = `<div id="root"></div>\n<script>${js}</script>`;
const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${favicon}
${head}
</head>
<body>
${body}
</body>
</html>
`;

await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, 'index.html'), page);
// Body-only variant for hosts that supply their own document skeleton.
// The hosting page promises to clear a system bar at the phone's side; the page's own gutters
// (--gutter-l and --gutter-r in index.css) already use max(16px, env(safe-area-inset-*)).
const embedHead = head.replace('</title>', '</title>\n<meta name="claude:viewport-fit-sides" content="cover">');
await writeFile(path.join(outDir, 'embed.html'), `${embedHead}\n${body}\n`);

const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
console.log(`built ${path.relative(root, outDir)}/index.html  ${kb(page)}  (js ${kb(js)}, css ${kb(css)})`);
console.log(`sha256 ${createHash('sha256').update(page).digest('hex').slice(0, 12)}`);
