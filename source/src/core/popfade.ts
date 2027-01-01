


import * as THREE from 'three/webgpu';
import { thinOccluder } from './occlusion.ts';
import { FadeLayer, beside, borrow } from './popfade-layer.ts';
import { FadeDraws, ownStamps, type Fading, type Held } from './popfade-gpu.ts';
import { FADE_SECONDS, fadeClock, fadeCode } from './popfade-shader.ts';
import type { Ctx, GameEvents } from './types.ts';

export type { FadeLayer, FadePart } from './popfade-layer.ts';
export { FADE_SECONDS, fadeClock, fadeCode, fadeGrain, fadeMask, fadeShare, timedCode, timedFadeMask } from './popfade-shader.ts';

const MOST = 128;
const LEAST = 0.01;
const PATIENCE = 1, LONG_PATIENCE = 8;
const QUIET = 0.5;
const JUMP = 60;
const CUTS = ['player:teleport', 'interior:enter', 'interior:exit', 'interior:floor'] as (keyof GameEvents)[];

export interface FadeOptions {
  seconds?: number;
  done?: () => void;
  always?: boolean;
  keepShadows?: boolean;
  covers?: boolean;
}

export interface FadeBackend { count: number; frame: number; release(o: Fading): void }

interface Side extends Held { root: THREE.Object3D; meshes: Fading[]; unlit: Fading[] }
interface Run {
  from: Side | null; to: Side | null; t: number; span: number; done?: () => void;
  waiting: boolean; waited: number; late: number; born: number; seen: number; whole: boolean; plain: boolean; halved: boolean;
}
interface Copies { attr: THREE.InstancedBufferAttribute; held: Held; until: number; version: number; open: boolean; reorder: unknown; top: number }

const ball = new THREE.Sphere(), local = new THREE.Matrix4(), world = new THREE.Matrix4();
const sphere = new THREE.Sphere(), one = new THREE.Sphere(), view = new THREE.Frustum(), vp = new THREE.Matrix4(), eye = new THREE.Vector3();

function call(done?: () => void) {
  if (!done) return;
  try { done(); } catch (e) { console.error('[popfade]', e); }
}

function meshesOf(root: THREE.Object3D) {
  const out: Fading[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o); });
  return out;
}

const localOf = (o: THREE.Object3D) => (o.matrixAutoUpdate ? local.compose(o.position, o.quaternion, o.scale) : o.matrix);

function boundsOf(root: THREE.Object3D) {
  sphere.makeEmpty();
  world.identity();
  for (let o: THREE.Object3D | null = root; o; o = o.parent) world.premultiply(localOf(o));
  let bounded = true;
  const walk = (o: THREE.Object3D, W: THREE.Matrix4) => {
    const m = o as THREE.InstancedMesh;
    if (m.isMesh && !(m.isInstancedMesh && m.count === 0)) {
      if (!m.frustumCulled) { bounded = false; return; }
      let s = m.boundingSphere as THREE.Sphere | null | undefined;
      if (s === null) { m.computeBoundingSphere(); s = m.boundingSphere; }
      if (!s) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); s = m.geometry.boundingSphere!; }
      if (!Number.isFinite(s.radius)) { bounded = false; return; }
      sphere.union(one.copy(s).applyMatrix4(W));
    }
    for (const c of o.children) { if (!bounded) return; walk(c, new THREE.Matrix4().multiplyMatrices(W, localOf(c))); }
  };
  walk(root, world);
  return bounded ? sphere : null;
}

export class Fades {
  readonly stats = { started: 0, skipped: 0, gaveUp: 0 };
  private gpu: FadeBackend | null;
  private camera: THREE.Camera | null;
  private scene: THREE.Object3D | null;
  private live = false;
  private clock = 1;
  private quiet = 0;
  private runs = new Set<Run>();
  private of = new Map<THREE.Object3D, Run>();
  private copies = new Map<Fading, Copies>();
  private slices = new WeakMap<THREE.Object3D, () => void>();
  private last = new THREE.Vector3(NaN, 0, 0);
  private eye = new THREE.Vector3();
  private aimed = -1; private aimedAt = -1;
  private layers = new Map<THREE.Mesh, FadeLayer>();
  private driven = new Map<Fading, Held & { until: number }>();
  private marked: { at: number; clear: () => void }[] = [];
  slow = 1;

  constructor(gpu: FadeBackend | null = null, scene: THREE.Object3D | null = null, camera: THREE.Camera | null = null) {
    this.gpu = gpu; this.scene = scene; this.camera = camera;
  }

  get on() { return this.live && this.quiet <= 0; }
  get active() { return this.runs.size; }

  bind(gpu: FadeBackend | null) { this.gpu = gpu; }
  open() { this.live = this.gpu !== null; }

  appear(object: THREE.Object3D, o?: FadeOptions) { this.swap(null, object, o); }
  vanish(object: THREE.Object3D, o?: FadeOptions) { this.swap(object, null, o); }

  swap(from: THREE.Object3D | null | undefined, to: THREE.Object3D | null | undefined, o: FadeOptions = {}) {
    if (from) this.finish(from);
    if (to) this.finish(to);
    const end = () => { if (from) this.unslice(from); if (to) this.unslice(to); call(o.done); };
    const span = (o.seconds ?? FADE_SECONDS) * this.slow;
    if (!this.on || (!from && !to) || from === to || !(span > 0)) { end(); return; }
    if (this.runs.size >= MOST) { this.stats.skipped++; end(); return; }
    const a = from ? meshesOf(from) : [], b = to ? meshesOf(to) : [];
    const lead = (to ?? from)!, leadMeshes = to ? b : a;
    if (!leadMeshes.length || !this.attached(lead) || (!o.always && !this.noticeable(lead))) { this.stats.skipped++; end(); return; }

    const run: Run = { from: null, to: null, t: 0, span, done: end, waiting: true, waited: 0, late: 0, born: this.gpu!.frame, seen: -1, whole: true, plain: true, halved: false };
    const side = (root: THREE.Object3D, meshes: Fading[], arriving: boolean): Side => {
      const s: Side = {
        root, meshes, unlit: [], arriving, covers: o.covers, waiting: true, code: fadeCode(0, arriving),
        saw: (ready, plain) => {
          if (run.seen !== this.gpu!.frame) { run.seen = this.gpu!.frame; run.whole = run.plain = true; }
          if (!ready) run.whole = false;
          if (!plain) run.plain = false;
        },
      };
      for (const m of meshes) { if (m._fade) this.drop(m); m._fade = s; this.gpu!.count++; }
      this.of.set(root, run);
      root.userData.popFade = span;
      for (const m of meshes) m.userData.popFade = span;
      return s;
    };
    if (from) run.from = side(from, a, false);
    if (to) run.to = side(to, b, true);
    for (const m of (run.to ?? run.from)!.meshes) thinOccluder(m, true);
    if (!o.keepShadows) {
      if (run.to) this.unlight(run.from ?? run.to);
    } else run.halved = true;
    this.runs.add(run);
    this.stats.started++;
  }

  busy(object: THREE.Object3D) { return this.of.has(object); }

  finish(object: THREE.Object3D) { const r = this.of.get(object); if (r) this.end(r); }
  finishAll() { for (const r of [...this.runs]) this.end(r); for (const l of this.layers.values()) l.finish(); }

  cut() { this.finishAll(); this.quiet = QUIET; }

  step(dt: number) {
    if (!this.live) return;
    this.clock += dt; fadeClock.value = this.clock;
    if (this.quiet > 0) this.quiet -= dt;
    const e = this.camera!.matrixWorld.elements;
    eye.set(e[12], e[13], e[14]);
    if (eye.distanceToSquared(this.last) > JUMP * JUMP) this.cut();
    this.last.copy(eye);
    for (const [m, c] of this.copies) {
      const im = m as unknown as THREE.InstancedMesh;
      c.held.code = this.clock;
      if (c.open) { c.open = false; c.version = im.instanceMatrix.version; c.attr.clearUpdateRanges(); c.attr.addUpdateRange(0, Math.max(1, Math.min(c.attr.count, Math.max(c.top, im.count)))); c.attr.needsUpdate = true; }
      if (this.clock > c.until || c.version !== im.instanceMatrix.version || !this.attached(m)) this.drop(m);
    }
    for (const l of this.layers.values()) l.step(this.clock);
    for (const [m, c] of this.driven) { c.code = this.clock; if (this.clock > c.until) this.undrive(m as THREE.Mesh); }
    if (this.marked.length && this.marked[0].at <= this.clock) { const due = this.marked.filter((k) => k.at <= this.clock); this.marked = this.marked.filter((k) => k.at > this.clock); for (const k of due) k.clear(); }
    if (!this.runs.size) return;
    const f = this.gpu!.frame;
    for (const r of this.runs) {
      if (r.waiting) {
        r.waited += dt;
        if (f === r.born) continue;
        if (r.seen < r.born && f > r.born + 1) { this.end(r); continue; }
        if (r.seen < r.born) continue;
        if (!r.whole) {
          if (f > r.seen + 3) { this.end(r); continue; }
          if (r.plain) r.late += dt;
          if (r.plain ? r.late > PATIENCE : r.waited > LONG_PATIENCE) { this.stats.gaveUp++; this.end(r); }
          continue;
        }
        r.waiting = false;
        if (r.from) r.from.waiting = false;
        if (r.to) r.to.waiting = false;
      }
      r.t += dt / r.span;
      if (r.t >= 1) { this.end(r); continue; }
      if (r.from) r.from.code = fadeCode(r.t, false);
      if (r.to) r.to.code = fadeCode(r.t, true);
      if (!r.halved && r.t >= 0.5) {
        r.halved = true;
        if (!r.from) this.relight(r.to!); else if (!r.to) this.unlight(r.from);
      }
    }
  }

  drawn() { if (this.gpu) this.gpu.frame++; }

  private end(r: Run) {
    if (!this.runs.delete(r)) return;
    for (const s of [r.from, r.to]) {
      if (!s) continue;
      this.relight(s);
      this.of.delete(s.root);
      const clear = () => { if (this.of.has(s.root)) return; delete s.root.userData.popFade; for (const m of s.meshes) if (!m._fade) delete m.userData.popFade; };
      if (s.arriving) this.marked.push({ at: this.clock + 0.3, clear }); else clear();
      for (const m of s.meshes) if (m._fade === s) { thinOccluder(m, false); m._fade = null; this.gpu!.count--; this.gpu!.release(m); }
    }
    r.done?.();
  }

  private unlight(s: Side) { for (const m of s.meshes) if (m.castShadow) { m.castShadow = false; s.unlit.push(m); } }
  private relight(s: Side) { for (const m of s.unlit) m.castShadow = true; s.unlit.length = 0; }

  private attached(o: THREE.Object3D) {
    let n = o;
    while (n.parent) { if (!n.visible) return false; n = n.parent; }
    return n === this.scene;
  }

  private noticeable(root: THREE.Object3D) {
    const s = boundsOf(root);
    return !s || (!s.isEmpty() && this.sees(s.center.x, s.center.y, s.center.z, s.radius));
  }

  sees(x: number, y: number, z: number, r: number) {
    const c = this.camera;
    if (!c) return false;
    if (this.aimed !== this.clock || this.aimedAt !== this.gpu!.frame) {
      this.aimed = this.clock; this.aimedAt = this.gpu!.frame;
      view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
      this.eye.setFromMatrixPosition(c.matrixWorld);
    }
    ball.center.set(x, y, z); ball.radius = r;
    if (!view.intersectsSphere(ball)) return false;
    const d = ball.center.distanceTo(this.eye);
    return d <= r || (r * c.projectionMatrix.elements[5]) / d >= LEAST;
  }


  stamp() { return this.on ? Math.fround(this.clock) : 0; }
  over(stamp: number) { return !this.on || stamp === 0 || this.clock - Math.abs(stamp) >= FADE_SECONDS; }

  copy(mesh: THREE.InstancedMesh, i: number, stamp: number, way: 'in' | 'out'): boolean {
    if (this.over(stamp) || Array.isArray(mesh.material)) return false;
    const m = mesh as unknown as Fading, n = mesh.instanceMatrix.count;
    let c = this.copies.get(m);
    if (!c) {
      if (m._fade || m._fadeRoom === false || i >= n || Object.keys(mesh.geometry.attributes).length + (mesh.instanceColor ? 3 : 2) > 8) return false;
      let attr = m._fadeCopies;
      if (!attr || attr.count < n) attr = m._fadeCopies = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      c = { attr, held: { code: 0, copies: true, waiting: false, arriving: true }, until: 0, version: -1, open: false, reorder: mesh.userData.reorder, top: attr.count };
      this.copies.set(m, c);
      if (mesh.userData.reorder) mesh.userData.reorder = false;
      m._fade = c.held; this.gpu!.count++;
    }
    if (i >= c.attr.count) return false;
    if (!c.open) { (c.attr.array as Float32Array).fill(0, 0, c.top); c.open = true; c.until = 0; c.top = 0; }
    if (i >= c.top) c.top = i + 1;
    c.attr.array[i] = way === 'in' ? stamp : -stamp;
    c.until = Math.max(c.until, way === 'in' ? stamp + FADE_SECONDS : Infinity);
    return true;
  }

  drive(mesh: THREE.Mesh, stamp: unknown, seconds = FADE_SECONDS) {
    if (!this.live || !stamp) return;
    const until = this.clock + seconds;
    const m = mesh as unknown as Fading;
    let c = this.driven.get(m);
    if (!c) {
      if (m._fade) return;
      c = { code: this.clock, copies: true, own: ownStamps(stamp), waiting: false, arriving: true, until };
      this.driven.set(m, c); m._fade = c; this.gpu!.count++;
    }
    c.until = Math.max(c.until, until);
  }
  undrive(mesh: THREE.Mesh) {
    const m = mesh as unknown as Fading;
    if (!this.driven.delete(m)) return;
    m._fade = null; this.gpu!.count--; this.gpu!.release(m);
  }

  private drop(m: Fading) {
    if (this.driven.has(m)) { this.undrive(m as THREE.Mesh); return; }
    const c = this.copies.get(m);
    if (!c) {
      for (const r of this.runs) if (m._fade === r.from || m._fade === r.to) { this.end(r); break; }
      return;
    }
    this.copies.delete(m);
    if (c.reorder) m.userData.reorder = c.reorder;
    m._fade = null; this.gpu!.count--; this.gpu!.release(m);
  }


  slice(mesh: THREE.Mesh, start: number, count: number, indices?: ArrayLike<number>): THREE.Mesh | null {
    const src = mesh.geometry, idx = indices ?? src.index?.array.subarray(start, start + count);
    if (!this.on || !idx || !idx.length || !src.attributes.position?.array?.length || !mesh.parent || Array.isArray(mesh.material) || (mesh as THREE.InstancedMesh).isInstancedMesh) return null;
    const { g, free } = borrow(src, new THREE.BufferAttribute(idx instanceof Uint16Array ? idx.slice() : Uint32Array.from(idx), 1));
    const box = (g.boundingBox = new THREE.Box3()), pos = src.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < idx.length; i++) box.expandByPoint(v.fromBufferAttribute(pos, idx[i]));
    g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const part = beside(mesh, g);
    part.castShadow = mesh.castShadow;
    mesh.parent.add(part);
    this.slices.set(part, () => { part.removeFromParent(); free(); });
    return part;
  }

  layer(mesh: THREE.Mesh): FadeLayer | null {
    const had = this.layers.get(mesh);
    if (had) return had;
    if (!this.gpu || !mesh.parent || Array.isArray(mesh.material) || (mesh as THREE.InstancedMesh).isInstancedMesh || !mesh.geometry.attributes.position) return null;
    const self = this, gpu = this.gpu!;
    const l = new FadeLayer(mesh, { get on() { return self.on; }, forget: () => { self.layers.delete(mesh); gpu.count--; }, release: (o) => gpu.release(o) });
    gpu.count++;
    this.layers.set(mesh, l);
    return l;
  }

  private unslice(o: THREE.Object3D) { const f = this.slices.get(o); if (f) { this.slices.delete(o); f(); } }
}

const OFF = new Fades();
const all = new WeakMap<object, Fades>();

export function fadesFor(ctx: Pick<Ctx, 'scene'> | null | undefined): Fades { return (ctx?.scene && all.get(ctx.scene)) || OFF; }

export function attachFades(ctx: Ctx): Fades {
  const { params, capture } = ctx.config, ask = params.get('popfade');
  if (ask === 'off' || (capture && ask === null)) return OFF;
  const f = new Fades(null, ctx.scene, ctx.camera);
  if (Number(ask) > 0) f.slow = Number(ask);
  for (const e of CUTS) ctx.events.on(e, () => f.cut());
  all.set(ctx.scene, f);
  return f;
}

export function hookFades(ctx: Ctx, f: Fades, direct?: unknown) {
  if (f !== OFF) f.bind(FadeDraws.attach(ctx.renderer, ctx.scene, ctx.camera, direct));
  return () => f.open();
}
