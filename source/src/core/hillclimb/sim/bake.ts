
import type { Ctx } from '../../types.ts';
import { Bake, bakeFile, packBake, type BakeTable, type Recorded } from './bake-table.ts';

export const BAKE_TIERS: readonly string[] = ['ultra', 'high'];
const HARMLESS = new Set(['q', 'at', 'time', 'weather', 'nointro', 'intro', 'fresh', 'webgl', 'webgpu', 'perf', 'dynres', 'nohints', 'title', 'travelui', 'month', 'fx', 'ultra', 'characters', 'skate', 'skatekeys', 'decals', 'seed', 'bc', 'gpusplit']);
export const PATIENCE = 400;

export type Recorder = (only?: (key: string) => boolean) => Promise<Recorded>;
interface Compared { same: number; differ: string[]; missing: number; sample?: unknown }
export interface BakeHost {
  recorders?: Record<string, Recorder>;
  check?: boolean;
  loaded?: Bake | null;
  stats?: Record<string, { served: number; live: number }>;
  record?: (stamp: string) => Promise<{ file: string; counts: Record<string, number> }>;
  compare?: (every: number) => Promise<Record<string, Compared | string>>;
}

const host = () => (globalThis as { __gcBake?: BakeHost }).__gcBake;
const loading = new WeakMap<object, Promise<Bake | null>>();

export function bakeApplies(config: Ctx['config']) {
  if (!config?.params || !BAKE_TIERS.includes(config.quality)) return false;
  for (const k of config.params.keys()) if (!HARMLESS.has(k)) return false;
  return true;
}

export async function inflate(buf: ArrayBuffer) {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
}

export async function fetchBake(url: string, stamp: string, get: (u: string) => Promise<Response> = (u) => fetch(u)): Promise<Bake | null> {
  try {
    const r = await get(url);
    if (!r.ok) throw new Error(String(r.status));
    const bake = new Bake(await inflate(await r.arrayBuffer()));
    if (bake.stamp !== stamp) throw new Error('recorded for another build');
    return bake;
  } catch (e) { console.warn('[bake] unavailable', e); return null; }
}

export function loadBake(ctx: Ctx): Promise<Bake | null> {
  let p = loading.get(ctx);
  if (p) return p;
  const h = host(), tag = typeof document === 'undefined' ? null : document.querySelector?.<HTMLMetaElement>('meta[name="gc-bake"]');
  const stamp = tag?.content;
  p = stamp && (!h || h.check) && bakeApplies(ctx.config) && tag!.hasAttribute(`data-${ctx.config.quality}`) ? fetchBake(ctx.asset(bakeFile(ctx.config.quality)), stamp) : Promise.resolve(null);
  if (h) void p.then((b) => { h.loaded = b; });
  loading.set(ctx, p);
  return p;
}

export async function joinBake<V, M = unknown>(ctx: Ctx, name: string, inputs: () => string, record: () => Recorder, use: (t: BakeTable<V, M>, stats: { served: number; live: number }) => void, wait = PATIENCE) {
  const h = host();
  if (h) { (h.recorders ??= {})[name] = record(); h.record ??= (stamp) => recordAll(h, stamp); h.compare ??= (every) => compareAll(h, every); }
  const joined = loadBake(ctx).then((b) => {
    const t = b?.table<V, M>(name, inputs());
    if (!t) return;
    const stats = { served: 0, live: 0 };
    if (h) (h.stats ??= {})[name] = stats;
    use(t, stats);
  }).catch((e) => console.warn('[bake] unavailable', e));
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([joined, new Promise((ok) => { timer = setTimeout(ok, wait); })]);
  clearTimeout(timer);
}

const links = new WeakMap<object, Record<string, unknown>>();
export function linkBake<L>(ctx: object, name: string, link: L) { let l = links.get(ctx); if (!l) links.set(ctx, (l = {})); l[name] = link; }
export const bakeLink = <L>(ctx: object, name: string) => links.get(ctx)?.[name] as L | undefined;

const base64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

async function recordAll(h: BakeHost, stamp: string) {
  const tables: Record<string, Recorded> = {}, counts: Record<string, number> = {};
  for (const [name, rec] of Object.entries(h.recorders ?? {})) { tables[name] = await rec(); counts[name] = tables[name].records.length; }
  return { file: base64(packBake(stamp, tables)), counts };
}

async function compareAll(h: BakeHost, every: number) {
  const out: Record<string, Compared | string> = {};
  for (const [name, rec] of Object.entries(h.recorders ?? {})) {
    let n = 0;
    const now = await rec(() => n++ % every === 0), t = h.loaded?.table(name, now.inputs);
    if (!t) { out[name] = 'no table for these inputs'; continue; }
    const one = (v: unknown) => base64(packBake('', { x: { inputs: '', records: [['', v]] } }));
    const r: Compared = { same: 0, differ: [], missing: 0 };
    for (const [k, v] of now.records) { if (!t.has(k)) r.missing++; else if (one(v) === one(t.get(k))) r.same++; else { r.differ.push(k); r.sample ??= { was: t.get(k), now: v }; } }
    out[name] = r;
  }
  return out;
}
