
import { blockPath, indexPath, type CellRow, type SetIndex } from '../prebuilt/format.ts';
import { unpackLater } from '../prebuilt/pool.ts';
import { noteArrived } from '../progress.ts';
import type { Shelf } from './tripready-stash.ts';
import { unpackAway } from './tripslim-away.ts';
import { partKey, SLIM_SET, SLIM_V, type SlimFile, type SlimHome, type SlimMeta } from './tripslim-format.ts';

type Spot = readonly [number, number, number, ...unknown[]];

export interface SlimHost {
  index: Record<string, Spot>;
  names: string[];
  sum(pack: number, off: number): string | undefined;
  read(path: string): Promise<ArrayBuffer>;
  part(path: string, at: number, len: number, sum: string, id?: string): Promise<ArrayBuffer>;
  cached(path: string): boolean;
  held(pack: number, off: number, id?: string): boolean;
  moved(): boolean;
}

interface Cell { path: string; row: CellRow; pack: number; off: number; key: string }
interface Copy { f: SlimFile; cells: Cell[]; bytes: number; flying?: { b: Promise<ArrayBuffer>; users: number } }

export const slimStats = { served: 0, bytes: 0, saved: 0, failed: 0, stale: 0 };

export class Slim {
  private host: SlimHost;
  private copies = new Map<string, Copy>();
  private homes: Record<string, SlimHome> = {};
  private cells = new Map<string, Cell>();
  private stands = new Map<string, string[]>();
  private stocking = new Set<string>();
  private opening?: Promise<void>;
  private on = false;

  constructor(host: SlimHost) { this.host = host; }

  open(texels?: (path: string, k: unknown) => void): Promise<void> {
    const at = indexPath(SLIM_SET);
    if (!Object.hasOwn(this.host.index, at)) return Promise.resolve();
    this.opening ??= this.host.read(at).then((b) => this.take(JSON.parse(new TextDecoder().decode(b)) as SetIndex)).catch((e) => console.warn('[tripslim]', e));
    return texels ? this.opening.then(() => { for (const [p, h] of Object.entries(this.homes)) texels(p, h.texels); }) : this.opening;
  }

  private take(idx: SetIndex) {
    const meta = idx.meta as SlimMeta | undefined, I = this.host.index;
    if (idx.v !== 1 || idx.set !== SLIM_SET || meta?.v !== SLIM_V) return;
    for (const k in idx.cells) {
      const row = idx.cells[k], path = blockPath(idx.blocks[row[0]]), e = I[path];
      if (e) this.cells.set(k, { path, row, pack: e[0], off: e[1] + row[1], key: `${e[0]}:${e[1] + row[1]}:${row[2]}` });
    }
    for (const [p, f] of Object.entries(meta.files ?? {})) {
      if (!Object.hasOwn(I, p)) continue;
      const [pack, off, len] = I[p], sum = this.host.sum(pack, off);
      if (sum ? `${sum}:${len}` !== f.sum : `${this.host.names[pack]}:${off}:${len}` !== f.at) { slimStats.stale++; continue; }
      const cells = Array.from({ length: f.parts }, (_, i) => this.cells.get(partKey(f, i))!);
      if (!cells.length || !cells.every(Boolean)) continue;
      this.copies.set(p, { f, cells, bytes: cells.reduce((n, c) => n + c.row[2], 0) });
      for (const c of cells) { const l = this.stands.get(c.key); if (l) l.push(p); else this.stands.set(c.key, [p]); }
    }
    this.homes = meta.homes ?? {};
    this.on = true;
  }

  private copy(p: string): Copy | undefined {
    if (!this.on || this.host.moved()) return;
    const c = this.copies.get(p);
    return c && (c.flying || !this.host.cached(p)) ? c : undefined;
  }
  private held(c: Cell) { return this.host.held(c.pack, c.off, c.row[9]); }

  read(p: string, usual: () => Promise<ArrayBuffer>, signal?: AbortSignal): Promise<ArrayBuffer> | undefined {
    const c = this.copy(p);
    if (!c) return;
    if (signal?.aborted) return Promise.reject(signal.reason);
    const f = (c.flying ??= { b: this.fetch(p, c).finally(() => { c.flying = undefined; }), users: 0 });
    f.users++;
    return f.b.then((b) => { const mine = --f.users > 0 ? b.slice(0) : b; signal?.throwIfAborted(); return mine; }, (e) => {
      if (signal?.aborted) throw signal.reason;
      if (this.copies.get(p) === c) { this.copies.delete(p); slimStats.failed++; console.warn(`[tripslim] ${p}`, e); }
      return usual();
    });
  }

  private stored(c: Cell) { const [, at, len, , , sum] = c.row; return this.host.part(c.path, at, len, sum, c.row[9]); }
  private async fetch(p: string, c: Copy) {
    const b = c.f.codec ? await unpackAway(await Promise.all(c.cells.map(async (q) => ({ codec: q.row[4], size: q.row[3], bytes: await this.stored(q) }))))
      : await unpackLater({ codec: c.cells[0].row[4], size: c.cells[0].row[3], bytes: await this.stored(c.cells[0]) });
    slimStats.served++; slimStats.bytes += c.bytes; slimStats.saved += this.host.index[p][2] - c.bytes;
    noteArrived(p);
    return b;
  }

  serves(p: string) { return !!this.copy(p); }
  size(p: string) { return this.copy(p)?.bytes; }
  spot(p: string): Spot | undefined { const c = this.copy(p); return c && [c.cells[0].pack, c.cells[0].off, c.bytes]; }
  cached(p: string) { return this.copy(p)?.cells.every((c) => this.held(c)); }
  keys(p: string) { return this.copy(p)?.cells.map((c) => c.key); }
  standsFor(key: string): readonly string[] | undefined { return this.stands.get(key); }
  parts(pack: number): [number, number, readonly string[]][] {
    const out: [number, number, readonly string[]][] = [];
    for (const c of this.cells.values()) { const l = c.pack === pack && this.stands.get(c.key); if (l) out.push([c.off, c.row[2], l]); }
    return out;
  }
  stocks(key: string) { return this.stocking.has(key) && !this.stands.get(key)?.some((p) => this.copies.get(p)?.flying); }
  get stocked() { return [...this.stocking].filter((k) => this.stocks(k)); }
  async stash(p: string) {
    await Promise.all((this.copy(p)?.cells ?? []).filter((c) => !this.held(c)).map((c) => {
      this.stocking.add(c.key);
      return this.stored(c).finally(() => this.stocking.delete(c.key));
    }));
  }
}

const slims = new WeakMap<object, Slim>();
export function serveSlim(library: object, host: SlimHost) { const s = new Slim(host); slims.set(library, s); return s; }
export const slimOf = (library: object | undefined | null) => (library ? slims.get(library) : undefined);
export const openSlim = (library: object | undefined | null, texels?: (path: string, k: unknown) => void) => slimOf(library)?.open(texels) ?? Promise.resolve();

export function slimShelf(shelf: Shelf): Shelf {
  const s = slimOf(shelf);
  if (!s) return shelf;
  void s.open();
  return {
    size: (p) => s.size(p) ?? shelf.size(p),
    cached: (p) => s.cached(p) ?? shelf.cached(p),
    spot: (p) => s.spot(p) ?? shelf.spot(p),
    ordered: (l) => { const at = (p: string) => s.spot(p) ?? shelf.spot(p) ?? [Infinity, 0]; return [...l].sort((a, b) => { const A = at(a), B = at(b); return A[0] === B[0] ? A[1] - B[1] : A[0] < B[0] ? -1 : 1; }); },
    get busy() { return shelf.busy; }, get recent() { return shelf.recent; }, get gap() { return shelf.gap; }, get unready() { return shelf.unready; },
    stash: async (l) => {
      const mine = l.filter((p) => s.serves(p));
      if (!mine.length) return shelf.stash(l);
      if (!(await shelf.stash([]))) return false;
      const [ok] = await Promise.all([shelf.stash(l.filter((p) => !mine.includes(p))), ...mine.map((p) => s.stash(p).catch(() => {}))]);
      return ok;
    },
  };
}
