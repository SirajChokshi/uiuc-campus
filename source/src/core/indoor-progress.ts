

import type { AssetEntry } from './assets.ts';
import { Work, filesDone, indoorWork } from './progress.ts';

const fileOf = (e: AssetEntry, lod = 0) => e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;

const PLANS = {
  enter: { layout: 12, plan: 12, models: 46, surfaces: 6, outside: 120, build: 14, arrive: 10 },
  floor: { plan: 12, models: 50, surfaces: 6, build: 24, arrive: 8 },
  hero: { load: 80, parts: 10, upgrade: 12, arrive: 8 },
  hop: { parts: 80, arrive: 10 },
  walkIn: { load: 80, arrive: 10 },
  step: { arrive: 1 },
  home: { furniture: 25, layout: 6, inner: 90, outside: 60, arrive: 10 },
  estate: { inner: 10, load: 65, arrive: 15 },
  batch: { items: 1 },
  pieces: { model: 55, items: 45 },
  model: { model: 50, surfaces: 10, lightmaps: 25, furniture: 15 },
  part: { model: 50, build: 50 },
  upgrade: { prepare: 45, build: 40, upload: 15 },
  homestead: { model: 60, lightmaps: 28, collider: 12 },
};
export type Kind = keyof typeof PLANS;
type Names<T> = T extends unknown ? keyof T & string : never;
export type Stage = Names<(typeof PLANS)[Kind]>;
type Name<K extends Kind> = Names<(typeof PLANS)[K]>;
type Skip = Partial<Record<Stage, unknown>>;

const BESIDE = 'outside';
const INNER = 'inner';
const WHOLE = 100;
const OPTIONAL = new Set(['hero.upgrade', 'walkIn.load', 'home.furniture', 'estate.load']);

type Maybe<T> = T | null | undefined;
type Source = string | AssetEntry | readonly (string | null | undefined)[] | null | undefined;
interface World { chunks?: { settleProgress?: number; settling?: boolean; settleSize?: number } }

const jobs = new WeakMap<object, Steps<Kind>>();
const trips = new WeakMap<Work, Steps<Kind>>();
let basket: Work | null = null;
let hosting: Steps<Kind> | null = null;

const thenable = (p: unknown): p is Promise<unknown> => typeof (p as PromiseLike<unknown> | null | undefined)?.then === 'function';
const after = (p: PromiseLike<unknown>, f: () => void) => { Promise.resolve(p).then(f, f); };

function pathsOf(src: Source, lod: number): string[] {
  if (!src) return [];
  if (typeof src === 'string') return [src];
  if (Array.isArray(src)) return src.filter((s): s is string => typeof s === 'string' && !!s);
  const f = fileOf(src as AssetEntry, lod);
  return f ? [f] : [];
}
const jobFor = (key: unknown) => { const j = key ? jobs.get(key as object) : undefined; return j?.live ? j : undefined; };
function toward(job: Steps<Kind>) {
  const from = Math.min(job.work.fraction(), 0.95);
  return () => ((job.lost ?? job.work.fraction()) - from) / (1 - from);
}
function count<T>(w: Work | undefined, p: T, src?: Source, lod = 0, weight = 1, needed = false): T {
  if (!w || w.ended || !thenable(p)) return p;
  const job = jobFor(p);
  if (job) { w.track(p, weight, toward(job)); return p; }
  const paths = pathsOf(src, lod), probe = paths.length ? () => 0.8 * filesDone(paths) : undefined;
  if (!needed) { w.track(p, weight, probe); return p; }
  const k = w.part(weight);
  if (probe) k.follow(probe);
  Promise.resolve(p).then((v) => { if (v) k.end(); }, () => {});
  return p;
}

export class Steps<K extends Kind = Kind> {
  readonly kind: K;
  readonly work: Work;
  world: World | null = null;
  root: Work | null = null;
  outer: Steps<Kind> | null = null;
  private plan: Record<string, number>;
  private names: string[];
  private stages = new Map<string, Work>();
  private nested = new Map<string, Work>();
  private now = 0;
  lost: number | null = null;

  constructor(kind: K, work: Work | null, skip: Skip = {}) {
    this.kind = kind; this.work = work ?? new Work();
    this.plan = PLANS[kind]; this.names = work ? Object.keys(this.plan) : [];
    if (!work) this.work.end();
    for (const n of this.names) this.stages.set(n, this.work.part(n === BESIDE || skip[n as Stage] ? 0 : this.plan[n]));
  }

  get live(): boolean { return !this.work.ended && !this.root?.ended && (!this.outer || this.outer.expects(INNER)); }
  expects(k: Stage) { const w = this.stages.get(k); return !!w && !w.ended && this.live; }
  private enter(k: string) {
    const w = this.stages.get(k);
    if (!w || k === BESIDE) return w;
    const i = this.names.indexOf(k);
    for (; this.now < i; this.now++) if (this.names[this.now] !== BESIDE) this.stages.get(this.names[this.now])!.end();
    return w;
  }

  on<T>(k: Name<K>, p: T): T {
    const w = this.enter(k);
    if (!w) return p;
    if (!thenable(p)) { if (!w.ended && !w.fraction()) w.weight = 0; w.end(); return p; }
    const job = jobFor(p);
    if (!job && !w.ended && OPTIONAL.has(`${this.kind}.${k}`)) { w.weight = 0; w.end(); return p; }
    if (job && !w.size) w.follow(toward(job));
    Promise.resolve(p).then(() => w.end(), () => { if (this.kind !== 'hero') w.end(); });
    return p;
  }
  item<T>(k: Name<K>, p: T, src?: Source, lod = 0, weight = 1): T { return this.work.ended ? p : count(this.enter(k), p, src, lod, weight); }
  need<T>(k: Name<K>, p: T, src?: Source, lod = 0, weight = 1): T { return this.work.ended ? p : count(this.enter(k), p, src, lod, weight, true); }
  within<J extends Kind>(k: string, kind: J, skip?: Skip): Steps<J> {
    const w = this.enter(k);
    if (!w) return IDLE;
    const old = this.nested.get(k), c = w.part(1);
    if (old) old.weight = 0;
    this.nested.set(k, c);
    return new Steps(kind, c, skip);
  }

  gather<T>(k: Name<K>, f: () => T): T {
    const w = this.stages.get(k), was = basket;
    if (!w) return f();
    basket = w;
    try { return f(); } finally { basket = was; }
  }
  host<T>(f: () => T): T {
    const w = this.live ? this.enter(INNER) : undefined;
    if (!w) return f();
    const me = (hosting = this as Steps<Kind>);
    const out = () => { if (hosting === me) hosting = null; w.end(); };
    try { const p = f(); if (thenable(p)) after(p, out); else out(); return p; } catch (e) { out(); throw e; }
  }
  room() { return this.stages.get(INNER)!.part(WHOLE); }

  move<T>(k: Name<K>, go: () => T): T {
    const w = this.enter(k);
    if (!w || !this.world || w.ended) return go();
    const p = go(), chunks = this.world.chunks;
    if (!thenable(p)) { w.end(); return p; }
    w.weight = this.plan[k];
    const much = k === 'arrive' ? chunks?.settleSize ?? 0 : 0;
    if (much > w.weight) w.weight = Math.min(much, Math.max(w.weight, 4 * (this.work.size - w.weight)));
    w.follow(() => (chunks?.settling === false ? 0 : chunks?.settleProgress ?? 0));
    after(p, () => { if (k === 'arrive') this.work.end(); else w.end(); });
    return p;
  }
  drop() { this.work.weight *= this.work.fraction(); this.work.end(); }

  as(key: object) { if (this.live) jobs.set(key, this as Steps<Kind>); }
  own<T extends Promise<unknown>>(p: T): T {
    jobs.set(p, this as Steps<Kind>);
    const froze = () => { this.lost = this.work.fraction(); this.work.end(); };
    Promise.resolve(p).then(() => this.work.end(), froze);
    return p;
  }
}
const IDLE = new Steps<any>('step', null);


export function trip<K extends Kind>(ctx: World, kind: K, skip?: Skip): Steps<K> {
  const root = indoorWork();
  if (!root) return IDLE;
  const outer = hosting?.root === root && hosting.live ? hosting : null;
  const prev = current(root);
  if (prev?.live && prev.outer === outer) prev.drop();
  const t = new Steps(kind, outer ? outer.room() : root.part(WHOLE), skip);
  t.world = ctx; t.root = root; t.outer = outer;
  trips.set(root, t as Steps<Kind>);
  return t;
}
function current(root: Maybe<Work>) {
  let t = root ? trips.get(root) : undefined;
  while (t?.outer && !t.outer.expects(INNER)) t = t.outer;
  return t ?? (IDLE as Steps<Kind>);
}

export function waits<T>(k: Stage, p: T, ctx?: World, or?: Kind): T {
  const root = indoorWork();
  if (!root) return p;
  let t = current(root);
  if (!t.expects(k) && ctx && or) t = trip(ctx, or);
  return t.on(k, p);
}
export function gather<T>(k: Stage, f: () => T): T { return indoorWork() ? current(indoorWork()).gather(k, f) : f(); }
export const alongside = <T>(go: () => T): T => current(indoorWork()).move(BESIDE, go);
export function arrive<T>(ctx: World, go: () => T): T {
  const root = indoorWork();
  if (!root) return go();
  let t = current(root);
  const hosted = hosting?.root === root;
  if (hosted ? t === hosting || !t.expects('arrive') : t === IDLE) t = trip(ctx, 'step');
  else if (!t.expects('arrive')) return go();
  return t.move('arrive', go);
}
export const counted = <T>(p: T, src?: Source): T => (basket ? count(basket, p, src) : p);
export const gathering = () => !!basket;


export function job<K extends Kind, T extends Promise<unknown>>(kind: K, f: (steps: Steps<K>) => T, keys: object[] = [], skip?: Skip): T {
  const j = new Steps(kind, new Work(), skip);
  for (const key of keys) j.as(key);
  return j.own(f(j));
}
export const inner = <K extends Kind>(owner: object, k: Stage, kind: K, skip?: Skip): Steps<K> => jobFor(owner)?.within(k, kind, skip) ?? IDLE;
export const jobOf = <K extends Kind>(key: object) => (jobFor(key) ?? IDLE) as Steps<K>;
export function alias<T>(from: Maybe<object>, to: T): T {
  if (to) jobFor(from)?.as(to as object);
  return to;
}
