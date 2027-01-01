import type { Ask, Engine, Lay, Move, Opened, Reply } from './engine.ts';
import type { Files, Part, Piece } from './pack.ts';
import { lengthOf } from './pack.ts';

export interface Host {
  ask<A extends Ask>(a: A, done: (r: Reply<A>) => void): void;
  onfail?: () => void;
}

export const inProcess = (e: Engine): Host => ({ ask: (a, done) => done(e.handle(a) as never) });

export function inWorker(rate: number, make: () => Worker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })): Host | null {
  let w: Worker;
  try { w = make(); } catch { return null; }
  const open = new Map<number, (r: never) => void>();
  let next = 1, dead = false;
  const fail = () => { if (dead) return; dead = true; w.terminate(); open.clear(); host.onfail?.(); };
  const host: Host = {
    ask(a, done) {
      if (dead) return;
      const id = next++;
      open.set(id, done as (r: never) => void);
      w.postMessage({ id, rate, ask: a }, a.op === 'open' ? [a.bytes] : []);
    },
  };
  w.onmessage = (e: MessageEvent<{ id: number; out: never; error?: string }>) => {
    const done = open.get(e.data.id);
    open.delete(e.data.id);
    if (e.data.error !== undefined) { console.warn('[audio] score decoder', e.data.error); fail(); return; }
    done?.(e.data.out);
  };
  w.onerror = (e) => { e.preventDefault?.(); fail(); };
  return host;
}

export const request = <A extends Ask>(h: Host, a: A) => new Promise<Reply<A>>((ok) => h.ask(a, ok));

interface Held { got: Promise<Opened | null>; info: Opened | null; bytes: number; users: number; idle: number; done: boolean }

export interface Loaded {
  piece: Piece;
  stems: Part[];
  loop: number;
  gain: number;
  frames: Map<string, number>;
}

export const SLACK = 0.025;
const KEEP = 25;
const SPARE = 2.5e6;
export const TARGET: Record<Piece['genre'], number> = { chase: -24, drive: -25, search: -27.5, mission: -27, roam: -30, roam_night: -31 };

export class Store {
  readonly host: Host;
  readonly rate: number;
  readonly bad = new Set<string>();
  private files: Files;
  private held = new Map<string, Held>();
  private mixes = new Map<string, number>();
  private clock: () => number;
  serial = 0;

  constructor(files: Files, host: Host, rate: number, clock: () => number) { this.files = files; this.host = host; this.rate = rate; this.clock = clock; }

  get bytes() { let n = 0; for (const h of this.held.values()) n += h.bytes; return n; }

  take(p: Part): Promise<Opened | null> {
    if (this.bad.has(p.id)) return Promise.resolve(null);
    let h = this.held.get(p.id);
    if (!h) {
      const made: Held = (h = { got: Promise.resolve(null), info: null, bytes: 0, users: 0, idle: 0, done: false });
      made.got = this.fetch(p, made).then((info) => {
        made.info = info; made.done = true; if (info) this.proven = true;
        if (!info) { this.bad.add(p.id); if (this.held.get(p.id) === made) this.held.delete(p.id); }
        return info;
      });
      this.held.set(p.id, made);
    }
    h.users++;
    return h.got;
  }
  drop(id: string, now = false) {
    const h = this.held.get(id);
    if (!h || h.users <= 0) return;
    if (--h.users === 0) { h.idle = this.clock(); if (now) this.free(id, h); }
  }
  ready(id: string) { return !!this.held.get(id)?.info || this.bad.has(id); }

  private async fetch(p: Part, h: Held): Promise<Opened | null> {
    try {
      const r = await this.files.fetch(p.path);
      if (!r.ok) return null;
      const bytes = await r.arrayBuffer();
      if (bytes.byteLength < 64 || bytes.byteLength > 40e6) return null;
      h.bytes = bytes.byteLength;
      return await request(this.host, { op: 'open', file: p.id, bytes });
    } catch { return null; }
  }
  private free(id: string, h: Held) {
    this.held.delete(id);
    void h.got.then((info) => { if (info && !this.held.has(id)) this.host.ask({ op: 'close', file: id }, () => {}); });
  }

  sweep() {
    const now = this.clock();
    let spare = 0;
    const idle = [...this.held].filter(([, h]) => h.users === 0 && h.done).sort((a, b) => b[1].idle - a[1].idle);
    for (const [id, h] of idle) { spare += h.bytes; if (now - h.idle > KEEP || spare > SPARE) this.free(id, h); }
  }

  proven = false;
  usable(c: Piece) { return !this.bad.has(c.stems[0].id); }
  warm(c: Piece) { return c.stems.every((s) => this.ready(s.id)); }

  async load(c: Piece, patience = 0): Promise<Loaded | null> {
    const parts = partsOf(c);
    const pending = parts.map((p) => this.take(p));
    const loop = Math.round(lengthOf(c) * this.rate);
    const first = await pending[0];
    const give = () => { for (const p of parts) this.drop(p.id); return null; };
    if (!first) return give();
    if (Math.abs(first.frames - loop) > SLACK * this.rate) { this.reject(c.stems[0].id); return give(); }
    if (patience > 0) await Promise.race([Promise.all(pending), new Promise((ok) => setTimeout(ok, patience * 1000))]);
    else await Promise.all(pending);
    const loaded: Loaded = { piece: c, stems: [], loop, gain: 1, frames: new Map() };
    this.gather(loaded);
    let mix = c.mix ?? this.mixes.get(c.id) ?? null;
    if (mix === null && c.stems.some((p) => !this.ready(p.id))) mix = -16;
    else if (mix === null) {
      mix = await request(this.host, { op: 'measure', files: loaded.stems.filter((_, i) => !loaded.stems[i + 1]?.swap).map((s) => ({ file: s.id, trim: s.trim })), loop });
      if (mix < -60) { this.reject(c.stems[0].id); return give(); }
      if (loaded.stems.length === c.stems.length) this.mixes.set(c.id, mix);
    }
    loaded.gain = 10 ** (Math.max(-18, Math.min(12, TARGET[c.genre] - mix)) / 20);
    return loaded;
  }

  gather(l: Loaded): Part[] {
    const added: Part[] = [], c = l.piece;
    for (const p of partsOf(c)) {
      const info = this.held.get(p.id)?.info;
      if (!info || l.frames.has(p.id)) continue;
      if (p.role === 'loop') {
        if (Math.abs(info.frames - l.loop) > SLACK * this.rate) { this.reject(p.id); continue; }
        l.stems.push(p); added.push(p);
      }
      l.frames.set(p.id, info.frames);
    }
    if (added.length) l.stems.sort((a, b) => c.stems.indexOf(a) - c.stems.indexOf(b));
    return added;
  }
  settled(l: Loaded) { const c = l.piece; return Promise.all(partsOf(c).map((p) => this.held.get(p.id)?.got)); }
  unload(c: Piece) { for (const p of partsOf(c)) this.drop(p.id); }

  prepare(c: Piece) {
    if (!this.usable(c)) return;
    const h = this.held.get(c.stems[0].id);
    if (h) { for (const p of partsOf(c)) { const q = this.held.get(p.id); if (q && !q.users) q.idle = this.clock(); } return; }
    void this.load(c).then((l) => { if (l) this.unload(c); });
  }

  private reject(id: string) {
    this.bad.add(id);
    const h = this.held.get(id);
    if (h) this.free(id, h);
  }

  render(deck: number, at: number, n: number, moves: Move[], lays: Lay[], done: (ch: Float32Array[]) => void) { this.host.ask({ op: 'render', deck, at, n, moves, lays }, done); }
  end(deck: number) { this.host.ask({ op: 'end', deck }, () => {}); }
}

const partsOf = (c: Piece) => [...c.stems, ...c.intro, ...c.outro, ...c.transition];
