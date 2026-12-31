import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const r = await build({
  entryPoints: ['src/app.js'], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none',
  loader: { '.wasm': 'binary', '.bin': 'binary' }, define: { global: 'globalThis', 'process.env.NODE_DEBUG': 'undefined' }, inject: ['src/shim.js'],
  external: ['html2canvas', 'dompurify', 'canvg'], logLevel: 'warning', alias: { stream: 'stream-browserify' },
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/cardwright.html', readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js));
console.log('dist/cardwright.html', Math.round((js.length + css.length) / 1024) + ' KB');
