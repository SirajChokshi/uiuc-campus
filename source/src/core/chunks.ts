import * as THREE from 'three/webgpu';
import { isHop, isOutdoorScenery } from './indoors-hop.ts';
import { awaitBuild, betweenBuilds, startForSettle } from './seamless/homedoor-settle.ts';
import type { Bounds } from './data.ts';
import { asFixed } from './matrices.ts';
import type { Perf } from './perf.ts';
import { SettleGauge, type Work } from './progress.ts';
import { backoff, contain } from './recovery.ts';

export const CHUNK = 256;

export interface Chunk {
  key: string;
  i: number;
  j: number;
  bounds: Bounds;
  lod: number;
  group: THREE.Group;
  onDispose(fn: () => void): void;
}

export interface ChunkLayer {
  name: string;
  radii: number[];
  build(chunk: Chunk): void | Promise<void>;
  scenery?: boolean;
}

interface Live { chunk: Chunk; dispose: (() => void)[]; ready: boolean; done?: Promise<void>; fails?: number; due?: number }
interface LayerState { owner: string; def: ChunkLayer; live: Map<string, Live>; pending: Map<string, Live>; cost: number[] }
interface Job { l: LayerState; i: number; j: number; d: number; lod: number; rank: number }

export const chunkKey = (x: number, z: number) => `${Math.floor(x / CHUNK)}_${Math.floor(z / CHUNK)}`;

export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).dispose();
  });
}

const MIN_COST = 0.5;
const REPLAN = 6;

export class Chunks {
  private layers: LayerState[] = [];
  private scene: THREE.Object3D;
  private world: Bounds;
  budgetMs = 4;
  focus = { x: 0, z: 0 };
  perf: Perf | null = null;
  onLive?: (c: Chunk) => void;
  readonly alongside: ((x: number, z: number) => Promise<void>)[] = [];
  private jobs: Job[] = [];
  private next = 0;
  private planned = { x: NaN, z: NaN, radii: '' };
  private dirty = true;
  private debt = 0;
  private heading = { x: 0, z: 0 };
  private retryAt = Infinity;

  constructor(scene: THREE.Object3D, world: Bounds) { this.scene = scene; this.world = world; }

  addLayer(def: ChunkLayer) { this.layers.push({ owner: this.perf?.owner ?? def.name, def, live: new Map(), pending: new Map(), cost: [] }); this.dirty = true; }

  get backlog() { let n = this.jobs.length - this.next; for (const l of this.layers) n += l.pending.size; return n; }

  invalidate(name: string) {
    for (const l of this.layers) if (l.def.name === name) {
      for (const c of [...l.live.values(), ...l.pending.values()]) this.kill(c);
      l.live.clear(); l.pending.clear();
      this.dirty = true;
    }
  }

  private kill(c: Live) {
    c.ready = false;
    c.chunk.group.removeFromParent();
    for (const f of c.dispose) try { f(); } catch (e) { contain(`[chunks] ${c.chunk.group.name.split(':')[0]} cleanup`, e); }
    c.dispose = [];
    try { disposeTree(c.chunk.group); } catch (e) { contain('[chunks] dispose', e); }
  }

  private make(w: Job): Promise<void> | void {
    const { l, i, j, lod } = w, key = `${i}_${j}`, dispose: (() => void)[] = [];
    const group = asFixed(new THREE.Group());
    group.name = `${l.def.name}:${key}`;
    const chunk: Chunk = { key, i, j, lod, group, bounds: { minX: i * CHUNK, minZ: j * CHUNK, maxX: (i + 1) * CHUNK, maxZ: (j + 1) * CHUNK }, onDispose: (f) => dispose.push(f) };
    const c: Live = { chunk, dispose, ready: false };
    const old = l.pending.get(key);
    if (old) this.kill(old);
    l.pending.set(key, c);
    const done = () => {
      if (l.pending.get(key) !== c) { this.kill(c); return; }
      l.pending.delete(key);
      const prev = l.live.get(key);
      if (prev) this.kill(prev);
      if (c.fails) {
        c.fails += prev?.fails ?? 0;
        c.due = performance.now() + backoff(c.fails - 1);
        this.retryAt = Math.min(this.retryAt, c.due);
      }
      c.ready = true;
      c.done = undefined;
      l.live.set(key, c);
      try { this.onLive?.(chunk); } catch (e) { contain('[chunks] onLive', e); }
      this.scene.add(group);
    };
    const fail = (e: unknown) => { if (!l.live.get(key)?.fails) contain(`[chunks] ${group.name}`, e); c.fails = 1; done(); };
    const perf = this.perf, prev = perf?.owner ?? '', t = performance.now();
    if (perf) { perf.owner = l.owner; perf.own(group, l.owner); }
    try {
      const r = l.def.build(chunk);
      if (r) return (c.done = r.then(done, fail));
      done();
    } catch (e) { fail(e); }
    finally {
      const ms = performance.now() - t, avg = l.cost[lod];
      l.cost[lod] = avg === undefined ? ms : avg + (ms - avg) * 0.3;
      perf?.child(`${l.owner}.chunk`, ms, prev);
    }
  }

  private plan() {
    const { x, z } = this.focus, W = this.world, jobs: Job[] = [], hx = this.heading.x, hz = this.heading.z;
    this.planned = { x, z, radii: this.radiiKey() };
    this.dirty = false; this.jobs = jobs; this.next = 0;
    const now = performance.now();
    this.retryAt = Infinity;
    for (const l of this.layers) {
      const R = l.def.radii, max = R[R.length - 1], keep = new Set<string>();
      const i0 = Math.floor(Math.max(x - max, W.minX) / CHUNK), i1 = Math.floor(Math.min(x + max, W.maxX - 1) / CHUNK);
      const j0 = Math.floor(Math.max(z - max, W.minZ) / CHUNK), j1 = Math.floor(Math.min(z + max, W.maxZ - 1) / CHUNK);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const dx = Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), dz = Math.max(j * CHUNK - z, 0, z - (j + 1) * CHUNK);
        const d = Math.sqrt(dx * dx + dz * dz), k = `${i}_${j}`;
        let lod = 0;
        while (lod < R.length && d > R[lod]) lod++;
        if (lod === R.length) lod = -1;
        const live = l.live.get(k), cur = live?.chunk.lod;
        if (cur !== undefined && (lod < 0 || lod > cur) && d <= R[cur] + 40) lod = cur;
        if (lod < 0) continue;
        keep.add(k);
        if ((l.pending.get(k) ?? live)?.chunk.lod === lod) {
          if (live?.due === undefined || l.pending.has(k)) continue;
          if (live.due > now) { this.retryAt = Math.min(this.retryAt, live.due); continue; }
        }
        let rank = d;
        if (d > 0) {
          const cx = (i + 0.5) * CHUNK - x, cz = (j + 0.5) * CHUNK - z, n = Math.hypot(cx, cz);
          rank -= ((cx * hx + cz * hz) / n) * 0.3 * Math.min(d, 600);
          if (cur !== undefined) rank += lod > cur ? 400 + d : 60;
        }
        jobs.push({ l, i, j, d, lod, rank });
      }
      for (const m of [l.live, l.pending]) for (const [k, c] of m) if (!keep.has(k)) { m.delete(k); this.kill(c); }
    }
    jobs.sort((a, b) => a.rank - b.rank);
  }

  private radiiKey() { let s = ''; for (const l of this.layers) s += l.def.radii.join() + ';'; return s; }

  update(x: number, z: number) {
    const mx = x - this.focus.x, mz = z - this.focus.z, m = Math.hypot(mx, mz), h = this.heading;
    if (m > 0.15 && m < 50) { h.x += (mx / m - h.x) * 0.1; h.z += (mz / m - h.z) * 0.1; } else if (m >= 50) h.x = h.z = 0;
    this.focus.x = x; this.focus.z = z;
    const all = this.budgetMs > 1000, p = this.planned;
    if (this.dirty || (this.retryAt < Infinity && performance.now() >= this.retryAt) || Math.abs(x - p.x) + Math.abs(z - p.z) > (all ? 0 : REPLAN) || this.radiiKey() !== p.radii) this.plan();
    if (this.next >= this.jobs.length) { this.debt = 0; return; }
    if (!all && this.debt > 0 && this.jobs[this.next].d > CHUNK / 2) { this.debt -= this.budgetMs; return; }
    const t = performance.now();
    let spent = 0;
    while (this.next < this.jobs.length) {
      const w = this.jobs[this.next];
      if (!all && spent > 0 && spent + (w.l.cost[w.lod] ?? 0) > this.budgetMs) break;
      this.next++;
      void this.make(w);
      spent = Math.max(spent + MIN_COST, performance.now() - t);
      if (spent >= this.budgetMs && !all) break;
    }
    this.debt = Math.min(Math.max(0, spent - this.budgetMs), this.budgetMs * 3);
  }

  opening: { headings: () => number[]; half: number } | null = null;
  onProgress?: (f: number) => Promise<void> | void;

  private unseen(w: Job, headings: number[]) {
    if (w.d < 350 || !headings.length) return false;
    const dx = (w.i + 0.5) * CHUNK - this.focus.x, dz = (w.j + 0.5) * CHUNK - this.focus.z, n = Math.hypot(dx, dz);
    const limit = this.opening!.half + Math.asin(Math.min(1, (CHUNK * 0.75) / n));
    return headings.every((yaw) => Math.acos(Math.max(-1, Math.min(1, (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / n))) > limit);
  }
  preamble?: () => number | null;

  private gauge = new SettleGauge();
  get settleProgress() { return this.gauge.value; }
  get settling() { return this.gauge.active; }
  get settleSize() { return this.gauge.size; }
  async withSettle(beside: () => Promise<void>, settle: () => Promise<void>) {
    const run = this.gauge.open();
    try { await Promise.all([this.gauge.wait(run.work, beside, this.focus.x, this.focus.z, false), settle()]); } finally { run.close(); }
  }

  settle(x = this.focus.x, z = this.focus.z, onProgress = this.onProgress) {
    const run = this.gauge.open();
    return this.load(run.work, x, z, onProgress).finally(run.close);
  }
  private async load(work: Work, x: number, z: number, onProgress: Chunks['onProgress']) {
    const hop = isHop();
    const later = (l: LayerState, key: string, d: number) => hop && (!!l.def.scenery || (d > CHUNK / 4 && l.live.has(key)));
    this.focus.x = x; this.focus.z = z;
    const others = this.alongside.filter((f) => !(hop && isOutdoorScenery(f))).map((f) => this.gauge.wait(work, f, x, z));
    this.heading.x = this.heading.z = 0;
    this.plan();
    let headings: number[] = [];
    if (this.opening) { headings = this.opening.headings(); const pre = this.preamble?.(); if (pre != null) headings.push(pre); }
    const deferred = (w: Job) => this.unseen(w, headings) || later(w.l, `${w.i}_${w.j}`, w.d);
    const jobs = this.jobs.filter((w) => !deferred(w)).sort((a, b) => a.d - b.d);
    this.jobs = this.jobs.filter(deferred);
    let t = performance.now();
    const share = jobs.map((w) => Math.max(0.5, Math.min(10, (w.l.cost[w.lod] ?? 10) / 10))), all = share.reduce((a, b) => a + b, 0);
    const built = all ? work.part(all) : null;
    let made = 0;
    for (let n = 0; n < jobs.length; n++) {
      startForSettle(() => this.make(jobs[n]));
      built?.set((made += share[n]) / all);
      if (onProgress && performance.now() - t > 100) { await betweenBuilds(onProgress((0.8 * (n + 1)) / jobs.length)); t = performance.now(); }
    }
    const waits: Promise<void>[] = [...others];
    for (const l of this.layers) for (const c of l.pending.values()) {
      const b = c.chunk.bounds;
      if (c.done && !(hop && later(l, c.chunk.key, Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ))))) { waits.push(work.track(c.done, 3)); awaitBuild(l.def.name, c.done); }
    }
    this.gauge.built();
    let n = 0;
    await Promise.all(onProgress ? waits.map((w) => w.then(() => onProgress(0.8 + (0.2 * ++n) / waits.length))) : waits);
  }
}
