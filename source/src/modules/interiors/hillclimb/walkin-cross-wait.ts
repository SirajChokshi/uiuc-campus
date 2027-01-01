
import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { texelsHeld } from '../../../core/hifi.ts';
import { jobOf } from '../../../core/indoor-progress.ts';
import { fileBytes, watchDownloads, type Work } from '../../../core/progress.ts';
import { signedOut } from '../../../core/signin.ts';
import type { Ctx } from '../../../core/types.ts';
import { Packing } from '../hero-blocks.ts';
import { fileOf } from '../hero-lease.ts';
import type { Open } from './walkin-api.ts';
import { firstShare } from './walkin-cross-parts.ts';
import { loadOf } from './walkin-survey.ts';
import { costOf } from './walkin-survey-doors.ts';

export const LONG = 3.5;
export const MOST = 5;
export const FAIR = 2;
export const HELD = 4;
export const GRACE = 2.5;
export const BEGIN = 0.8;

 
const READ = 0.2, READ_PER = 2.3;
const AFTER = 0.3;
const IDLE = 1.6;
const RATE = 70, LAG = 0.3;
const TRUST = 2;
const PACKING = 4;
const MID = 0.2, TAIL = 0.2;
const PIECE = 3.3;
const NET = 8;

export interface Size { load: number; texels: number; mb: number }

export interface Track {
  start: number; size: Size;
  got: number; mb: number; from?: number; fromGot?: number; moved?: number;
  fetched?: number; model?: number; early?: number; pack?: number; packed?: number; end?: number;
  all: number; left: number;
  pre?: number; preFrom?: number;
  hurried?: boolean;
}

export class Speeds {
  slow = 1;
  rate = RATE;
  net = NET;
  share = 1;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (was: number, now: number, k = 0.35) => was * (now / was) ** k;

export const track = (start: number, size: Size): Track => ({ start, size, got: 0, mb: 0, all: 0, left: 0 });

const reading = (s: Size) => READ + READ_PER * s.load;
const rest = (e: number, s: number) => Math.max(e - s, Math.min(1, 0.2 * e + 0.2 * Math.max(0, s - e)));

export function fetched(T: Track, t: number, got: number, mb: number) {
  if (T.fetched !== undefined || mb < 0.2) return;
  if (T.from === undefined) { T.from = T.moved = t; T.fromGot = T.got = got; }
  if (got > T.got + 0.01) { T.got = got; T.moved = t; }
  T.mb = mb;
  if (got >= mb * 0.98 || (T.got > T.fromGot! && t - T.moved! > 0.8)) T.fetched = T.moved;
}

function netOf(T: Track, t: number) {
  if (T.from === undefined) return null;
  const s = (T.fetched ?? t) - T.from, b = T.got - (T.fromGot ?? 0);
  return s >= 0.25 && b > 0.3 ? b / s : null;
}

const owed = (texels: number, S: Speeds) => (texels > 1 ? Math.min(PACKING, texels / S.rate) : 0);

function packing(T: Track, t: number, S: Speeds) {
  const pre = Math.min(T.pre ?? 0, T.all), back = T.all - T.left, done = Math.max(0, back - pre), left = T.all - pre - done;
  if (left <= 0.01) return 0;
  const s = t - (T.early ?? T.pack ?? t), run = Math.max(0, s - LAG);
  const rate = (done + S.rate * TRUST) / (run + TRUST);
  const ahead = Math.min(left * 0.5, Math.max(0, run * rate - done) * 0.5, 12);
  return Math.max(0, LAG - s) + (left - ahead) / rate;
}

export function estimate(T: Track, t: number, S: Speeds): number {
  if (T.end !== undefined) return 0;
  if (T.packed !== undefined) return rest(TAIL, t - T.packed);
  if (T.pack !== undefined) return Math.min(Math.max(0, PACKING - (t - T.pack)), packing(T, t, S)) + TAIL;
  const texels = T.size.texels * S.share, after = (AFTER + MID) * S.slow, read = reading(T.size) * S.slow;
  if (T.early !== undefined) {
    const more = owed(texels - Math.max(T.all, T.pre ?? 0), S);
    return Math.min(PACKING + after, Math.max(rest(after, t - T.early), packing(T, t, S) + more)) + TAIL;
  }
  const beside = (before: number) => {
    const pre = (T.pre ?? 0) + (T.preFrom !== undefined ? before * S.rate * 0.5 : 0);
    return Math.max(after, texels > 1 ? LAG * (T.pre ? 0 : 1) + owed(texels - pre, S) : 0) + TAIL;
  };
  if (T.model !== undefined) return beside(0) - Math.min(t - T.model, after * 0.8);
  if (T.fetched !== undefined) { const r = rest(read, t - T.fetched); return r + beside(r); }
  const s = t - T.start;
  if (T.from !== undefined) {
    const net = netOf(T, t);
    const r = (net !== null ? (T.mb - T.got) / ((T.got - T.fromGot! + S.net * 0.5) / (t - T.from + 0.5)) : rest(T.size.mb / S.net, s)) + read;
    return r + beside(r);
  }
  const r = rest(read + Math.min(1, T.size.mb / S.net), s);
  return r + beside(r);
}

export function learn(T: Track, S: Speeds) {
  const read = T.early ?? T.pack;
  if (read === undefined || T.end === undefined) return;
  const net = netOf(T, T.end);
  if (net !== null) S.net = clamp(ease(S.net, clamp(net, 0.5, 100), 0.5), 0.5, 100);
  const k = T.hurried ? 0.3 : 0.15, idle = T.hurried ? 1 : IDLE;
  S.slow = clamp(ease(S.slow, clamp((read - (T.fetched ?? T.start)) / reading(T.size) / (T.hurried ? 1 : 1.3), 0.25, 4), k), 0.4, 3);
  if (T.size.texels > 5) S.share = clamp(S.share + (Math.min(1.5, T.all / T.size.texels) - S.share) * 0.35, 0, 1.5);
  const done = T.all - T.left;
  if (T.packed !== undefined && done > 10 && T.pack !== undefined && T.packed - T.pack > 0.1) S.rate = clamp(ease(S.rate, clamp((done / Math.max(0.2, T.packed - (T.preFrom ?? read) - LAG)) * idle, 8, 400), k), 10, 300);
}


type Job = { img?: { width: number; height: number }; done: Promise<void> };
type Fore = { file?: { width: number; height: number }; levels?: Promise<unknown> };
type Packer = { early(...a: unknown[]): void; model(...a: unknown[]): void; finish(meshes: readonly THREE.Object3D[]): Promise<void>; jobs?: Set<Job>;
  foresee?(...a: unknown[]): void; arrived?(...a: unknown[]): void; fores?: Map<number, Fore> };
type Loader = { start?: () => Promise<unknown>; job: unknown; e?: AssetEntry };
interface Live { T: Track; id: string; job: WeakRef<object>; file?: string; stages?: Work[]; seen: Set<Job>; off?: () => void; p?: Packer; fores?: Set<Fore>; split?: boolean }

const speeds = new Speeds();
const lives = new Map<string, Live>();
const packers = new WeakMap<object, Live>();
const now = () => performance.now() / 1000;
let watching = false;

function sizeOf(ctx: Ctx, h: Open): Size {
  const e = h.e, c = costOf(ctx, h.spec), q = ctx.config.quality, fine = q === 'high' || q === 'ultra';
  const lods = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level), l = fine ? lods[0] : lods.at(-1);
  const cap = l?.path ? ctx.assets?.capOf?.(e, l.path) ?? 0 : 0;
  const own = (l ? texelsHeld(l, cap) : 0) || e.hifi?.texels || 0;
  const pieces = new Set(h.spec.furniture.map((f) => f.asset)).size;
  const scale = fine ? 1 : q === 'medium' ? 0.5 : 0.25;
  const texels = own ? own / 1e6 + pieces * PIECE * scale : Math.max(0, c.textureMB * 0.55) * scale;
  const k = firstShare(e, h.spec, q);
  return { load: loadOf(c) * (fine ? 1 : 0.6) * k, texels: packs(ctx) ? texels * k : 0, mb: c.downloadMB * k };
}

function packs(ctx: Ctx) {
  try { return ctx.config.params?.get('bc') !== 'off' && typeof Worker !== 'undefined' && !!ctx.renderer?.hasFeature?.('texture-compression-bc'); } catch { return false; }
}

const idOf = (o: THREE.Object3D | null | undefined) => {
  while (o && !o.name.startsWith('authored:')) o = o.parent;
  return o ? o.name.slice(9).split('#')[0] : '';
};

function stagesOf(job: unknown): Work[] | undefined {
  const j = jobOf(job as object);
  if (!j.live) return undefined;
  const kids = (w: Work | undefined) => (w as unknown as { kids?: Work[] } | undefined)?.kids;
  const k = kids(kids(kids(j.work)?.[0])?.at(-1));
  return k?.length === 4 ? k : undefined;
}

function look(L: Live, t: number) {
  const T = L.T;
  if (T.early !== undefined || T.pack !== undefined) return;
  if (L.p?.fores?.size) {
    const seen = (L.fores ??= new Set());
    for (const f of L.p.fores.values()) if (f.levels && !seen.has(f)) {
      seen.add(f); T.preFrom ??= t;
      const w = ((f.file?.width ?? 0) * (f.file?.height ?? 0)) / 1e6;
      void f.levels.then((l) => { if (l) T.pre = (T.pre ?? 0) + w; }, () => {});
    }
  }
  if (T.fetched === undefined && L.file && L.off) { const b = fileBytes(L.file); if (b) fetched(T, t, b[0] / 1e6, b[1] / 1e6); }
  if (T.model === undefined) {
    const job = L.job.deref(), m = (L.stages ??= job && stagesOf(job))?.[0];
    if (m && (m.ended || (m.size > 0 && m.fraction() >= 0.999))) { T.model = t; T.fetched ??= t; }
  }
}

function count(L: Live, p: Packer) {
  const seen = L.seen;
  for (const j of p.jobs ?? []) {
    if (seen.has(j)) continue;
    seen.add(j);
    const w = ((j.img?.width ?? 0) * (j.img?.height ?? 0)) / 1e6;
    L.T.all += w; L.T.left += w;
    void j.done.then(() => { if (L.T.packed === undefined && L.seen === seen) L.T.left -= w; });
  }
}

function hookPacking() {
  if (watching) return;
  watching = true;
  const P = Packing.prototype as unknown as Packer, { early, model, finish, foresee } = P;
  const quiet = (f: () => void) => { try { f(); } catch {   } };
  if (typeof foresee === 'function') P.foresee = function (...a) { foresee.apply(this, a); opened = this; };
  if (typeof early === 'function') P.early = function (...a) {
    early.apply(this, a);
    quiet(() => {
      const L = packers.get(this);
      if (!L) return;
      const T = L.T;
      if (T.early === undefined) { look(L, now()); T.early = now(); T.model ??= T.early; T.fetched ??= T.early; }
      count(L, this);
    });
  };
  if (typeof model === 'function') P.model = function (...a) {
    model.apply(this, a);
    quiet(() => { const L = packers.get(this); if (L) count(L, this); });
  };
  if (typeof finish === 'function') P.finish = function (meshes) {
    const r = finish.call(this, meshes);
    quiet(() => {
      const L = packers.get(this) ?? lives.get(idOf(meshes[0]));
      if (!L || L.T.end !== undefined) return;
      packers.set(this, L);
      count(L, this);
      if (L.split) { L.T.early ??= now(); L.T.model ??= L.T.early; L.T.fetched ??= L.T.early; return; }
      L.T.pack = now(); L.T.early ??= L.T.pack;
      const over = () => { L.T.packed = now(); };
      void r.then(over, over);
    });
    return r;
  };
}
let opened: Packer | undefined;

function begin(ctx: Ctx, h: Open, job: unknown) {
  const id = h.e.id;
  let size: Size;
  try { size = sizeOf(ctx, h); } catch { size = { load: 0.3, texels: 50, mb: 8 }; }
  const q = ctx.config.quality, lods = (h.e.lods ?? []).filter((l) => l.path).map((l) => l.level).sort((a, b) => a - b);
  const L: Live = { T: track(now(), size), id, job: new WeakRef(job as object), file: fileOf(h.e, (q === 'high' || q === 'ultra' ? lods[0] : lods.at(-1)) ?? 0), stages: stagesOf(job), seen: new Set(), split: !!h.spec?.parts?.length };
  lives.get(id)?.off?.();
  lives.set(id, L);
  if (opened) { packers.set(opened, L); L.p = opened; }
  if (!signedOut()) { const off = watchDownloads(); L.off = () => { off(); L.off = undefined; }; }
  const end = () => { L.off?.(); L.p = L.fores = L.stages = undefined; L.seen = new Set(); if (lives.get(id) === L) lives.delete(id); };
  (job as Promise<unknown>).then(() => { end(); L.T.end = now(); if (!L.split) learn(L.T, speeds); }, end);
}

let asleep = false;
export function restLoads(on: boolean) {
  asleep = on;
  if (!on) return;
  for (const L of lives.values()) L.off?.();
  lives.clear();
}

export function watchLoads(ctx: Ctx, heroes: Iterable<Open>) {
  asleep = false;
  for (const h of new Set(heroes)) {
    const H = h as unknown as Loader;
    if (typeof H.start !== 'function' || !H.e) continue;
    hookPacking();
    const start = H.start.bind(h);
    H.start = () => {
      if (H.job || asleep) return start();
      opened = undefined;
      const r = start();
      try { begin(ctx, h, r); } catch {   }
      opened = undefined;
      return r;
    };
  }
}

const liveOf = (h: Open) => { const L = h.e ? lives.get(h.e.id) : undefined; return L && h.job && L.job.deref() === h.job ? L : undefined; };

export function sample() {
  if (!lives.size) return;
  const t = now();
  for (const L of lives.values()) {
    if (L.T.end !== undefined || t - L.T.start > 60) { L.off?.(); lives.delete(L.id); continue; }
    look(L, t);
    if (L.off && (L.T.fetched !== undefined || L.T.early !== undefined || t - L.T.start > 15 || signedOut())) L.off();
  }
}

export function remaining(h: Open): number | null {
  const L = liveOf(h);
  if (!L) return null;
  const t = now();
  look(L, t);
  return estimate(L.T, t, speeds);
}


export class Patience {
  kept = false;
  private ready: number | undefined;
  givesUp(t: number, loading: boolean, loaded: boolean, left: number | null = null, held: number | null = null, sure = true) {
    if (loaded) {
      this.ready ??= t;
      const most = Math.max(HELD, this.ready + GRACE);
      return t > most || (held !== null && t > 0.3 && t + held > most * 1.25);
    }
    if (!loading) return t > BEGIN;
    if (left === null) return t > (this.kept ? MOST : FAIR);
    if (t > MOST) return true;
    if (!this.kept) {
      if (!sure) return false;
      if (t + left > LONG) return true;
      this.kept = true;
      return false;
    }
    return left > 1.5 && t + left > MOST * 1.5;
  }
}

export function hurry(h: Open): () => void {
  const off = watchDownloads(), L = liveOf(h);
  if (L) L.T.hurried = true;
  if (h.job && !h.got) {
    const m = h as { needed?: boolean }, was = m.needed;
    h.load().catch(() => {});
    if (was === false) m.needed = false;
  }
  return off;
}
