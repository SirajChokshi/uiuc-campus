
import * as THREE from 'three/webgpu';
import type { Ctx, GameEvents } from '../core/types.ts';
import type { Any } from './api.ts';
import { FadeDraws, type Fading, type Held } from './portsight-fade-draws.ts';
import { fadeCode } from './portsight-fade-shader.ts';

const MOST = 128, LEAST = 0.01, PATIENCE = 1, LONG_PATIENCE = 8, QUIET = 0.5, JUMP = 60;
const CUTS = ['player:teleport', 'interior:enter', 'interior:exit', 'interior:floor'] as (keyof GameEvents)[];

export interface FadeOptions { seconds?: number; done?: () => void; always?: boolean; keepShadows?: boolean; covers?: boolean }
export interface FadeBackend { count: number; frame: number; release(o: Fading): void }

interface Run extends Held {
  root: THREE.Object3D; meshes: Fading[]; unlit: Fading[]; t: number; span: number; done: () => void;
  waited: number; late: number; born: number; seen: number; whole: boolean; plain: boolean; halved: boolean; back: boolean;
}

const sphere = new THREE.Sphere(), one = new THREE.Sphere(), view = new THREE.Frustum(), vp = new THREE.Matrix4(), eye = new THREE.Vector3();
const local = new THREE.Matrix4(), world = new THREE.Matrix4();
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
  slow = 1;
  private gpu: FadeBackend | null = null;
  private scene: THREE.Object3D | null;
  private camera: THREE.Camera | null;
  private live = false;
  private quiet = 0;
  private of = new Map<THREE.Object3D, Run>();
  private last = new THREE.Vector3(NaN, 0, 0);

  constructor(scene: THREE.Object3D | null = null, camera: THREE.Camera | null = null) { this.scene = scene; this.camera = camera; }

  get on() { return this.live && this.quiet <= 0; }
  get active() { return this.of.size; }

  open(gpu: FadeBackend | null) { this.gpu = gpu; this.live = gpu !== null; }

  appear(o: THREE.Object3D, opts?: FadeOptions) { this.start(o, true, opts); }
  vanish(o: THREE.Object3D, opts?: FadeOptions) { this.start(o, false, opts); }

  private start(root: THREE.Object3D, arriving: boolean, o: FadeOptions = {}) {
    this.finish(root);
    const done = () => { try { o.done?.(); } catch (e) { console.error('[portsight]', e); } };
    const span = (o.seconds ?? 0.5) * this.slow, gpu = this.gpu;
    if (!this.on || !gpu || !(span > 0)) { done(); return; }
    const meshes: Fading[] = [];
    root.traverse((m) => { if ((m as THREE.Mesh).isMesh) meshes.push(m); });
    if (this.of.size >= MOST || !meshes.length || !this.attached(root) || (!o.always && !this.noticeable(root))) { this.stats.skipped++; done(); return; }
    for (const m of meshes) if (m._fade) this.end(m._fade as Run);
    const r: Run = {
      root, meshes, unlit: [], t: 0, span, done, arriving, covers: o.covers, waiting: true, code: fadeCode(0, arriving),
      waited: 0, late: 0, born: gpu.frame, seen: -1, whole: true, plain: true, halved: !!o.keepShadows, back: false,
      saw: (ready, plain) => {
        if (r.seen !== gpu.frame) { r.seen = gpu.frame; r.whole = r.plain = true; }
        if (!ready) r.whole = false;
        if (!plain) r.plain = false;
      },
    };
    for (const m of meshes) { m._fade = r; gpu.count++; }
    if (!r.halved && arriving) this.unlight(r);
    this.of.set(root, r);
    this.stats.started++;
  }

  turn(o: THREE.Object3D, arriving: boolean, opts: FadeOptions = {}) {
    const r = this.of.get(o);
    if (!r) return false;
    r.done = () => { try { opts.done?.(); } catch (e) { console.error('[portsight]', e); } };
    r.back = arriving !== r.arriving;
    r.span = (opts.seconds ?? 0.5) * this.slow;
    if (r.back && r.waiting) this.end(r);
    return true;
  }

  finish(o: THREE.Object3D) { const r = this.of.get(o); if (r) this.end(r); }

  cut() { for (const r of [...this.of.values()]) this.end(r); this.quiet = QUIET; }

  step(dt: number) {
    if (!this.live) return;
    if (this.quiet > 0) this.quiet -= dt;
    eye.setFromMatrixPosition(this.camera!.matrixWorld);
    if (eye.distanceToSquared(this.last) > JUMP * JUMP) this.cut();
    this.last.copy(eye);
    if (!this.of.size) return;
    const f = this.gpu!.frame;
    for (const r of this.of.values()) {
      if (r.waiting) {
        r.waited += dt;
        if (f === r.born) continue;
        if (r.seen < r.born) { if (f > r.born + 1) this.end(r); continue; }
        if (!r.whole) {
          if (f > r.seen + 3) { this.end(r); continue; }
          if (r.plain) r.late += dt;
          if (r.plain ? r.late > PATIENCE : r.waited > LONG_PATIENCE) { this.stats.gaveUp++; this.end(r); }
          continue;
        }
        r.waiting = false;
      }
      r.t += (r.back ? -dt : dt) / r.span;
      if (r.back ? r.t <= 0 : r.t >= 1) { this.end(r); continue; }
      r.code = fadeCode(r.t, r.arriving);
      if (!r.halved && r.t >= 0.5) { r.halved = true; if (r.arriving) this.relight(r); else this.unlight(r); }
    }
  }

  drawn() { if (this.gpu) this.gpu.frame++; }

  private end(r: Run) {
    if (this.of.get(r.root) !== r) return;
    this.of.delete(r.root);
    this.relight(r);
    for (const m of r.meshes) if (m._fade === r) { m._fade = null; this.gpu!.count--; this.gpu!.release(m); }
    r.done();
  }

  private unlight(r: Run) { for (const m of r.meshes) if (m.castShadow) { m.castShadow = false; r.unlit.push(m); } }
  private relight(r: Run) { for (const m of r.unlit) m.castShadow = true; r.unlit.length = 0; }

  private attached(o: THREE.Object3D) {
    let n = o;
    while (n.parent) { if (!n.visible) return false; n = n.parent; }
    return n === this.scene;
  }

  private noticeable(root: THREE.Object3D) {
    const s = boundsOf(root), c = this.camera!;
    if (!s) return true;
    if (s.isEmpty()) return false;
    view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    if (!view.intersectsSphere(s)) return false;
    const d = s.center.distanceTo(eye.setFromMatrixPosition(c.matrixWorld));
    return d <= s.radius || (s.radius * c.projectionMatrix.elements[5]) / d >= LEAST;
  }
}

const OFF = new Fades();
const all = new WeakMap<object, Fades>();

export function fadesFor(ctx: Pick<Ctx, 'scene'> | null | undefined): Fades { return (ctx?.scene && all.get(ctx.scene)) || OFF; }

export function attachFades(ctx: Ctx): Fades {
  const { params, capture } = ctx.config, ask = params.get('popfade');
  if (ask === 'off' || (capture && ask === null)) return OFF;
  const f = new Fades(ctx.scene, ctx.camera);
  if (Number(ask) > 0) f.slow = Number(ask);
  for (const e of CUTS) ctx.events.on(e, () => f.cut());
  all.set(ctx.scene, f);
  return f;
}

export function openFades(ctx: Ctx, f: Fades, direct: Any) {
  if (f !== OFF) f.open(FadeDraws.attach(ctx.renderer, ctx.scene, ctx.camera, direct));
}
