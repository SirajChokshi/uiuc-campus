import { settleWork } from '../../core/progress.ts';
import type * as THREE from 'three/webgpu';
import type { Assets } from '../../core/assets.ts';
import { STARTUP_MB, type Startup } from '../../core/startup.ts';
import { Lane, Queue, type Priority, type Stream } from '../../core/stream.ts';
import type { Authored, Half, Part, SliceOpts, Slices } from './library.ts';

export function wireShare(path: string, head: Uint8Array) {
  if (head[0] === 0x89 && head[1] === 0x50) return 0.3;
  if (head[0] === 0xff && head[1] === 0xd8) return 0.5;
  if (head[0] === 0x52 && head[1] === 0x49) return 1;
  return path.endsWith('.gltf') ? 0.3 : 0.38;
}

export class Meter {
  bytes = 0;
  private seen = new Set<string>();
  private assets: Pick<Assets, 'fetch'>;
  constructor(assets: Pick<Assets, 'fetch'>) { this.assets = assets; }
  async read(path: string, via?: (path: string) => Promise<Blob>) {
    let b: Blob;
    if (via) b = await via(path);
    else { const r = await this.assets.fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); b = await r.blob(); }
    if (!this.seen.has(path)) {
      this.seen.add(path);
      this.bytes += b.size * wireShare(path, new Uint8Array(await b.slice(0, 2).arrayBuffer()));
    }
    return b;
  }
}

export type Look = Pick<SliceOpts, 'tex'>;
export interface Host<T> {
  prepare(a: Authored, parts: Authored, half: Half): Promise<void>;
  show(a: Authored, parts: Authored, half: Half): T;
  hide(a: Authored, view: T, half: Half): void;
}
export interface Want { dist: number; fine: boolean }

const HALVES: Half[] = ['coarse', 'fine'];
interface Held<T> { parts: Authored; view: T; free: () => void; maps: Set<THREE.Texture> }
interface Slot<T> { now?: Held<T>; loading?: Promise<void>; dist: number; seen: number; retry: number; fails?: number; want: boolean; pri: Priority }

const LINGER = 8;
export const gpuBytes = (t: THREE.Texture) => { const i = t.image as { width: number; height: number }; return i.width > 1 ? Math.round((i.width * i.height * 16) / 3) : 0; };
const partsOf = (a: Authored): Part[] => [...a.lods, a.between ?? []].flat();

interface Item<T> { a: Authored; s: Slices; look: Record<Half, Look>; coarse: Slot<T>; fine: Slot<T> }

export class Residency<T> {
  private items = new Map<Authored, Item<T>>();
  private stream: Pick<Stream, 'read'>;
  private host: Host<T>;
  readonly meter: Meter;
  readonly startup: Startup;
  readonly limit = STARTUP_MB.vegetation * 1e6;
  private queue = new Queue({ slots: 4, aheadSlots: 1 });
  private clock = 0;
  private fineBytes = 0;
  private cap: number;
  private users = new Map<THREE.Texture, number>();

  constructor(assets: Pick<Assets, 'fetch'>, stream: Pick<Stream, 'read'>, startup: Startup, host: Host<T>, cap: number) {
    this.stream = stream; this.startup = startup; this.host = host; this.cap = cap;
    this.meter = new Meter(assets);
  }

  get size() { return this.items.size; }

  add(a: Authored, look: Record<Half, Look>) {
    if (!a.slices || this.items.has(a)) return;
    const slot = (lane: Priority['lane']): Slot<T> => ({ dist: Infinity, seen: 0, retry: 0, want: false, pri: { lane, score: 0 } });
    a.slices.expect?.(look);
    this.items.set(a, { a, s: a.slices, look, coarse: slot(Lane.fill), fine: slot(Lane.refine) });
  }
  has(a: Authored) { return !!this.items.get(a)?.coarse.now; }

  private cost(it: Item<T>) { const { tex = it.s.tex } = it.look.fine; return (tex * tex * 16) / 3; }

  private load(it: Item<T>, half: Half, direct = false): Promise<void> | undefined {
    const slot = it[half];
    if (slot.now || slot.loading || this.clock < slot.retry) return slot.loading;
    const pri = () => slot.pri;
    const work = async () => {
      if (!slot.want && slot.pri.lane !== Lane.ahead) return;
      const free: (() => void)[] = [], done = () => { for (const f of free.splice(0)) f(); };
      const via = direct ? undefined : (p: string) => this.stream.read(p, { priority: pri });
      const parts = await it.s.load(half, { ...it.look[half], free, read: (p) => this.meter.read(p, via) });
      try {
        await this.host.prepare(it.a, parts, half);
        const maps = new Set(partsOf(parts).map((p) => p.map));
        slot.now = { parts, view: this.host.show(it.a, parts, half), free: done, maps };
        slot.seen = this.clock; slot.fails = 0;
        if (half === 'fine') for (const t of maps) {
          const n = this.users.get(t) ?? 0;
          if (!n) this.fineBytes += gpuBytes(t);
          this.users.set(t, n + 1);
        }
      } catch (e) { done(); throw e; }
    };
    return (slot.loading = (direct ? work() : this.queue.run(pri, work)).catch((e) => {
      console.warn(`nature: asset ${it.a.id}`, e);
      slot.retry = this.clock + Math.min(15, 3 * 2 ** (slot.fails = (slot.fails ?? 0) + 1) / 2);
    }).finally(() => { slot.loading = undefined; }));
  }

  async prime(wants: { a: Authored; dist: number; must?: boolean }[]) {
    const todo = [...wants].sort((p, q) => Number(!!q.must) - Number(!!p.must) || p.dist - q.dist);
    let i = 0, n = 0;
    const seen = settleWork(), left = seen ? todo.filter((w) => { const it = this.items.get(w.a); return it && !it.coarse.now; }).length : 0;
    const step = left ? seen!.part(4 * left) : null;
    await Promise.all(Array.from({ length: 8 }, async () => {
      while (i < todo.length) {
        const { a, dist, must } = todo[i++], it = this.items.get(a), fresh = !!step && !it?.coarse.now;
        if (!it || (!must && this.startup.pending && this.meter.bytes > this.limit * 0.9)) continue;
        it.coarse.want = true; it.coarse.dist = dist; it.coarse.seen = this.clock;
        await this.load(it, 'coarse', true);
        if (fresh) step!.set(++n / left);
      }
    }));
  }

  sweep(wants: Map<Authored, Want>, dt: number) {
    this.clock += dt;
    const boot = this.startup.pending;
    for (const it of this.items.values()) {
      const w = wants.get(it.a);
      for (const half of HALVES) {
        const slot = it[half];
        slot.want = !!w && (half === 'coarse' ? !(boot && this.meter.bytes > this.limit * 0.9 && !slot.now) : w.fine && it.s.fine && !boot && !!it.coarse.now);
        if (w) { slot.dist = w.dist; slot.pri = { lane: half === 'fine' ? Lane.refine : w.dist < 40 ? Lane.urgent : Lane.fill, score: 1 / (10 + w.dist) }; }
        if (slot.want) slot.seen = this.clock;
        else if (slot.now && (this.clock - slot.seen > LINGER || (half === 'fine' && this.fineBytes > this.cap * 0.85))) this.drop(it, half);
      }
      if (it.coarse.want) void this.load(it, 'coarse', boot);
    }
    if (boot) return;
    const next = [...this.items.values()].filter((it) => it.fine.want && !it.fine.now).sort((p, q) => p.fine.dist - q.fine.dist);
    let spent = this.fineBytes;
    for (const it of next) {
      spent += this.cost(it);
      if (spent > this.cap && this.fineBytes > 0) {
        if (it.fine.loading) continue;
        let far: Item<T> | undefined;
        for (const o of this.items.values()) if (o.fine.now && o.fine.dist > it.fine.dist * 1.5 + 10 && (!far || o.fine.dist > far.fine.dist)) far = o;
        if (!far) break;
        this.drop(far, 'fine'); far.fine.retry = this.clock + LINGER; far.fine.want = false;
      }
      void this.load(it, 'fine');
    }
  }

  peek(a: Authored, dist: number) {
    const it = this.items.get(a);
    if (!it || it.coarse.now || it.coarse.loading) return false;
    it.coarse.dist = dist; it.coarse.pri = { lane: Lane.ahead, score: -dist };
    return !!this.load(it, 'coarse');
  }

  count() {
    let coarse = 0, fine = 0, loading = 0;
    for (const it of this.items.values()) {
      coarse += Number(!!it.coarse.now); fine += Number(!!it.fine.now);
      loading += Number(!!it.coarse.loading) + Number(!!it.fine.loading);
    }
    return { models: this.items.size, coarse, fine, loading };
  }

  private drop(it: Item<T>, half: Half) {
    const slot = it[half], h = slot.now;
    if (!h) return;
    slot.now = undefined;
    this.host.hide(it.a, h.view, half);
    for (const p of partsOf(h.parts)) p.geo.dispose();
    if (half === 'fine') for (const t of h.maps) {
      const n = this.users.get(t)! - 1;
      if (n) this.users.set(t, n); else { this.users.delete(t); this.fineBytes -= gpuBytes(t); }
    }
    h.free();
  }
}

export function looks(s: Slices): Record<Half, Look> {
  const half = Math.max(128, s.tex / 2);
  return { coarse: { tex: s.fine ? Math.min(half, Math.max(128, s.farTex ?? half)) : s.tex }, fine: { tex: s.tex } };
}

export interface Standing { sp: number; like: number; height: number; radius: number; ready: boolean }
export function standIn(list: Standing[], i: number) {
  const m = list[i];
  let best = -1, low = Infinity;
  list.forEach((o, j) => {
    if (!o.ready || j === i) return;
    const d = (o.sp === m.sp ? 0 : 4) + (o.like === m.like ? 0 : 20) + Math.abs(Math.log(o.radius / o.height / (m.radius / m.height))) * 3 + Math.abs(Math.log(o.height / m.height));
    if (d < low) { low = d; best = j; }
  });
  return best;
}
