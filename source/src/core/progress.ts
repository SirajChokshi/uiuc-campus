import { bodyReader } from './stall.ts';

const clamp = (f: number) => (f > 0 ? Math.min(f, 1) : 0);

export class Work {
  weight: number;
  private f = 0;
  private over = false;
  private kids: Work[] = [];
  private probe?: () => number;
  scale = 0;
  tail = 0;

  constructor(weight = 1) { this.weight = Math.max(weight, 0); }

  part(weight = 1): Work {
    const k = new Work(weight);
    this.kids.push(k);
    return k;
  }
  set(f: number) { if (!this.over) this.f = Math.max(this.f, clamp(f)); }
  follow(probe: () => number) { this.probe = probe; return this; }
  until<T extends PromiseLike<unknown>>(p: T): T {
    Promise.resolve(p).then(() => this.end(), () => this.end());
    return p;
  }
  track<T>(p: Promise<T>, weight = 1, probe?: () => number): Promise<T> {
    const k = this.part(weight);
    if (probe) k.follow(probe);
    Promise.resolve(p).then(() => k.end(), () => k.end());
    return p;
  }
  end() { this.over = true; this.f = 1; this.probe = undefined; }
  get ended() { return this.over; }
  get empty() { return !this.kids.length && !this.probe && !this.f && !this.over; }
  get size() { let n = 0; for (const k of this.kids) n += k.share; return n; }
  private get share() { return this.scale ? this.size * this.scale : this.weight; }

  fraction(): number {
    if (this.over) return 1;
    if (this.kids.length) {
      let done = 0, all = 0;
      for (const k of this.kids) { const w = k.share; all += w; done += w * k.fraction(); }
      if (all > 0) return (this.f = (done / all) * (1 - this.tail));
    }
    if (this.probe) this.f = Math.max(this.f, clamp(this.probe()));
    return this.f;
  }

  tally(): [number, number] {
    let done = 0, all = 0;
    for (const k of this.kids) { const w = k.share; all += w; done += w * k.fraction(); }
    if (!all) return [this.fraction(), 1];
    return [done, all];
  }
}

const NEARLY = 0.99;

export class Gauge {
  readonly work = new Work();
  private value = 0;
  private base = 0;
  private from = 0;
  private seen = 0;
  private total = 0;

  get over() { return this.work.ended; }
  finish() { this.work.end(); this.value = 1; }
  get known() { return this.over || !this.work.empty; }

  read(): number {
    if (this.over) return 1;
    if (this.work.empty) return this.value;
    const [done, all] = this.work.tally();
    if (all !== this.total) {
      if (this.total) { this.base = this.value; this.from = Math.min(this.seen, done); }
      this.total = all;
    }
    const span = all - this.from;
    if (span > 0 && done > this.from) this.value = Math.max(this.value, Math.min(NEARLY, this.base + (1 - this.base) * ((done - this.from) / span)));
    this.seen = done;
    return this.value;
  }
}


let calling: Work | null = null;
export const settleWork = () => calling;
export function within<T>(w: Work | null, f: () => T): T {
  const was = calling;
  calling = w;
  try { return f(); } finally { calling = was; }
}

let indoor: Gauge | null = null;
export const indoorWork = () => (indoor && !indoor.over ? indoor.work : null);
export function setIndoor(g: Gauge | null) { indoor = g; }


interface Library { size(path: string): number; received(path: string): number | null; has?(path: string): boolean; cached?(path: string): boolean }

interface Transfer { files: string[]; open: boolean }

let lib: Library | null = null;
let watchers = 0;
const transfers = new Map<string, Transfer>();
const arrived = new Set<string>();
const sources = new WeakMap<object, string[]>();

export function measureFiles(l: Library) { lib = l; arrived.clear(); }
export const fileCached = (path: string) => !!lib?.cached?.(path);
export function watchDownloads() {
  watchers++;
  let on = true;
  return () => { if (on) { on = false; watchers--; } };
}
export const watching = () => watchers > 0;

export function noteArrived(path: string) {
  if (!watchers) return;
  arrived.add(path);
  if (arrived.size > 4096) arrived.delete(arrived.values().next().value!);
}

export function beginTransfer(path: string) {
  if (!lib) return undefined;
  const t: Transfer = { files: [path], open: /\.gltf$/i.test(path) };
  transfers.set(path, t);
  return t;
}
export function endTransfer(path: string, t: Transfer | undefined) {
  if (t && transfers.get(path) === t) { transfers.delete(path); noteArrived(path); }
}

export function noteSource(key: object, path: string) {
  const l = sources.get(key);
  if (l) { if (!l.includes(path)) l.push(path); } else sources.set(key, [path]);
}
export const sourcesOf = (key: object) => sources.get(key);

function one(l: Library, path: string): [number, number] | null {
  const all = l.size(path);
  if (!all) return null;
  return [Math.min(all, l.received(path) ?? (arrived.has(path) ? all : 0)), all];
}

export function fileBytes(path: string): [number, number] | null {
  if (!lib) return null;
  const t = transfers.get(path);
  if (!t) return one(lib, path);
  let got = 0, all = 0;
  for (const f of t.files) {
    const b = f === path && !t.open && /\.gltf$/i.test(path) ? lib.size(f) : null;
    if (b !== null) { got += b; all += b; continue; }
    const q = one(lib, f);
    if (q) { got += q[0]; all += q[1]; }
  }
  if (!all) return null;
  return t.open ? [got * 0.05, all] : [got, all];
}
export function filesDone(paths: Iterable<string>) {
  let got = 0, all = 0;
  for (const p of paths) { const b = fileBytes(p); if (b) { got += b[0]; all += b[1]; } }
  return all ? got / all : 0;
}

const LARGE = 256 * 1024;

export async function readBody(r: Response, size: number, got: (bytes: number) => void): Promise<ArrayBuffer> {
  if (!watchers || size < LARGE || !r.body?.getReader) return r.arrayBuffer();
  const reader = bodyReader(r);
  let out = new Uint8Array(size), n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.byteLength > out.byteLength) { const more = new Uint8Array(Math.max(out.byteLength * 2, n + value.byteLength)); more.set(out.subarray(0, n)); out = more; }
    out.set(value, n); n += value.byteLength;
    got(n);
  }
  return n === out.byteLength ? out.buffer : out.buffer.slice(0, n);
}


type Wait = (x: number, z: number) => Promise<void>;
const learned = new WeakMap<Wait, { weight: number; scale: number }>();
const ease = (was: number | undefined, now: number) => (was === undefined ? now : was + (now - was) * 0.5);

export class SettleGauge {
  private g: Gauge | null = null;
  private runs = 0;
  private unwatch: (() => void) | null = null;
  private from = 0;

  get active() { return !!this.g; }
  get size() { return this.g ? this.g.work.size : 0; }
  get value() { return this.g ? this.g.read() : 1; }
  built() { this.from = performance.now(); }

  open(): { work: Work; close: () => void } {
    if (!this.g) { this.g = new Gauge(); this.unwatch = watchDownloads(); this.from = 0; }
    this.runs++;
    let on = true;
    return { work: this.g.work, close: () => {
      if (!on) return;
      on = false;
      if (--this.runs) return;
      this.g!.finish(); this.g = null;
      this.unwatch!(); this.unwatch = null;
    } };
  }

  wait(work: Work, f: Wait, x: number, z: number, learn = true) {
    const k = work.part(), t0 = performance.now(), was = learned.get(f);
    k.scale = was?.scale ?? 1;
    const p = within(k, () => f(x, z)), told = k.size > 0;
    const plain = told ? null : k.part(was?.weight ?? 1);
    if (told) k.tail = 0.05;
    const end = () => {
      const steps = k.size - (plain?.weight ?? 0);
      k.end();
      if (!learn) return;
      const now = performance.now(), ms = now - Math.min(now, Math.max(t0, this.from));
      learned.set(f, steps > 0 && ms > 0
        ? { weight: was?.weight ?? 1, scale: ease(was?.scale, Math.max(0.5, Math.min(4, ms / 20 / steps))) }
        : { weight: ease(was?.weight, Math.max(0.25, Math.min(40, ms / 40))), scale: was?.scale ?? 1 });
    };
    Promise.resolve(p).then(end, end);
    return p;
  }
}

let restoring: Gauge | null = null;
export const restoreProgress = (): number => (restoring && !restoring.over ? restoring.read() : 0);
export function restoringWork() { restoring?.finish(); restoring = new Gauge(); return restoring; }

export const fetched = (path: string | undefined, share = 0.8) => (path ? () => share * filesDone([path]) : undefined);
export function counted<T>(work: Work | null | undefined, list: Iterable<T | Promise<T>>, weight = 3): (T | Promise<T>)[] {
  const all = [...list];
  if (work) for (const p of all) if (p) work.track(p as Promise<T>, weight);
  return all;
}
