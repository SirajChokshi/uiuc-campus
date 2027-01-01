
import { blockPath, indexPath, ROOT, setOf, type CellRow, type SetIndex, type Stored } from './format.ts';
import { decodeLater, unpackLater } from './pool.ts';

export type { Stored } from './format.ts';

export interface Source {
  has(path: string): boolean;
  read(path: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  part(path: string, at: number, len: number, sum: string, signal?: AbortSignal, id?: string): Promise<ArrayBuffer>;
  prune?(live: Set<string>): Promise<void>;
  under(prefix: string): string[];
  readonly crowded: boolean;
}
interface Library { readonly packed?: Source }

export interface CellInfo { key: string;   stored: number; size: number; rev: string; at?: [number, number] }
export interface ReadOptions {
  signal?: AbortSignal;
  wait?: number;
  rev?: string;
}

export const AHEAD = { bytes: 48 << 20, batch: 4 << 20 };

const held = new Map<string, Stored>();
let heldBytes = 0;
function hold(k: string, s: Stored) {
  if (held.has(k) || s.bytes.byteLength > AHEAD.bytes / 4) return;
  held.set(k, s); heldBytes += s.bytes.byteLength;
  shed(heldBytes - AHEAD.bytes);
}
function take(k: string) { const s = held.get(k); if (s) { held.delete(k); heldBytes -= s.bytes.byteLength; } return s; }
export function shed(n: number) {
  let freed = 0;
  for (const k of held.keys()) { if (freed >= n) break; freed += take(k)!.bytes.byteLength; }
  return freed;
}
export const heldAhead = () => heldBytes;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function bounded<T>(work: (signal: AbortSignal) => Promise<T>, { signal, wait }: ReadOptions): Promise<T | null> {
  if (signal?.aborted) return null;
  if (!signal && wait === undefined) return work(new AbortController().signal).catch(() => null);
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop, { once: true });
  const t = wait === undefined ? undefined : setTimeout(stop, wait);
  const gone = new Promise<null>((ok) => ctl.signal.addEventListener('abort', () => ok(null), { once: true }));
  try { return await Promise.race([work(ctl.signal).catch(() => null), gone]); }
  finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
}

export class PrebuiltSet<M = unknown> {
  readonly name: string;
  readonly rev: string;
  readonly meta: M;
  readonly stats = { reads: 0, misses: 0, failed: 0, bytes: 0 };
  private src: Source;
  private idx: SetIndex;
  private flying = new Map<string, Promise<Stored>>();

  constructor(src: Source, idx: SetIndex) { this.src = src; this.idx = idx; this.name = idx.set; this.rev = idx.rev; this.meta = idx.meta as M; }

  private row(key: string, rev?: string): CellRow | undefined {
    if (!Object.hasOwn(this.idx.cells, key)) return undefined;
    const r = this.idx.cells[key];
    return rev === undefined || (r[6] || '') === rev ? r : undefined;
  }
  private id(r: CellRow) { return `${this.idx.blocks[r[0]]}:${r[1]}`; }
    ids(into: Set<string>) { for (const k in this.idx.cells) { const id = this.idx.cells[k][9]; if (id) into.add(id); } }

  get count() { return Object.keys(this.idx.cells).length; }
  keys() { return Object.keys(this.idx.cells); }
  has(key: string, rev?: string) { return !!this.row(key, rev); }
  info(key: string): CellInfo | null {
    const r = this.row(key);
    if (!r) return null;
    return { key, stored: r[2], size: r[3], rev: r[6] || '', ...(typeof r[7] === 'number' && typeof r[8] === 'number' && { at: [r[7], r[8]] as [number, number] }) };
  }
  near(x: number, z: number, radius: number, only?: (key: string) => boolean) {
    const out: [string, number][] = [];
    for (const k in this.idx.cells) {
      const r = this.idx.cells[k];
      if (typeof r[7] !== 'number' || typeof r[8] !== 'number' || (only && !only(k))) continue;
      const d = Math.hypot(r[7] - x, r[8] - z);
      if (d <= radius) out.push([k, d]);
    }
    return out.sort((a, b) => a[1] - b[1]).map((e) => e[0]);
  }

  private fetch(r: CellRow): Promise<Stored> {
    const k = this.id(r), [b, at, len, size, codec, sum] = r;
    let p = this.flying.get(k);
    if (!p) {
      p = this.src.part(blockPath(this.idx.blocks[b]), at, len, sum, undefined, r[9]).then((bytes) => { this.stats.bytes += len; return { codec, size, bytes }; }).finally(() => this.flying.delete(k));
      this.flying.set(k, p);
    }
    return p.then((s) => ({ ...s, bytes: s.bytes.slice(0) }));
  }

  async stored(key: string, o: ReadOptions = {}): Promise<Stored | null> {
    const r = this.row(key, o.rev);
    if (!r) { this.stats.misses++; return null; }
    if (o.signal?.aborted) return null;
    let got = take(this.id(r)) ?? null;
    if (!got) {
      const p = this.fetch(r);
      got = await bounded(() => p, o);
      if (!got) p.then((s) => hold(this.id(r), s), () => {});
    }
    if (got) this.stats.reads++; else this.stats.failed++;
    return got;
  }

  async read(key: string, o: ReadOptions = {}): Promise<ArrayBuffer | null> {
    const s = await this.stored(key, o);
    if (!s) return null;
    try { return await unpackLater(s); } catch { this.stats.failed++; return null; }
  }

  async tree<T>(key: string, o: ReadOptions = {}): Promise<T | null> {
    const s = await this.stored(key, o);
    if (!s) return null;
    try { return (await decodeLater(s)) as T; } catch { this.stats.failed++; return null; }
  }

  async prefetch(keys: Iterable<string>, go: () => boolean = () => true) {
    const rows = [...keys].map((k) => this.row(k)).filter((r): r is CellRow => !!r).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let i = 0; i < rows.length;) {
      while (this.src.crowded && go()) await sleep(200);
      if (!go()) return;
      const batch: Promise<void>[] = [];
      for (let n = 0; i < rows.length && n < AHEAD.batch; i++) {
        const r = rows[i], k = this.id(r);
        if (held.has(k) || this.flying.has(k)) continue;
        n += r[2];
        batch.push(this.fetch(r).then((s) => hold(k, s), () => {}));
      }
      await Promise.all(batch);
    }
  }
}

const opened = new WeakMap<Source, Map<string, Promise<PrebuiltSet | null>>>();

async function load(src: Source, name: string) {
  const path = indexPath(name);
  if (!src.has(path)) return null;
  const idx = JSON.parse(new TextDecoder().decode(await src.read(path))) as SetIndex;
  return idx.v === 1 && idx.set === name ? new PrebuiltSet(src, idx) : null;
}

function shared(src: Source, name: string) {
  let sets = opened.get(src);
  if (!sets) opened.set(src, (sets = new Map()));
  let p = sets.get(name);
  if (!p) {
    const all = sets;
    all.set(name, (p = load(src, name).catch(() => { all.delete(name); return null; })));
  }
  return p;
}

const tidied = new WeakSet<Source>();
export async function tidy(src: Source) {
  if (!src.prune) return;
  const live = new Set<string>();
  for (const name of prebuiltSets({ packed: src })) {
    const s = await shared(src, name);
    if (!s) return;
    s.ids(live);
  }
  await src.prune(live);
}

export async function openPrebuilt<M = unknown>(lib: Library, name: string, o: { rev?: string; wait?: number } = {}): Promise<PrebuiltSet<M> | null> {
  const src = lib.packed;
  if (!src) return null;
  const p = shared(src, name);
  if (!tidied.has(src)) { tidied.add(src); (setTimeout(() => void tidy(src).catch(() => {}), 60000) as { unref?: () => void }).unref?.(); }
  const set = o.wait === undefined ? await p : await bounded(() => p!, o);
  return set && (o.rev === undefined || set.rev === o.rev) ? (set as PrebuiltSet<M>) : null;
}

export function prebuiltSets(lib: Library) { return (lib.packed?.under(ROOT) ?? []).map(setOf).filter((s): s is string => !!s); }
