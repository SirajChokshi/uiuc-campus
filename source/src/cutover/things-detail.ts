
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import type { Any } from './api.ts';
import { tripClear } from './ldqtnet-hold.ts';
import { unpack } from './things-codec.ts';

const KEEP_BODY = 350_000, KEEP_FACES = 250_000, SLICE = 400_000;

export interface Cell {
  i: number; j: number; at: number; len: number; more: number;
  ids: string[]; box: number[];
  bytes?: Uint8Array; body?: Any; faces?: Any;
  made: Any; seen: Any;
}

type Fetch = (from: number, to: number) => Promise<{ buf: ArrayBuffer; whole: boolean }>;

export class Detail {
  readonly size: number;
  readonly cells: Cell[];
  readonly stats = { fetched: 0, reads: 0, unpacked: 0, ms: 0, worstMs: 0, late: 0 };
  private grid = new Map<number, Cell>();
  private owner = new Map<string, [Cell, number]>();
  private reach = new Map<number, Cell[]>();
  private get: Fetch;
  private total: number;
  private bodies: Cell[] = [];
  private walls: Cell[] = [];
  private jobs = new Map<Cell, Promise<void>>();
  private filling = false;

  constructor(size: number, rows: number[][], boot: Any[], total: number, get: Fetch) {
    this.size = size; this.total = total; this.get = get;
    this.cells = rows.map(([i, j, at, len, more], n) => ({ i, j, at, len, more, ids: boot[n].ids, box: boot[n].box, made: null, seen: null }));
    for (const c of this.cells) {
      this.grid.set(this.key(c.i, c.j), c);
      c.ids.forEach((id, n) => this.owner.set(id, [c, n]));
      if (c.ids.length) this.over(c.box[0], c.box[1], c.box[2], c.box[3], (k) => { const l = this.reach.get(k); if (l) l.push(c); else this.reach.set(k, [c]); });
    }
  }

  private key(i: number, j: number) { return (i + 4096) * 8192 + j + 4096; }
  private over(x0: number, z0: number, x1: number, z1: number, f: (k: number) => void) {
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) f(this.key(i, j));
  }

  covers(x: number, z: number) { return this.grid.has(this.key(Math.floor(x / this.size), Math.floor(z / this.size))); }
  knows(id: string) { return this.owner.has(id); }

  around(x: number, z: number, r: number) {
    const out: Cell[] = [];
    this.over(x - r, z - r, x + r, z + r, (k) => { const c = this.grid.get(k); if (c?.len) out.push(c); });
    return out;
  }

  under(x: number, z: number): readonly Cell[] { return this.reach.get(this.key(Math.floor(x / this.size), Math.floor(z / this.size))) ?? NONE; }

  of(id: string) { return this.owner.get(id); }

  private read(b: Uint8Array) {
    const t = performance.now(), v = unpack(gunzipSync(b)), ms = performance.now() - t;
    this.stats.unpacked++; this.stats.ms += ms;
    if (ms > this.stats.worstMs) this.stats.worstMs = ms;
    return v;
  }

  private keep(list: Cell[], c: Cell, most: number, size: (c: Cell) => number, drop: (c: Cell) => void) {
    const i = list.indexOf(c);
    if (i === list.length - 1 && i >= 0) return;
    if (i >= 0) list.splice(i, 1);
    list.push(c);
    if (i >= 0) return;
    let held = 0;
    for (const o of list) held += size(o);
    while (held > most && list.length > 1) { const o = list.shift()!; held -= size(o); drop(o); }
  }

  body(c: Cell): Any {
    if (!c.bytes) { if (c.len) this.stats.late++; return undefined; }
    this.keep(this.bodies, c, KEEP_BODY, (o) => o.len, dropBody);
    return (c.body ??= this.read(c.bytes.subarray(0, c.len)));
  }

  faces(c: Cell): Any {
    if (!c.bytes || !c.more) { if (c.more) this.stats.late++; return undefined; }
    this.keep(this.walls, c, KEEP_FACES, (o) => o.more, dropFaces);
    return (c.faces ??= this.read(c.bytes.subarray(c.len)));
  }

  private warming = false;
  async warm(x: number, z: number, r: number, inflate: (b: Uint8Array) => Promise<Any>, most = 1) {
    if (this.warming && most === 1) return;
    this.warming = true;
    try {
      const near = this.around(x, z, r).filter((o) => o.bytes);
      for (const c of near) if (!c.body && most-- > 0) { const v = await inflate(c.bytes!.subarray(0, c.len)); if (!c.body) { this.keep(this.bodies, c, KEEP_BODY, (o) => o.len, dropBody); c.body = v; } }
      for (const c of near) if (c.more && !c.faces && most-- > 0) { const v = await inflate(c.bytes!.subarray(c.len)); if (!c.faces) { this.keep(this.walls, c, KEEP_FACES, (o) => o.more, dropFaces); c.faces = v; } }
    } catch (e) { console.warn('[things] detail unreadable', e); } finally { this.warming = false; }
  }

  private put(list: Cell[], from: number, buf: ArrayBuffer) {
    const all = new Uint8Array(buf);
    for (const c of list) c.bytes ??= all.subarray(c.at - from, c.at - from + c.len + c.more);
  }

  private fetch(list: Cell[]): Promise<void> {
    const want = list.filter((c) => c.len && !c.bytes && !this.jobs.has(c));
    if (want.length) {
      const from = Math.min(...want.map((c) => c.at)), to = Math.max(...want.map((c) => c.at + c.len + c.more));
      const span = this.cells.filter((c) => c.len && c.at >= from && c.at < to);
      const job = this.get(from, to).then(({ buf, whole }) => {
        this.stats.reads++; this.stats.fetched += buf.byteLength;
        if (whole) this.put(this.cells.filter((c) => c.len), 0, buf); else this.put(span, from, buf);
      }).catch((e) => console.warn('[things] detail unavailable', e)).finally(() => { for (const c of span) this.jobs.delete(c); });
      for (const c of span) if (!this.jobs.has(c)) this.jobs.set(c, job);
    }
    return Promise.all(list.map((c) => this.jobs.get(c))).then(() => {});
  }

  private gap(c: Cell, x: number, z: number) {
    const s = this.size;
    return Math.hypot(Math.max(c.i * s - x, 0, x - (c.i + 1) * s), Math.max(c.j * s - z, 0, z - (c.j + 1) * s));
  }

  async load(x: number, z: number, r: number) {
    const want = this.cells.filter((c) => c.len && !c.bytes && this.gap(c, x, z) <= r).sort((a, b) => a.at - b.at);
    const runs: Cell[][] = [];
    for (const c of want) {
      const run = runs[runs.length - 1], e = run?.[run.length - 1];
      if (e && c.at - (e.at + e.len + e.more) < 100_000) run.push(c); else runs.push([c]);
    }
    await Promise.all(runs.map((l) => this.fetch(l)));
  }

  async fill(x: number, z: number) {
    if (this.filling || !this.total) return;
    this.filling = true;
    for (;;) {
      await tripClear();
      let best: Cell | undefined, d = Infinity;
      for (const c of this.cells) if (c.len && !c.bytes && !this.jobs.has(c)) { const g = this.gap(c, x, z); if (g < d) { d = g; best = c; } }
      if (!best) return;
      const run = [best];
      let n = best.len + best.more;
      const k0 = this.cells.indexOf(best);
      for (const way of [1, -1]) for (let k = k0 + way; k >= 0 && k < this.cells.length && n < SLICE; k += way) {
        const c = this.cells[k];
        if (!c.len) continue;
        if (c.bytes || this.jobs.has(c)) break;
        run.push(c); n += c.len + c.more;
      }
      await this.fetch(run);
      if (!best.bytes) return;
    }
  }
}

const NONE: readonly Cell[] = [];
const dropBody = (o: Cell) => { o.body = undefined; o.made = null; };
const dropFaces = (o: Cell) => { o.faces = undefined; o.seen = null; };
