// Assembles the site in dist/ from site/. Needs only Node.
//   node deploy/build.mjs            ASSET_BASE overrides assetBase in deploy/config.json
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

export const MAX_FILE = 25 * 1024 * 1024, MAX_FILES = 20000;
const PART = 20 * 1024 * 1024;
/** A larger manifest ships gzipped under its own name, and the page unpacks it. */
export const PLAIN = 20 * 1024 * 1024;
const FOREVER = 'public, max-age=31536000, immutable';

function walk(dir, pre = '') {
  return fs.readdirSync(path.join(dir, pre), { withFileTypes: true }).flatMap((e) => {
    const f = pre + e.name;
    if (e.isDirectory()) return walk(dir, `${f}/`);
    if (!e.isFile()) throw new Error(`${f} is not a regular file`);
    return [f];
  }).sort();
}

export function assetBase(v) {
  const u = new URL(v);
  const local = u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  if ((u.protocol !== 'https:' && !local) || u.search || u.hash || u.username || u.password) throw new Error(`unusable asset base ${v}`);
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  if (!/^https?:\/\/[a-z0-9.:-]+\/[\w./-]*$/.test(u.href)) throw new Error(`unusable asset base ${v}`);
  return u;
}

export function policy(origin) {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:",
    "style-src 'self' 'unsafe-inline' blob:",
    `connect-src 'self' ${origin} blob: data:`,
    "img-src 'self' blob: data:",
    "media-src 'self' blob: data:",
    "font-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

const page = (title, text) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>html{background:#0b0f17;color:#eee;font-family:system-ui,sans-serif}body{display:grid;place-items:center;min-height:90vh;text-align:center}</style></head><body><p>${text}</p></body></html>\n`;

export function build({ dir = root, out = path.join(dir, 'dist'), base } = {}) {
  const read = (f) => fs.readFileSync(path.join(dir, 'deploy', f), 'utf8');
  const config = JSON.parse(read('config.json'));
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(`${out} is not empty`);
  const put = (f, b) => { const t = path.join(out, f); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, b); };

  if (config.down) {
    const body = page('Unavailable', 'This site is unavailable.');
    put('index.html', body); put('404.html', body);
    put('_headers', "/*\n  Cache-Control: no-store\n  Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\n  X-Content-Type-Options: nosniff\n  X-Robots-Tag: noindex\n");
    return { down: true, packed: [] };
  }

  const layout = JSON.parse(read('layout.json')), site = path.join(dir, 'site');
  const url = assetBase(base ?? (process.env.ASSET_BASE || config.assetBase));
  let shim = read('shim.js').trim().replace('__DIR__', () => JSON.stringify(`/${layout.library}/`)).replace('__BASE__', () => JSON.stringify(url.href));
  const loader = read('loader.js');
  const files = walk(site), body = new Map(files.map((f) => [f, fs.readFileSync(path.join(site, f))]));
  const packed = [];
  const list = `${layout.library}/manifest.json`, plain = body.get(list);
  if (plain && plain.length > PLAIN) {
    body.set(list, zlib.gzipSync(plain, { level: 9 }));
    packed.push([list]);
    shim += `\n${read('unzip.js').trim().replace('__AT__', () => JSON.stringify(`/${list}`)).replace('__SIZE__', () => String(plain.length))}`;
  }
  const text = (f) => { if (!body.has(f)) throw new Error(`${f} is missing`); return body.get(f).toString('utf8'); };
  const set = (f, s) => body.set(f, Buffer.from(s));

  // The wrapper goes first in every worker. Static imports run before a module's own code, so those import it.
  const first = new Map();
  for (const { file, inline } of layout.workers) {
    if (inline) { set(file, `${shim}\n${text(file)}`); continue; }
    const top = file.split('/')[0], w = `${top}/packs.js`;
    first.set(w, true);
    set(file, `import "./${path.posix.relative(path.posix.dirname(file), w)}";\n${text(file)}`);
  }
  for (const w of first.keys()) set(w, `${shim}\n`);

  const all = [...body.keys()].sort();
  const print = (top) => {
    const h = crypto.createHash('sha256').update(loader);
    for (const f of all) if (f.startsWith(`${top}/`)) h.update(`${f}\0${sha(body.get(f))}\n`);
    return h.digest('hex').slice(0, 12);
  };
  const moved = new Map();
  if (layout.engine) {
    const to = `slate-${print(layout.engine)}`;
    moved.set(layout.engine, to);
    for (const f of layout.refers) set(f, text(f).replaceAll(layout.engine, to));
  }
  const scripts = `assets-${print('assets')}`;
  moved.set('assets', scripts);
  const place = (f) => { const i = f.indexOf('/'), to = i > 0 && moved.get(f.slice(0, i)); return to ? to + f.slice(i) : f; };

  let html = text('index.html').replace(/(["'(=])(\.?\/?)assets\//g, `$1$2${scripts}/`);
  const head = /<meta charset="utf-8"\s*\/?>|<head[^>]*>/i.exec(html);
  if (!head) throw new Error('index.html has no head');
  const at = head.index + head[0].length;
  html = `${html.slice(0, at)}\n    <script>${shim}</script>${html.slice(at)}`;
  set('index.html', html);

  for (const [f, mark] of Object.entries(layout.packed)) {
    const z = zlib.gzipSync(text(f).replaceAll(`${mark}/assets/`, `${mark}/${scripts}/`), { level: 9 });
    const stem = f.replace(/\.js$/, ''), parts = [];
    for (let i = 0; i * PART < z.length; i++) {
      const p = `${stem}.${i}.bin`;
      set(p, z.subarray(i * PART, (i + 1) * PART));
      parts.push(p);
    }
    const names = JSON.stringify(parts.map((p) => `./${path.posix.basename(p)}`));
    set(f, loader.replace('__PARTS__', () => names).replace('__MARK__', () => JSON.stringify(mark)));
    packed.push(parts.map(place));
  }

  for (const [f, b] of body) put(place(f), b);
  put('404.html', page('Not found', 'Not found.'));
  const rules = [
    ['/*', [`Content-Security-Policy: ${policy(url.origin)}`, 'X-Content-Type-Options: nosniff', 'Referrer-Policy: strict-origin-when-cross-origin']],
    ['/', ['Cache-Control: no-cache']],
    [`/${layout.library}/*`, ['Cache-Control: no-cache']],
    ...[...moved.values()].map((d) => [`/${d}/*`, [`Cache-Control: ${FOREVER}`]]),
  ];
  if (body.has('ship.json')) rules.push(['/ship.json', ['Cache-Control: no-cache']]);
  put('_headers', rules.map(([p, hs]) => `${p}\n${hs.map((h) => `  ${h}\n`).join('')}`).join('\n'));

  const made = walk(out);
  if (made.length > MAX_FILES) throw new Error(`${made.length} files, the host takes ${MAX_FILES}`);
  let bytes = 0;
  for (const f of made) {
    const n = fs.statSync(path.join(out, f)).size;
    if (n > MAX_FILE) throw new Error(`${f} has ${n} bytes, over the host's limit`);
    if (/\.map$/.test(f) || /^(_worker\.js|functions\/|_routes\.json)/.test(f)) throw new Error(`${f} may not be deployed`);
    bytes += n;
  }
  return { down: false, files: made.length, bytes, folders: [...moved.values()], packed };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = build(process.argv[2] ? { out: path.resolve(process.argv[2]) } : {});
  console.log(JSON.stringify(r));
}
