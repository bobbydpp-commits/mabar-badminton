// Build web: src/ -> dist/ (dipakai PWA GitHub Pages dan APK Capacitor). Tanpa dependency tambahan.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'src'), dist = join(root, 'dist');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(pkg.version)) throw new Error('package.json version harus x.y.z');

rmSync(dist, { recursive: true, force: true });
cpSync(src, dist, { recursive: true });

const fonts = [
  ['@fontsource/barlow', ['barlow-latin-400-normal', 'barlow-latin-500-normal', 'barlow-latin-600-normal']],
  ['@fontsource/barlow-condensed', ['barlow-condensed-latin-600-normal', 'barlow-condensed-latin-700-normal', 'barlow-condensed-latin-800-normal']]
];
mkdirSync(join(dist, 'fonts'), { recursive: true });
for (const [p, files] of fonts) {
  for (const f of files) copyFileSync(join(root, 'node_modules', p, 'files', f + '.woff2'), join(dist, 'fonts', f + '.woff2'));
  copyFileSync(join(root, 'node_modules', p, 'LICENSE'), join(dist, 'fonts', p.split('/')[1] + '-LICENSE.txt'));
}
mkdirSync(join(dist, 'vendor'), { recursive: true });
copyFileSync(join(root, 'node_modules/@capacitor/core/dist/capacitor.js'), join(dist, 'vendor/capacitor.js'));

const app = join(dist, 'app.js');
writeFileSync(app, readFileSync(app, 'utf8').replace('__APP_VERSION__', pkg.version));

const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dist).map(p => relative(dist, p).split(sep).join('/')).filter(f => f !== 'sw.js' && !f.endsWith('.txt')).sort();
const h = createHash('sha256');
for (const f of files) { h.update(f); h.update(readFileSync(join(dist, f))); }
const id = pkg.version + '-' + h.digest('hex').slice(0, 12);
const assets = ['./', ...files.map(f => './' + f)];
const sw = join(dist, 'sw.js');
writeFileSync(sw, readFileSync(sw, 'utf8').replace('__CACHE_ID__', id).replace('__ASSETS__', JSON.stringify(assets)));
writeFileSync(join(dist, '.nojekyll'), '');
console.log(`dist siap: versi ${pkg.version}, cache ${id}, ${files.length} file`);
