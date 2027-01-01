
import { readManifest, type Manifest } from './manifest.ts';
import { MISMATCH, type Slots } from './pack-slots.ts';
import { patientFetch } from './net.ts';
import type { PackIndex } from './packs.ts';

type Spot = PackIndex['index'][string];
interface Entry { id: string; path: string; lods?: { level: number; path?: string; maps?: Record<string, string> }[]; maps?: Record<string, string> }

export const REPACK_GAP = 60_000;

export const packGone = (e: unknown) => /: (404|410|pack replaced)$/.test((e as Error)?.message ?? '');

export const SETTLE = { waits: [1500, 3000, 5000, 6000], gap: 3000, quiet: 60_000 };

const editionIn = (head: string) => /^\{"edition":"(\w+)"/.exec(head)?.[1];

const folder = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);

function roles(e: Entry) {
  const out = new Map<string, string>();
  const put = (k: string, p?: string) => { if (typeof p === 'string' && p) out.set(k, p); };
  put('', e.path);
  for (const [k, p] of Object.entries(e.maps ?? {})) put(`m:${k}`, p);
  for (const l of Array.isArray(e.lods) ? e.lods : []) {
    if (!l) continue;
    put(`l:${l.level}`, l.path);
    for (const [k, p] of Object.entries(l.maps ?? {})) put(`l:${l.level}:${k}`, p);
  }
  return out;
}

export class Repack {
  private url: string;
  private idx: PackIndex;
  private known: Entry[];
  private renamed = new Map<string, string>();
  private changed = new Map<string, number>();
  private generation = 0;
  private busy?: Promise<void>;
  private last = -Infinity;
  private altered = new Map<string, number>();
  private orphans = new Set<string>();
  private settling?: Promise<void>;
  private quietUntil = -Infinity;
  private served = '';
  private adopted = 0;
  private table?: Slots;
  slots?: () => Slots;

  constructor(url: string, m: Manifest<Entry> & { packs: PackIndex }) {
    this.url = url; this.idx = m.packs;
    this.known = m.assets;
    this.served = m.edition ?? '';
  }

  get changedAny() { return this.altered.size > 0; }
  edition(path: string) { const g = this.altered.size && this.altered.get(path); return g ? `${path}#${g}` : path; }

  at(path: string) { return this.renamed.get(path) ?? path; }

  get slotted() { return !!this.idx.slots || this.table !== undefined; }

  async read(path: string, read: (path: string) => Promise<ArrayBuffer>, signal?: AbortSignal): Promise<ArrayBuffer> {
    const where = () => { const q = this.at(path); return /\.gltf$/i.test(path) || /\.gltf$/i.test(q) ? path : q; };
    const from = where(), was = this.idx.index[from];
    try { return await read(from); } catch (e) {
      if (!packGone(e) || signal?.aborted) throw e;
      if (this.slotted) return this.settle(where, was, e, read, signal);
      if (this.idx.index[from] === was && where() === from) await this.refresh();
      const now = where();
      if (signal?.aborted || this.idx.index[now] === was) throw e;
      return read(now);
    }
  }

  private async settle(where: () => string, was: Spot, e: unknown, read: (path: string) => Promise<ArrayBuffer>, signal?: AbortSignal) {
    const moved = () => this.idx.index[where()] !== was;
    if (!moved()) await this.look();
    if (signal?.aborted) throw e;
    if (!moved()) {
      if (this.orphans.has(where()) || Date.now() < this.quietUntil) throw e;
      await (this.settling ??= this.wait().finally(() => { this.settling = undefined; }));
      if (signal?.aborted || this.orphans.has(where())) throw e;
    }
    return read(where());
  }

  private async wait() {
    const seen = this.adopted;
    for (const ms of SETTLE.waits) {
      await new Promise((r) => setTimeout(r, ms));
      await this.look(0);
      if (this.adopted !== seen) return;
    }
    this.quietUntil = Date.now() + SETTLE.quiet;
  }

  private look(gap = SETTLE.gap) {
    if (this.busy) return this.busy;
    if (Date.now() - this.last < gap) return Promise.resolve();
    this.last = Date.now();
    return (this.busy = (async () => {
      try {
        if (this.served && (await this.peek()) === this.served) return;
        if (!this.served && !gap) return;
        const m = await readManifest<Entry>(this.url, { expected: true, waits: [], fresh: true });
        if (!m?.packs || (m.edition && m.edition === this.served)) return;
        this.adopt(m.assets, m.packs);
        this.served = m.edition ?? ''; this.adopted++; this.quietUntil = -Infinity;
      } catch {   }
    })().finally(() => { this.busy = undefined; }));
  }

  private async peek() {
    const r = await patientFetch(this.url, { headers: { Range: 'bytes=0-63' }, cache: 'no-store' });
    if (!r.ok || !r.body) { r.body?.cancel().catch(() => {}); return undefined; }
    const reader = r.body.getReader();
    let head = '';
    try {
      while (head.length < 64) { const { done, value } = await reader.read(); if (done) break; head += new TextDecoder().decode(value.subarray(0, 64)); }
    } finally { reader.cancel().catch(() => {}); }
    return editionIn(head);
  }

  async model<T>(path: string, load: (path: string, uses: (file: string) => void) => Promise<T>, signal?: AbortSignal): Promise<T> {
    for (let n = 0; ; n++) {
      const gen = this.generation, from = this.at(path), used: string[] = [];
      const uses = (file: string) => { used.push(file); };
      let got: T;
      try { got = await load(from, uses); } catch (e) {
        if (gen === this.generation || signal?.aborted || n) throw e;
        continue;
      }
      if (this.orphans.has(from) && used.some((f) => this.altered.has(f))) throw new Error(`${path}: ${MISMATCH}`);
      if (gen === this.generation || signal?.aborted) return got;
      const mixed = this.at(path) !== from || (/\.gltf$/i.test(from) && (this.changed.get(folder(from)) ?? 0) > gen)
        || [from, ...used].some((f) => (this.altered.get(f) ?? 0) > gen);
      if (!mixed) return got;
      if (n) { if (this.slotted) throw new Error(`${path}: the library kept changing`); return got; }
    }
  }

  private refresh() {
    if (this.busy) return this.busy;
    if (Date.now() - this.last < REPACK_GAP) return Promise.resolve();
    this.last = Date.now();
    return (this.busy = readManifest<Entry>(this.url, { expected: true, waits: [], fresh: true })
      .then((m) => { if (m?.packs) { this.adopt(m.assets, m.packs); this.served = m.edition ?? ''; } }, () => {   })
      .finally(() => { this.busy = undefined; }));
  }

  private adopt(assets: Entry[], next: PackIndex) {
    const { names, index } = this.idx, gen = this.generation + 1;
    const number = new Map(names.map((n, i) => [n, i]));
    const table = next.slots || this.slotted ? this.slots?.() : undefined;
    const before = table && names.map((_, i) => table.slot(i));
    const to = next.names.map((n) => { let i = number.get(n); if (i === undefined) { number.set(n, (i = names.length)); names.push(n); } return i; });
    try { table?.add(next, to); } catch (e) { console.warn('[assets]', e); return; }
    this.table = table;
    let moved = false;
    const touch = (p: string) => { moved = true; this.changed.set(folder(p), gen); };
    for (const p in next.index) {
      const [i, off, len, codec] = next.index[p], old: Spot | undefined = Object.hasOwn(index, p) ? index[p] : undefined;
      if (to[i] === undefined) continue;
      const here = old && old[0] === to[i] && old[1] === off && old[2] === len && old[3] === codec;
      if (here && (!before || before[old[0]] === table!.slot(old[0]))) continue;
      index[p] = codec === undefined ? [to[i], off, len] : [to[i], off, len, codec];
      if (!old || here) continue;
      const sum = table?.of(old[0], old[1]);
      if (sum !== undefined && sum === table!.of(to[i], off) && old[2] === len && old[3] === codec) continue;
      if (table) this.altered.set(p, gen);
      touch(p);
    }
    if (table) {
      this.orphans.clear();
      for (const p in index) if (!Object.hasOwn(next.index, p)) this.orphans.add(p);
    }
    const byId = new Map(assets.map((e) => [e.id, e]));
    for (const e of this.known) {
      const now = byId.get(e.id);
      if (!now) continue;
      const after = roles(now);
      for (const [k, p] of roles(e)) {
        const q = after.get(k);
        if (Object.hasOwn(next.index, p)) { if (this.renamed.delete(p)) touch(p); }
        else if (q && q !== p && Object.hasOwn(next.index, q) && this.renamed.get(p) !== q) { this.renamed.set(p, q); touch(p); }
      }
    }
    if (moved) { this.generation = gen; console.warn('[assets] the library was replaced on the host; reading files from their new places'); }
  }
}
