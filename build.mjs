// Builds one self-contained dist/index.html (JS + CSS inlined) – runs offline, in any browser and inside the Android app.
// Also writes dist/version.json + dist/manifest.json for the live updater (GitHub release "live").
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const dev = process.argv.includes('--dev');
const r = await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, format: 'iife', minify: !dev, target: ['es2020'], write: false, legalComments: 'none', sourcemap: dev ? 'inline' : false });
const js = r.outputFiles[0].text;
const css = readFileSync('src/styles.css', 'utf8');
const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#0b1220">
<title>PROJECT MEGACITY</title>
<style>${css}</style>
</head>
<body>
<div id="app"></div>
<div id="boot">MEGACITY</div>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`;
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
const ver = (readFileSync('src/data/patchnotes.ts', 'utf8').match(/version: '([\d.]+)'/) || [])[1];
const title = (readFileSync('src/data/patchnotes.ts', 'utf8').match(/title: '([^']+)'/) || [])[1];
const shellApi = Number((readFileSync('android/app/src/main/java/de/bakusa/megacity/MainActivity.java', 'utf8').match(/SHELL_API = (\d+)/) || [0, 1])[1]);
const buf = readFileSync('dist/index.html');
writeFileSync('dist/version.json', JSON.stringify({ version: ver }));
writeFileSync('dist/manifest.json', JSON.stringify({ version: ver, title, date: new Date().toISOString().slice(0, 10), shellApi,
  files: { 'index.html': { size: buf.length, sha256: createHash('sha256').update(buf).digest('hex') } } }, null, 2));
console.log('dist/index.html', (buf.length / 1024).toFixed(0) + ' KB', 'version', ver, 'shellApi', shellApi);
