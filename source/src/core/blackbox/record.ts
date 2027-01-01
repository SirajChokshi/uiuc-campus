import { clean, fileOf, frames, ident } from './clean.ts';

export type Kind = 'hang' | 'died' | 'stall' | 'gpu-lost';
export type Phase = 'boot' | 'title' | 'play' | 'paused';
export type Source = 'uncaught' | 'rejection' | 'game' | 'gpu' | 'console';

export interface Env { build: string; quality: string; backend: string; gpuVendor: string; gpuArch: string; browser: string; os: string; canvas: [number, number]; dpr: number; cores: number | null; deviceGB: number | null }
export interface Activity { t: number; phase: Phase; mode: string; vehicle: string; pos: [number, number] | null; speed: number; health: number | null; wanted: number; mission: string; hour: number | null; weather: string; indoors: boolean; fps: number | null }
export interface Ev { t: number; e: string; k?: string; n?: number; c?: number }
export interface Script { ms: number; fn: string; file: string; pos: number | null; invoker: string }
export interface Slow { t: number; ms: number; drawn: boolean; module: string; moduleMs: number; scripts: Script[] }
export interface Fault { src: Source; msg: string; stack: string[]; count: number; t: number; last: number }
export interface Mem { heapMB: number | null; heapPeakMB: number | null; heapLimitMB: number | null; gpuMB: number | null; gpuPeakMB: number | null; textures: number | null; geometries: number | null; pipelines: number | null; calls: number | null }
export interface Sound { state: string; voices: number | null; errors: number | null }

export interface Snapshot {
  session: string; sessionS: number; env: Env; activity: Activity[]; events: Ev[]; frames: Slow[];
  errors: Fault[]; errorsDropped: number; gpu: { lost: { t: number; reason: string; msg: string } | null; errors: number }; mem: Mem; audio: Sound | null;
}
export interface Incident extends Snapshot { v: 1; id: string; kind: Kind; at: string; stalledMs: number | null }

export const KEEP = { activity: 6, events: 24, frames: 8, errors: 10, scripts: 3, incidents: 5 };
export const MOST_BYTES = 16000;

export class Ring<T> {
  private a: T[] = [];
  private i = 0;
  private n: number;
  constructor(n: number) { this.n = n; }
  push(v: T) { if (this.a.length < this.n) this.a.push(v); else { this.a[this.i] = v; this.i = (this.i + 1) % this.n; } return v; }
  get last(): T | undefined { return this.a.length ? this.a[(this.i + this.a.length - 1) % this.a.length] : undefined; }
  list(): T[] { return this.i ? [...this.a.slice(this.i), ...this.a.slice(0, this.i)] : this.a.slice(); }
}

export const num = (v: unknown, digits = 0): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : null);

export function newId(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export const emptyEnv = (): Env => ({ build: '', quality: '', backend: '', gpuVendor: '', gpuArch: '', browser: '', os: '', canvas: [0, 0], dpr: 1, cores: null, deviceGB: null });
export const emptyMem = (): Mem => ({ heapMB: null, heapPeakMB: null, heapLimitMB: null, gpuMB: null, gpuPeakMB: null, textures: null, geometries: null, pipelines: null, calls: null });

const core = (m: string) => m.replace(/^.*?\b(\w*Error|\w*Exception): /, '$1: ');

export class Recorder {
  readonly session = newId();
  env = emptyEnv();
  mem = emptyMem();
  audio: Sound | null = null;
  activity = new Ring<Activity>(KEEP.activity);
  events = new Ring<Ev>(KEEP.events);
  slow = new Ring<Slow>(KEEP.frames);
  errors: Fault[] = [];
  dropped = 0;
  gpu: Snapshot['gpu'] = { lost: null, errors: 0 };
  private seen = new Map<string, Fault>();
  private clock: () => number;

  constructor(clock: () => number) { this.clock = clock; }

  now() { return num(this.clock() / 1000, 1) ?? 0; }

  event(e: string, k?: unknown, n?: unknown) {
    const t = this.now(), kind = ident(k), v = num(n, 1), last = this.events.last;
    if (last && last.e === e && (last.k ?? '') === kind && t - last.t < 2) {
      last.c = (last.c ?? 1) + 1;
      if (v !== null && (last.n === undefined || v > last.n)) last.n = v;
      return;
    }
    const ev: Ev = { t, e: ident(e) };
    if (kind) ev.k = kind;
    if (v !== null) ev.n = v;
    this.events.push(ev);
  }

  error(src: Source, message: unknown, stack?: unknown): boolean {
    const t = this.now();
    const raw = `${src}|${String(message).slice(0, 300)}`;
    let f = this.seen.get(raw);
    if (f) { f.count++; f.last = t; return false; }
    const msg = clean(String(message).split('\n')[0]) || 'unknown error', st = frames(stack);
    f = this.errors.find((x) => x.msg === msg || (st.length > 0 && x.stack[0] === st[0] && core(x.msg) === core(msg)));
    if (!f) {
      if (this.errors.length >= KEEP.errors) { this.dropped++; return false; }
      this.errors.push((f = { src, msg, stack: st, count: 0, t, last: t }));
    }
    if (this.seen.size < 50) this.seen.set(raw, f);
    f.count++; f.last = t;
    return f.count === 1;
  }

  frame(ms: number, drawn: boolean, module: string, moduleMs: number): Slow {
    return this.slow.push({ t: this.now(), ms: num(ms) ?? 0, drawn, module: ident(module), moduleMs: num(moduleMs) ?? 0, scripts: [] });
  }

  snapshot(): Snapshot {
    return JSON.parse(JSON.stringify({
      session: this.session, sessionS: Math.round(this.now()), env: this.env, activity: this.activity.list(), events: this.events.list(),
      frames: this.slow.list(), errors: this.errors, errorsDropped: this.dropped, gpu: this.gpu, mem: this.mem, audio: this.audio,
    }));
  }
}

export function scripts(list: readonly { duration: number; sourceFunctionName?: string; sourceURL?: string; sourceCharPosition?: number; invoker?: string; invokerType?: string }[] = []): Script[] {
  return [...list].sort((a, b) => b.duration - a.duration).slice(0, KEEP.scripts).map((s) => {
    const inv = s.invoker ?? '';
    const invoker = /:\/\//.test(inv) ? s.invokerType ?? '' : inv.replace(/[#.[].*$/, (m) => (/^[A-Z]\w*\.on\w+$/.test(inv) ? m : ''));
    return { ms: num(s.duration) ?? 0, fn: ident(s.sourceFunctionName), file: fileOf(s.sourceURL), pos: typeof s.sourceCharPosition === 'number' && s.sourceCharPosition >= 0 ? num(s.sourceCharPosition) : null, invoker: ident(invoker) };
  });
}

const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

export function incident(s: Snapshot, kind: Kind, when: number, stalledMs: number | null): Incident {
  const at = new Date(Math.floor(when / 60000) * 60000).toISOString().replace('.000Z', 'Z');
  const i: Incident = { v: 1, id: newId(), kind, at, stalledMs: num(stalledMs), ...JSON.parse(JSON.stringify(s)) };
  const cuts: (() => boolean)[] = [
    () => i.events.length > 12 && !!i.events.shift(),
    () => i.errors.some((e) => e.stack.length > 3) && (i.errors.forEach((e) => (e.stack.length = Math.min(3, e.stack.length))), true),
    () => i.activity.length > 2 && !!i.activity.shift(),
    () => i.frames.length > 3 && !!i.frames.shift(),
    () => i.errors.length > 4 && !!i.errors.pop() && ++i.errorsDropped > 0,
    () => i.events.length > 0 && !!i.events.shift(),
    () => i.errors.some((e) => e.stack.length) && (i.errors.forEach((e) => (e.stack = [])), true),
  ];
  for (const cut of cuts) while (bytes(i) > MOST_BYTES && cut());
  return i;
}
