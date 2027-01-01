
import { afterHurry, hurries, hurryBusy, runHurried } from '../seamless/tripload-decode.ts';
import { STALL, bounded } from '../stall.ts';

export const DECODE_FIRST = 1;

export class DecodePriority {
  value: number;
  constructor(value = DECODE_FIRST) { this.value = value; }
}
export type Priority = number | DecodePriority;

export interface DecodeModel { id: string; lod: number; category: string; path: string }
type Policy = (model: DecodeModel) => number | undefined;

const valueOf = (p: Priority) => { const v = typeof p === 'number' ? p : p.value; return Number.isNaN(v) ? 0 : v; };
const higher = (a: number | undefined, b: number | undefined) => (b === undefined || Number.isNaN(b) ? a : a === undefined || b > a ? b : a);

const claims = new Map<string, { lod: number; p: Priority }[]>();
let policy: Policy | null = null;
let scope: Priority | undefined;

export function prioritizeDecodes(id: string, lod: number, priority: Priority = DECODE_FIRST): () => void {
  const c = { lod, p: priority };
  let l = claims.get(id);
  if (!l) claims.set(id, (l = []));
  l.push(c);
  return () => {
    const now = claims.get(id), i = now ? now.indexOf(c) : -1;
    if (i < 0) return;
    now!.splice(i, 1);
    if (!now!.length) claims.delete(id);
  };
}

export function withDecodePriority<T>(priority: Priority, start: () => T): T {
  const was = scope;
  scope = priority;
  try { return start(); } finally { scope = was; }
}

export function orderDecodes(p: Policy): () => void {
  policy = p;
  return () => { if (policy === p) policy = null; };
}

const active = new Set<Decodes>();
const wide = new Set<{ more: number; from: number }>();
export function widenDecodes(more: number, from: number): () => void {
  const w = { more, from };
  wide.add(w);
  for (const q of active) q.spill();
  return () => { wide.delete(w); };
}
export function decodeBacklog() {
  let running = 0, waiting = 0;
  for (const q of active) { running += q.running; waiting += q.waiting; }
  return { running, waiting };
}


export type Gate = <T>(f: () => Promise<T>) => Promise<T>;
type Read = (signal?: AbortSignal) => Promise<Blob>;
type Entry = { id: string; category: string; path: string; lods?: { level: number; path?: string }[] };
type Cached = { open: boolean; stop: AbortController; textures: unknown[]; file?: unknown };
type Hold = { load: { signal: AbortSignal }; late?: boolean };

const fileOf = (e: Entry, lod: number) => e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;

interface Load {
  model: DecodeModel; entry: Entry; hold: Hold | null; asked: Priority[]; late: boolean; over: boolean;
  round: number; own?: number; ruled?: number;
}
interface Image { loads: Load[]; cached?: Cached; late: boolean }
const blobs = new WeakMap<object, Image>();
let now: { img: Image; later: boolean } | null = null;
function within<T>(img: Image, later: boolean, f: () => T): T {
  const was = now;
  now = { img, later };
  try { return f(); } finally { now = was; }
}
export function laterGate(gate: Gate, b: Blob): Gate {
  const img = blobs.get(b);
  return img ? (f) => within(img, true, () => gate(f)) : gate;
}
interface Job { img: Image | null; own: Priority | undefined; again: boolean; go: (raised: boolean) => void; off?: () => void }

const ended = (l: Load) => l.over || !!l.hold?.load.signal.aborted;

const TURN = 4;

export class Decodes {
  readonly gate: Gate;
  running = 0;
  private n: number;
  private raised = 0;
  private turns = 0;
  private round = 0;
  private line: Job[] = [];
  private loads = new WeakMap<object, Load>();
  private images = new WeakMap<object, Image>();
  private starting: Load | null = null;
  private made: { img: Image; signal: AbortSignal } | null = null;

  private outer: () => Gate;

  constructor(n: number, outer: () => Gate = () => this.gate) {
    this.n = n; this.outer = outer;
    this.gate = (f) => {
      if (!now) return this.run(f, null, false, false);
      const { img, later } = now;
      now = null;
      try { return this.run(f, img, later && (!img.cached || img.cached.textures.length > 0), !later); } finally { now = { img, later }; }
    };
  }
  get waiting() { return this.line.length; }

  private load(e: Entry, lod: number, path: string, hold: Hold | null): Load {
    return { model: { id: e.id, lod, category: e.category, path }, entry: e, hold, asked: [], late: !!hold?.late, over: false, round: 0 };
  }
  begin(e: Entry, lod: number, path: string, hold: Hold) { this.loads.set(hold, this.load(e, lod, path, hold)); }
  owned<T>(e: Entry, lod: number, path: string, start: () => T): T {
    const l = (this.starting = this.load(e, lod, path, null));
    if (scope !== undefined) l.asked.push(scope);
    try { return start(); } finally { this.starting = null; }
  }
  loader(hold: Hold | null): object | null { return (hold ? this.loads.get(hold) : this.starting) ?? null; }
  join(hold: Hold) {
    const l = this.loads.get(hold);
    if (l && scope !== undefined && !l.asked.includes(scope)) l.asked.push(scope);
  }
  end(hold: Hold | undefined) { const l = hold && this.loads.get(hold); if (l) l.over = true; }

  read(load: object | null, read: Read, signal?: AbortSignal): Promise<Blob> {
    const l = load as Load | null, img: Image = { loads: l ? [l] : [], late: !!l?.late };
    const got = read(signal).then((b) => { blobs.set(b, img); return b; });
    if (signal) this.made = { img, signal };
    return got;
  }
  share(load: object | null, cached: Cached) {
    const made = this.made, l = load as Load | null;
    this.made = null;
    if (made?.signal === cached.stop.signal) { made.img.cached = cached; this.images.set(cached, made.img); return; }
    const img = this.images.get(cached);
    if (img && l && !img.loads.includes(l)) img.loads.push(l);
  }
  first(b: Blob): Gate {
    const img = blobs.get(b);
    return img ? (f) => within(img, false, () => this.outer()(f)) : this.outer();
  }

  private rank(j: Job): number {
    let own = j.own === undefined ? undefined : valueOf(j.own), ruled: number | undefined;
    const img = j.img;
    if (img) {
      if (img.loads.length > 1 && img.loads.some(ended)) { const live = img.loads.filter((l) => !ended(l)); img.loads = live.length ? live : img.loads.slice(-1); }
      for (const l of img.loads) {
        if (l.round !== this.round) {
          l.round = this.round; l.own = l.ruled = undefined;
          for (const p of l.asked) l.own = higher(l.own, valueOf(p));
          const c = claims.size ? claims.get(l.model.id) : undefined;
          if (c) for (const { lod, p } of c) if (lod === l.model.lod || fileOf(l.entry, lod) === l.model.path) l.own = higher(l.own, valueOf(p));
          if (l.own === undefined && policy) try { l.ruled = policy(l.model); } catch (err) { policy = null; console.warn('[decodes] ordering policy failed', err); }
        }
        own = higher(own, l.own); ruled = higher(ruled, l.ruled);
      }
      if (j.again && img.late && img.cached?.file) own = higher(own, DECODE_FIRST);
    }
    return own ?? ruled ?? 0;
  }

  private next(): Job | undefined {
    const line = this.line;
    if (!line.length) return;
    this.round++;
    let at = 0, top = -Infinity;
    if (++this.turns % TURN === 0) top = this.rank(line[0]);
    else {
      let low = -1, lowRank = -Infinity;
      for (let i = 0; i < line.length; i++) {
        const r = this.rank(line[i]);
        if (r > top) { top = r; at = i; }
        if (r <= 0 && r > lowRank) { lowRank = r; low = i; }
      }
      if (top > 0 && low >= 0 && this.raised >= this.n / 2) { at = low; top = lowRank; }
    }
    const j = line.splice(at, 1)[0];
    j.off?.();
    j.go(top > 0);
    return j;
  }

  spill() {
    if (!wide.size || !this.line.length || this.running < this.n) return;
    let more = 0, from = Infinity;
    for (const w of wide) { more = Math.max(more, w.more); from = Math.min(from, w.from); }
    this.round++;
    for (let i = 0; i < this.line.length && this.running < this.n + more;) {
      const j = this.line[i];
      if (this.rank(j) < from) { i++; continue; }
      this.line.splice(i, 1);
      j.off?.(); this.running++; j.go(true);
    }
  }

  private async run<T>(f: () => Promise<T>, img: Image | null, again: boolean, drop = false): Promise<T> {
    if (img && img.loads.some((l) => hurries(l.model.path))) return runHurried(() => bounded(f(), STALL.image, 'image decode', (v) => (v as { close?: () => void } | null)?.close?.()));
    if (this.running >= 2 && hurryBusy()) await afterHurry();
    const own = again || !img ? scope : undefined;
    let raised: boolean;
    if (this.running < this.n) {
      this.running++; active.add(this); this.round++;
      raised = (!!img || own !== undefined) && this.rank({ img, own, again, go: () => {} }) > 0;
    } else {
      const stop = drop ? img?.cached?.stop.signal : undefined;
      stop?.throwIfAborted();
      raised = await new Promise<boolean>((go, no) => {
        const j: Job = { img, own, again, go };
        if (stop) {
          const quit = () => { const i = this.line.indexOf(j); if (i >= 0) { this.line.splice(i, 1); no(stop.reason); } };
          stop.addEventListener('abort', quit, { once: true });
          j.off = () => stop.removeEventListener('abort', quit);
        }
        this.line.push(j);
        if (wide.size) this.spill();
      });
    }
    if (raised) this.raised++;
    try { return await bounded(f(), STALL.image, 'image decode', (v) => (v as { close?: () => void } | null)?.close?.()); } finally {
      if (raised) this.raised--;
      if (this.running > this.n) { this.running--; this.spill(); }
      else if (!this.next()) { this.running--; this.turns = 0; if (!this.running) active.delete(this); }
    }
  }
}
