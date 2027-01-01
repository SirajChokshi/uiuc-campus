
import { assetUrl } from '../core/load.ts';
import { patientFetch } from '../core/net.ts';
import { along } from '../core/pack-along.ts';
import { bringAlong, type Common, type Known } from './boot-along.ts';
import { DETAIL, holdDetail } from './mpold-hold.ts';
import { shipped } from './ship-data.ts';

interface Table { files: Record<string, [number, number, 1?] | 0>; ranged: Record<string, [number, number]>; common?: Common }
declare const __BOOT_PACK__: Table | null;
const table: Table = (typeof __BOOT_PACK__ === 'undefined' ? null : __BOOT_PACK__) ?? { files: {}, ranged: {} };

const BLOCK = 1024 * 1024, WHOLE = 4 * 1024 * 1024, KEEP = 16 * 1024 * 1024;

const inflate = (b: ArrayBuffer) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();

async function fetchRange(url: string, lo: number, hi: number, get: (u: string, i: RequestInit) => Promise<Response> = patientFetch) {
  const r = await get(url, { headers: { Range: `bytes=${lo}-${hi - 1}` } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const b = await r.arrayBuffer(), part = r.status === 206 ? b : b.slice(lo, hi);
  if (part.byteLength !== hi - lo) throw new Error(`${url}: short read`);
  return part;
}

function blocks(url: string, size: number, all: boolean, once = false) {
  const B = all && size <= WHOLE ? size : BLOCK, held = new Map<number, Promise<ArrayBuffer>>();
  if (once && B === size) holdDetail(() => { const n = held.size * B; held.clear(); return n; });
  const fetchRun = (lo: number, hi: number) => fetchRange(url, lo, hi);
  return async (lo: number, hi: number) => {
    const a = Math.floor(lo / B), z = Math.floor((hi - 1) / B), parts: Promise<ArrayBuffer>[] = [];
    for (let k = a; k <= z; k++) {
      const had = held.get(k);
      if (had) { held.delete(k); held.set(k, had); parts.push(had); continue; }
      let e = k;
      while (e < z && !held.has(e + 1)) e++;
      const from = k * B, run = fetchRun(from, Math.min(size, (e + 1) * B));
      for (let i = k; i <= e; i++) {
        const p = run.then((b) => b.slice(i * B - from, Math.min(size, (i + 1) * B) - from));
        p.catch(() => { if (held.get(i) === p) held.delete(i); });
        held.set(i, p); parts.push(p);
      }
      k = e;
    }
    for (const k of held.keys()) { if (held.size * B <= KEEP) break; held.delete(k); }
    const got = await Promise.all(parts), out = new Uint8Array(hi - lo);
    got.forEach((p, i) => { const at = (a + i) * B, s = Math.max(lo, at), e = Math.min(hi, at + p.byteLength); out.set(new Uint8Array(p, s - at, e - s), s - lo); });
    return out.buffer;
  };
}

const root = () => new URL(assetUrl('') || './', location.href);

function warmEngine() {
  const q = new URLSearchParams(location.search);
  if (!('gpu' in navigator) || q.has('webgl')) return;
  const url = (p: string) => new URL(`slate/${p}`, root()).href;
  import(  url('rt/embed.js')).then((m) => m.warm?.(url('data/')), () => {});
}

const OWN = 'cutover/boot/files.bin', PLAY = 'cutover/boot/play.bin';
const playing = () => !!(window as { game?: { ready?: boolean } }).game?.ready;

function recorder(index: Record<string, readonly [number, number, number, ...unknown[]]>) {
  const rec = { reads: [] as [number, string][], ready: 0 }, names = new Map<string, string>();
  for (const p in index) { const k = `${index[p][0]}:${index[p][1]}`; if (!names.has(k)) names.set(k, p); }
  (globalThis as { __bootReads?: typeof rec }).__bootReads = rec;
  const wait = setInterval(() => { if (playing()) { rec.ready = performance.now(); clearInterval(wait); } }, 100);
  return (pack: number, off: number) => { const p = names.get(`${pack}:${off}`); if (p) rec.reads.push([Math.round(performance.now()), p]); };
}

function expect(common: Common | undefined | Promise<Common | undefined>, pack: string, get?: typeof fetch) {
  const url = new URL(pack, root()).href, rec = new URLSearchParams(location.search).has('bootrec');
  const known = (t?: Common): Known | undefined => {
    const from = t?.from ?? 0;
    return t && { table: t, copies: (lo, hi) => fetchRange(url, from + lo, from + hi, get), playing };
  };
  along.make = (index) => bringAlong(index, rec ? { ...known({ files: {}, split: 0, size: 0 })!, note: recorder(index) } : common instanceof Promise ? common.then(known) : known(common));
}

function serve(table: Table, inner: typeof fetch, PACK = OWN): typeof fetch {
  const root = new URL(assetUrl('') || './', location.href);
  const at = (f: string) => new URL(f, root).pathname;
  const known = new Map(Object.keys(table.files).map((f) => [at(f), f]));
  const spans = new Map(Object.entries(table.ranged).map(([f, [size, all]]) => [at(f), { size, read: blocks(new URL(f, root).href, size, !!all, !!all && f === DETAIL) }]));
  const early = new Map<string, Promise<ArrayBuffer>>();

  const whole = async (f: string) => {
    const r = await patientFetch(new URL(f, root).href);
    if (!r.ok) throw new Error(`${f}: ${r.status}`);
    return r.arrayBuffer();
  };
  let pack: Promise<ArrayBuffer> | undefined;
  const packed = () => {
    if (!pack) {
      const end = table.common?.size ? table.common.from ?? 0 : 0;
      pack = end ? fetchRange(new URL(PACK, root).href, 0, end) : whole(PACK);
      pack.then(() => setTimeout(() => { pack = Promise.reject(new Error('let go')); pack.catch(() => {}); }, 120000), () => {});
    }
    return pack;
  };
  const load = async (f: string): Promise<ArrayBuffer> => {
    const e = table.files[f];
    if (!e) return whole(f);
    const b = (await packed()).slice(e[0], e[0] + e[1]);
    return e[2] ? b : inflate(b);
  };
  const answer = (f: string, b: ArrayBuffer) => new Response(b, { headers: { 'content-type': f.endsWith('.json') ? 'application/json' : 'application/octet-stream', 'content-length': String(b.byteLength) } });

  for (const f of known.values()) if (f.startsWith('cutover/')) { const p = load(f); p.catch(() => {}); early.set(f, p); }

  return (input, init) => {
    if (typeof input !== 'string') return inner(input, init);
    let u: URL;
    try { u = new URL(input, location.href); } catch { return inner(input, init); }
    if (u.origin !== root.origin || u.search) return inner(input, init);
    if (init) {
      const s = spans.get(u.pathname), h = init.headers as Record<string, string> | undefined;
      const m = s && h && Object.keys(init).length === 1 ? /^bytes=(\d+)-(\d+)$/.exec(h.Range ?? h.range ?? '') : null;
      if (!s || !m || +m[2] >= s.size || +m[2] < +m[1]) return inner(input, init);
      return s.read(+m[1], +m[2] + 1).then((b) => new Response(b, { status: 206, headers: { 'content-range': `bytes ${m[1]}-${m[2]}/${s.size}`, 'content-length': String(b.byteLength) } }), () => inner(input, init));
    }
    const f = known.get(u.pathname);
    if (!f) return inner(input, init);
    const p = early.get(f) ?? (table.files[f] ? load(f) : null);
    early.delete(f);
    if (!p) return inner(input, init);
    return p.then((b) => answer(f, b), () => inner(input, init));
  };
}

function installShipped(opening: Promise<unknown>) {
  const store = window.fetch.bind(window), base = root(), under = new URL('cutover/', base).href;
  const map = Object.fromEntries(Object.entries(table.files).filter(([f]) => !f.startsWith('cutover/')));
  const inner = Object.keys(map).length ? serve({ files: map, ranged: {}, common: table.common }, store) : store;
  const told = opening.then(async () => {
    const r = await store(new URL(TABLE, base).href);
    return r.ok ? (await r.json()) as Table : null;
  }).catch(() => null);
  expect(told.then((t) => t?.common), PLAY, store);
  const ready = told.then((t) => (t ? serve(t, inner, PLAY) : inner)).catch(() => inner);
  window.fetch = (input, init) => {
    if (typeof input !== 'string') return inner(input, init);
    let href = '';
    try { href = new URL(input, location.href).href; } catch { return inner(input, init); }
    return href.startsWith(under) ? ready.then((f) => f(input, init)) : inner(input, init);
  };
  warmEngine();
}

function install() {
  expect(table.common, OWN);
  window.fetch = serve(table, window.fetch.bind(window));
  warmEngine();
}

const TABLE = 'cutover/boot/table.json';
const store = typeof window === 'undefined' ? null : shipped();
if (store) installShipped(store);
else if (typeof window !== 'undefined' && (Object.keys(table.files).length || Object.keys(table.ranged).length || table.common)) install();
