

import type * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import { expect } from '../../../core/reclaim.ts';
import { FRAME_BYTES } from '../../../core/seamless/burst-pace.ts';
import type { N } from '../tsl.ts';

export const EASY = 4, HURRY = 12;
const SEND = FRAME_BYTES / 2, SEND_HURRY = FRAME_BYTES * 2;
const FLIGHT = 3, FLIGHT_HURRY = 6;
const LATER = 3, LATER_MOST = 6, LATER_IN = 5, LATER_IDLE = 2;
const OWED_LATER = 40;
const ASKED = 8;
const OWED = 2;
const SETTLE = 1500;
const STUCK = 90;

interface Item { o: N; mat: N; group: N; tries: number; own: boolean; under?: THREE.Object3D }

interface Pacer { pacing: boolean; spent?: number; flight?: number; backlog?: number; drew(o: object): boolean }

export class Rehearsal {
  private r: N; private scene: THREE.Scene; private cam: THREE.Camera; private root: THREE.Object3D;
  private todo: Item[] = [];
  private later: Item[] = [];
  private waiting = new Set<object>();
  private within = false; private sorted = 0;
  private spare = new Set<THREE.Object3D>();
  private asked = new Map<object, number>(); private clock = 0; private debt = 0; private seenLeft = 0; private each = 0;
  private pace: Pacer | undefined;
  private free: () => void;
  private bound = new WeakSet<object>();
  private fresh = false; private settling = 0;
  private began = performance.now();
  readonly total: number;
  done = 0;
  hurry = false;
  due = Infinity;
  paused = false;
  private spent = 0; private rest = 0;
  ready = false;
  readonly finished: Promise<void>;
  private end!: () => void;
  private warned = false;

  static needed(r: N) {
    const p = r && pacingOf(r);
    return !!p?.pacing && typeof r.backend?.draw === 'function' && typeof r._objects?.get === 'function' && typeof r._pipelines?.isReady === 'function';
  }

  constructor(r: THREE.WebGPURenderer, scene: THREE.Scene, cam: THREE.Camera, root: THREE.Object3D, meshes: readonly THREE.Mesh[], own: readonly THREE.Mesh[] = [], later: readonly THREE.Mesh[] = []) {
    this.r = r; this.scene = scene; this.cam = cam; this.root = root;
    this.pace = pacingOf(r) as Pacer | undefined;
    this.finished = new Promise((ok) => { this.end = ok; });
    this.free = expect(root);
    for (const o of own) this.add(o, true);
    for (const o of meshes) this.add(o, false);
    this.total = this.todo.length;
    for (const o of later) this.add(o, false, this.later);
    for (const it of this.later) this.waiting.add(it.o);
  }

  get over() { return this.ready && !this.later.length; }
  waits(o: object) {
    if (!this.waiting.size || !this.waiting.has(o) || this.pace?.drew(o)) return false;
    if (this.within) this.asked.set(o, this.clock);
    return true;
  }
  more(meshes: readonly THREE.Mesh[], level: THREE.Object3D) {
    const n = this.later.length;
    for (const o of meshes) if (!this.waiting.has(o)) this.add(o, false, this.later);
    for (let i = n; i < this.later.length; i++) { this.later[i].under = level; this.waiting.add(this.later[i].o); }
    this.spare.add(level);
  }
  private uncover() {
    for (const l of this.spare) if (l.visible) {
      this.spare.delete(l);
      this.later = this.later.filter((it) => { if (it.under !== l) return true; this.waiting.delete(it.o); return false; });
    }
  }
  entered(frames: number) { this.within = true; this.rest = Math.max(this.rest, frames); }

  private add(o: N, own: boolean, into = this.todo) {
    const g = o.geometry;
    if (!g?.attributes?.position || o.count === 0 || (g.isInstancedBufferGeometry && !(g.instanceCount > 0)) || o.isBatchedMesh || !o.layers.test(this.cam.layers)) return;
    if (Array.isArray(o.material)) { for (const gr of g.groups) { const m = o.material[gr.materialIndex ?? 0]; if (m?.visible) into.push({ o, mat: m, group: gr, tries: 0, own }); } }
    else if (o.material?.visible) into.push({ o, mat: o.material, group: null, tries: 0, own });
  }

  get left(): number | null {
    if (this.ready) return 0;
    const t = (performance.now() - this.began) / 1000;
    if (t < 1.5 || this.done < this.total * 0.25) return null;
    return (t * (this.total - this.done)) / Math.max(1, this.done);
  }

  private owedMs() { return this.done > 0 ? (this.spent / this.done) * (this.total - this.done) : Infinity; }

  budget() {
    if (this.hurry || this.due < 1) return HURRY;
    const owed = this.owedMs();
    return Number.isFinite(owed) ? Math.min(HURRY, Math.max(EASY, owed / (this.due * 30))) : EASY;
  }

  stop() { this.todo = []; this.later = []; this.waiting.clear(); this.spare.clear(); this.asked.clear(); this.finish(); }
  release() { this.stop(); this.free(); }
  private finish() {
    if (this.ready) return;
    this.ready = true; this.end();
  }

  private nearest() {
    const e = this.cam.matrixWorld?.elements;
    if (!e) return;
    const key = new Map<Item, number>();
    for (const it of this.later) {
      const b = it.o.boundingSphere ?? it.o.geometry.boundingSphere, m = it.o.matrixWorld?.elements;
      const rank = it.under ? 2e4 : this.inView(it) ? 0 : 1e4;
      if (!b || !m) { key.set(it, rank); continue; }
      const { x, y, z } = b.center;
      const dx = m[0] * x + m[4] * y + m[8] * z + m[12] - e[12], dy = m[1] * x + m[5] * y + m[9] * z + m[13] - e[13], dz = m[2] * x + m[6] * y + m[10] * z + m[14] - e[14];
      key.set(it, rank + Math.max(0, Math.hypot(dx, dy, dz) - b.radius));
    }
    this.later.sort((a, b) => key.get(a)! - key.get(b)!);
  }

  private inView(it: Item) { return (this.asked.get(it.o) ?? -ASKED) > this.clock - ASKED; }

  private tailBudget() {
    if (this.within) return this.seenLeft > 0 ? LATER_IN : LATER_IDLE;
    const each = this.each || (this.done ? this.spent / this.done : 2);
    return Math.min(LATER_MOST, Math.max(LATER, (each * this.later.length) / Math.max(1, this.due * 30)));
  }

  private ended(it: Item, tail: boolean) { if (tail) { this.waiting.delete(it.o); this.asked.delete(it.o); } else this.done++; }

  private alive(it: Item) {
    if (it.own) return true;
    let n = it.o;
    while (n && n !== this.root) n = n.parent;
    return n === this.root;
  }

  step(lights: N, clip: N) {
    const tail = this.ready;
    this.clock++;
    if (this.spare.size) this.uncover();
    if (tail && !this.later.length) return;
    const r = this.r, be = r.backend, pipes = r._pipelines, rc = r._currentRenderContext, P = this.pace;
    if (!P?.pacing) { this.stop(); return; }
    if (this.paused && (!this.hurry || tail)) return;
    const todo = tail ? this.later : this.todo;
    if (todo.length) {
      if (tail && this.within && this.sorted-- <= 0) {
        this.sorted = 10; this.nearest();
        this.seenLeft = 0; for (const it of this.later) if (this.inView(it)) this.seenLeft++;
      }
      const budget = tail ? this.tailBudget() : this.budget(), k = tail ? 0 : (budget - EASY) / (HURRY - EASY);
      if (this.rest > 0 && k < 0.5) { this.rest--; return; }
      if (tail && this.debt > 0) { this.debt -= budget; if (this.debt > 0) return; }
      if (tail && (P.backlog ?? 0) > 0 && (P.backlog ?? 0) < 60) return;
      this.rest = 0;
      const t0 = performance.now(), most = k < 0.5 ? FLIGHT : FLIGHT_HURRY, bytes = SEND + (SEND_HURRY - SEND) * k, mem = r.info?.memory, sent = mem?.total ?? 0;
      const over = () => performance.now() - t0 > budget || (mem ? mem.total - sent > bytes : false);
      const draw = be.draw, handle = r._handleObjectFunction, own = Object.hasOwn(be, 'draw'), owed = P.spent;
      let cur: N = null, drew = false, fine = true, flying = false;
      be.draw = (ro: N, info: N) => { if (ro.object === cur && ro.context === rc) { drew = true; this.bind(ro); } else draw.call(be, ro, info); };
      r._handleObjectFunction = (o: N, m: N, s: N, c: N, l: N, g: N, k: N, pass: N) => {
        drew = false;
        handle.call(r, o, m, s, c, l, g, k, pass);
        if (drew) return;
        const ro = r._objects.get(o, m, s, c, l, rc, k, pass), p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
        if (p && be.get(p).error) return;
        if (p && pipes.isReady(ro) && P.drew(o)) return;
        if (p) flying = true;
        fine = false;
      };
      const next: Item[] = [];
      let i = 0;
      try {
        for (; i < todo.length; i++) {
          if (i > 0 && over()) break;
          const it = todo[i];
          if (!this.alive(it) || (tail && !it.tries && P.drew(it.o))) { this.ended(it, tail); continue; }
          if (!it.group && it.o.material !== it.mat) it.mat = it.o.material;
          if (!it.mat?.visible || Array.isArray(it.mat)) { this.ended(it, tail); continue; }
          if ((P.flight ?? 0) >= most && it.tries === 0) break;
          if (typeof owed === 'number') P.spent = 0;
          cur = it.o; fine = true; flying = false;
          try { r.renderObject(it.o, this.scene, this.cam, it.o.geometry, it.mat, it.group, lights, clip, null); }
          catch (e) { if (!this.warned) { this.warned = true; console.warn('[walkin] portal skipped a mesh', e); } fine = true; }
          if (fine) { this.ended(it, tail); continue; }
          if (!flying && ++it.tries > STUCK) { this.ended(it, tail); continue; }
          if (flying && !it.tries) it.tries = 1;
          next.push(it);
        }
      } finally {
        if (own) be.draw = draw; else delete be.draw;
        r._handleObjectFunction = handle;
        const took = performance.now() - t0;
        if (typeof owed === 'number') P.spent = owed + took;
        const left = todo.slice(i).concat(next);
        if (tail) this.later = left; else this.todo = left;
        this.spent += took;
        if (tail) {
          this.debt = Math.min(OWED_LATER, Math.max(0, this.debt) + took - budget);
          const n = todo.length - this.later.length;
          if (n > 0) this.each = this.each ? this.each * 0.8 + (took / n) * 0.2 : took / n;
        }
        else if (k < 0.5 && took > budget * 2) this.rest = Math.min(OWED, Math.floor(took / budget) - 1);
      }
      if (tail) { if (!this.later.length) this.waiting.clear(); return; }
      if (this.todo.length) return;
    }
    if (this.settled()) this.finish();
  }

  private bind(ro: N) {
    const p = ro.pipeline;
    if (!p || this.bound.has(p)) return;
    const be = this.r.backend;
    if (!be.isWebGPUBackend) return;
    const d = be.get(ro.context), gpu = be.get(p)?.pipeline;
    if (!gpu || !d?.currentPass || !d.currentSets) return;
    this.bound.add(p); this.fresh = true;
    d.currentPass.setPipeline(gpu);
    d.currentSets.pipeline = gpu;
  }

  private settled() {
    if (this.settling) return performance.now() - this.settling > SETTLE;
    if (!this.fresh) return true;
    this.fresh = false;
    const q = this.r.backend.device?.queue;
    if (typeof q?.onSubmittedWorkDone !== 'function') return true;
    this.settling = performance.now();
    const over = () => { this.settling = 0; if (!this.todo.length) this.finish(); };
    setTimeout(() => { try { q.onSubmittedWorkDone().then(over, over); } catch { over(); } }, 0);
    return false;
  }
}
