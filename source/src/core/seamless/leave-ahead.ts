
import * as THREE from 'three/webgpu';
import { Occlusion } from '../occlusion.ts';
import { hasValues } from '../slim/geometry.ts';
import type { Ctx } from '../types.ts';
import { streetWay, type Way } from './leave-anchor.ts';


type Any = any;

export const WAIT = 1.5;
const SLICE = 2, REST = 12;
export const FLIGHT = 1;
export const BYTES = 128 << 20, SHADERS = 32;
const AGAIN = 4, MOVED = 8;
const BATCH = 32, COPIES = 64;

interface View { state: Any; lights: Any; lamps: Any[]; clip: Any }
interface Pass { side: THREE.Side; pass: string | null; kind: string }
export interface Aside { root: THREE.Object3D; parent: THREE.Object3D }
export interface Found { m: THREE.Mesh; size: number }
type Hidden = (b: THREE.Box3) => boolean;
type Walls = Pick<Occlusion, 'hidesBox'>;

const asides = new Set<(out: Aside[]) => void>();
export function asideForReturn(f: (out: Aside[]) => void) { asides.add(f); return () => { asides.delete(f); }; }

type Fills = (view: THREE.Frustum, walls: Walls | null) => boolean;
const filled = new WeakMap<THREE.Object3D, Fills>();
export function fillsFor(m: THREE.Object3D, f: Fills) { filled.set(m, f); }

const held = new WeakSet<object>();
export const heldForReturn = (ro: object) => held.has(ro);

const FIXED = /^(world|buildings|landmarks|heroes|nature|signage|dressing|streetlife|decals|roofwork)([.:]|$)/;

const rootOf = (o: THREE.Object3D) => { while (o.parent !== null) o = o.parent; return o; };

function kindOf(ro: Any, mat: Any, o: THREE.Object3D) {
  return `${ro.initialCacheKey}|${mat.side}|${mat.transparent}|${mat.blending}|${mat.blendSrc}|${mat.blendDst}|${mat.depthWrite}|${mat.depthTest}|${mat.colorWrite}|${mat.alphaToCoverage}|${o.matrixWorld.determinant() < 0}`;
}

function passesOf(mat: THREE.Material): { side: THREE.Side; pass: string | null }[] {
  return mat.transparent && mat.side === THREE.DoubleSide && !mat.forceSinglePass
    ? [{ side: THREE.BackSide, pass: 'backSide' }, { side: THREE.FrontSide, pass: null }]
    : [{ side: mat.side, pass: null }];
}

export function eyeAt(main: THREE.PerspectiveCamera, way: Way, ground: number, cam = new THREE.PerspectiveCamera()) {
  cam.fov = Math.max(main.fov, 60); cam.aspect = main.aspect; cam.near = 0.3; cam.far = main.far;
  cam.coordinateSystem = main.coordinateSystem;
  (cam as Any)._reversedDepth = main.reversedDepth;
  cam.layers.mask = main.layers.mask;
  cam.updateProjectionMatrix();
  cam.position.set(way.x, (way.y ?? ground) + 1.9, way.z);
  cam.rotation.set(-0.12, way.yaw ?? 0, 0, 'YXZ');
  cam.updateMatrixWorld(true);
  return cam;
}

function copySeen(m: THREE.InstancedMesh, F: THREE.Frustum, hidden: Hidden, box: THREE.Box3, at: THREE.Matrix4) {
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  for (let i = 0; i < m.count; i++) {
    m.getMatrixAt(i, at);
    box.copy(g.boundingBox!).applyMatrix4(at.premultiply(m.matrixWorld)).expandByScalar(0.3);
    if (F.intersectsBox(box) && !hidden(box)) return true;
  }
  return false;
}

export function* inView(roots: THREE.Object3D[], cam: THREE.Camera, walls: Walls | null, out: Found[]) {
  const F = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
  const eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), s = new THREE.Sphere(), box = new THREE.Box3(), at = new THREE.Matrix4();
  const hidden: Hidden = (b) => !!walls?.hidesBox(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
  const stack = roots.slice();
  let n = 0;
  while (stack.length) {
    const o = stack.pop()!;
    if (++n % (BATCH * 8) === 0) yield;
    const m = o as THREE.InstancedMesh, mat = m.material as THREE.Material, g = m.geometry as THREE.InstancedBufferGeometry;
    const asks = filled.get(o);
    if (asks) { if (g?.attributes.position?.count && mat?.visible && asks(F, walls)) out.push({ m, size: 0.05 }); continue; }
    if (!o.visible) continue;
    for (const c of o.children) stack.push(c);
    if (m.type !== 'Mesh' || !g || !mat || Array.isArray(mat) || !mat.visible || !m.layers.test(cam.layers) || !g.attributes.position?.count) continue;
    if (m.count === 0 || (g.isInstancedBufferGeometry && g.instanceCount === 0)) continue;
    if (!m.frustumCulled || (!hasValues(g.attributes.position as THREE.BufferAttribute) && !(g.boundingSphere && g.boundingBox))) { out.push({ m, size: 0.05 }); continue; }
    let b = m.boundingSphere;
    if (b === undefined) { if (!g.boundingSphere) g.computeBoundingSphere(); b = g.boundingSphere; }
    else if (!b) { m.computeBoundingSphere(); b = m.boundingSphere; }
    s.copy(b!).applyMatrix4(m.matrixWorld);
    const d = s.center.distanceTo(eye);
    if (!F.intersectsSphere(s) || s.radius < d * 0.001) continue;
    if (walls && !m.userData.noOcclude && !mat.userData.noOcclude) {
      if (m.isInstancedMesh) { if (m.count <= COPIES && !copySeen(m, F, hidden, box, at)) continue; }
      else if (!g.isInstancedBufferGeometry && s.radius < 2500) {
        if (!g.boundingBox) g.computeBoundingBox();
        const B = g.boundingBox!;
        if (m.boundingSphere !== undefined || (mat as THREE.NodeMaterial).positionNode || g.morphAttributes.position || B.min.distanceTo(B.max) / 2 < b!.radius - 0.05) s.getBoundingBox(box);
        else box.copy(B).applyMatrix4(m.matrixWorld);
        if (hidden(box.expandByScalar(0.3))) continue;
      }
    }
    out.push({ m, size: s.radius / Math.max(d, 1) });
  }
  out.sort((a, b) => b.size - a.size);
}

export class Ahead {
  readonly stats = { looked: 0, prepared: 0, built: 0, compiled: 0, bytes: 0, ms: 0, worst: 0, stays: 0 };
  private r: Any;
  private ctx: Ctx;
  private way: () => Way | null;
  private view: View | null = null;
  private job: Generator<void> | null = null;
  private from: Way | null = null;
  private clock = 0;
  private next = 0;
  private rest = 0;
  private flight = 0;
  private spent = { bytes: 0, built: 0 };
  private done = new WeakMap<object, object>();
  private kinds = new Set<string>();
  private kept: object[] = [];
  private walls: Occlusion | null = null;
  private cam = new THREE.PerspectiveCamera();
  private broken = false;

  constructor(ctx: Ctx, way: () => Way | null) {
    this.ctx = ctx; this.way = way;
    const r: Any = (this.r = ctx.renderer), list = r._renderObjects, { scene, camera } = ctx;
    const note = (items: Any[], lights: Any) => this.note(items, lights);
    r._renderObjects = function (this: unknown, items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (cam === camera && s === scene && pass === null && items.length > 0 && r._currentRenderObjectFunction === r.renderObject && r._handleObjectFunction === r._renderObjectDirect && !(ctx.services as Any).interiors?.inside) note(items, lights);
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  private note(items: Any[], lights: Any) {
    const r = this.r, was = this.view, rc = r._currentRenderContext, clip = items[0].clippingContext;
    const lamps: Any[] = r._renderLists.get(this.ctx.scene, this.ctx.camera, r.lighting).lightsArray;
    if (was && was.state.renderContext === rc && was.state.renderTarget === r._renderTarget && was.state.contextNode === r.contextNode && was.lights === lights && was.clip === clip &&
      was.lamps.length === lamps.length && was.lamps.every((l, i) => l === lamps[i])) return;
    this.view = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
    this.kinds.clear(); this.done = new WeakMap();
  }

  private stop() { this.job?.return(undefined); this.job = null; }

  tick(dt: number) {
    if (this.broken) return;
    const way = this.way();
    if (!way) {
      if (this.clock) { this.stop(); this.from = null; this.clock = 0; this.walls?.off(); for (const ro of this.kept) held.delete(ro); this.kept = []; }
      return;
    }
    if (!this.clock) {
      this.spent = { bytes: 0, built: 0 }; this.next = WAIT; this.stats.stays++;
      this.kinds.clear(); this.done = new WeakMap();
    }
    this.clock += Math.max(dt, 1e-4);
    if (!this.view || this.spent.bytes > BYTES || this.spent.built >= SHADERS) { this.stop(); return; }
    if (this.from && Math.hypot(way.x - this.from.x, way.z - this.from.z) > MOVED) { this.stop(); this.from = null; this.next = Math.max(WAIT, this.clock); }
    if (!this.job) {
      if (this.clock < this.next) return;
      this.from = { ...way };
      this.job = this.prepare(this.from);
    }
    if (this.rest > 0) { this.rest--; return; }
    if (this.flight >= FLIGHT || this.r._isDeviceLost || this.r._precompilationState) return;
    const t0 = performance.now();
    try {
      let over = false;
      do over = !!this.job.next().done;
      while (!over && this.flight < FLIGHT && performance.now() - t0 < SLICE);
      if (over) { this.job = null; this.next = this.clock + AGAIN; }
    } catch (e) {
      this.broken = true; this.job = null;
      for (const ro of this.kept) held.delete(ro);
      this.kept = [];
      console.warn('[leave] could not prepare the view outside ahead', e);
    }
    const took = performance.now() - t0;
    this.stats.ms += took; this.stats.worst = Math.max(this.stats.worst, took);
    this.rest = Math.min(REST, Math.floor(took / (SLICE * 2)));
  }

  private within<T>(v: View, f: () => T): T {
    const r = this.r, lit = v.lights.getLights().slice();
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try { return f(); } finally { r._finishPreCompile(); v.lights.setLights(lit); }
  }

  private *prepare(way: Way): Generator<void> {
    const { scene, camera, geo } = this.ctx, cam = eyeAt(camera, way, geo.height(way.x, way.z), this.cam);
    const walls = (this.walls ??= new Occlusion());
    walls.eye.copy(cam.position);
    walls.update(cam);
    yield;
    const roots = scene.children.filter((o) => FIXED.test(o.name)), aside: Aside[] = [], home = new Set<THREE.Object3D>();
    for (const f of asides) f(aside);
    for (const a of aside) {
      if (a.root.parent) continue;
      if (a.root.matrixAutoUpdate) a.root.updateMatrix();
      a.root.matrixWorld.multiplyMatrices(a.parent.matrixWorld, a.root.matrix);
      for (const c of a.root.children) c.updateMatrixWorld(true);
      roots.push(a.root); home.add(a.root);
    }
    const found: Found[] = [];
    yield* inView(roots, cam, walls.active ? walls : null, found);
    this.stats.looked += found.length;
    const todo = found.filter(({ m }) => this.done.get(m) !== m.material);
    const alive = (m: THREE.Mesh) => { const top = rootOf(m); return top === scene || home.has(top); };
    for (let i = 0; i < todo.length;) {
      const v = this.view!;
      let pick: { q: Found; mat: THREE.Material; passes: Pass[] } | null = null;
      this.within(v, () => {
        for (let n = 0; i < todo.length && n < BATCH && !pick; n++) {
          const q = todo[i++], m = q.m, mat = m.material as THREE.Material;
          if (!alive(m) || Array.isArray(mat) || !mat?.visible) continue;
          this.done.set(m, mat);
          const passes: Pass[] = [];
          for (const p of passesOf(mat)) this.sided(mat, p.side, () => {
            const ro = this.object(v, m, mat, p.pass), kind = kindOf(ro, mat, m);
            if (this.kinds.has(kind)) return;
            this.kinds.add(kind);
            if (!this.ready(ro)) passes.push({ ...p, kind });
          });
          if (passes.length) pick = { q, mat, passes };
        }
      });
      const got = pick as { q: Found; mat: THREE.Material; passes: Pass[] } | null;
      if (!got) { yield; continue; }
      try {
        while (got.passes.length) {
          if (!(yield* this.one(v, got.q, got.mat, got.passes[0], alive))) return;
          got.passes.shift();
        }
      } finally {
        if (got.passes.length) { this.done.delete(got.q.m); for (const p of got.passes) this.kinds.delete(p.kind); }
      }
    }
  }

  private sided<T>(mat: THREE.Material, side: THREE.Side, f: () => T): T { const was = mat.side; mat.side = side; try { return f(); } finally { mat.side = was; } }
  private object(v: View, m: THREE.Mesh, mat: THREE.Material, pass: Any) { return this.r._objects.get(m, mat, this.ctx.scene, this.ctx.camera, v.lights, v.state.renderContext, v.clip, pass); }
  private ready(ro: Any) { return this.r._pipelines.has(ro) && !!this.r._bindings.get(ro).initialized; }

  private compiled(ro: Any) {
    const P = this.r._pipelines;
    if (typeof P._getRenderCacheKey !== 'function' || !(P.caches instanceof Map) || !P.programs?.vertex) return false;
    const st = ro.getNodeBuilderState(), vs = P.programs.vertex.get(st.vertexShader), fs = P.programs.fragment.get(st.fragmentShader);
    return !!vs && !!fs && P.caches.has(P._getRenderCacheKey(ro, vs, fs));
  }

  private *one(v: View, { m }: Found, mat: THREE.Material, { side, pass }: Pass, alive: (m: THREE.Mesh) => boolean): Generator<void, boolean> {
    const r = this.r, g = m.geometry;
    const step = <T>(f: () => T): T => {
      const b = r.info.memory?.total ?? 0;
      try { return this.within(v, () => this.sided(mat, side, f)); } finally {
        const d = Math.max(0, (r.info.memory?.total ?? 0) - b);
        this.spent.bytes += d; this.stats.bytes += d;
      }
    };
    const ro = step(() => this.object(v, m, mat, pass));
    if (this.ready(ro)) return true;
    const ok = () => m.material === mat && m.geometry === g && alive(m) && r._objects._renderObjects.has(ro) && this.view === v;
    ro.drawRange = g.drawRange; ro.group = null;
    const fresh = !r._nodes.get(ro).nodeBuilderState && !r._nodes.nodeBuilderCache.has(r._nodes.getForRenderCacheKey(ro));
    if (fresh) { this.spent.built++; this.stats.built++; }
    if (step(() => this.compiled(ro))) return true;
    if (rootOf(m) !== this.ctx.scene) { held.add(ro); this.kept.push(ro); }
    step(() => {
      r._nodes.updateBefore(ro);
      r._geometries.updateForRender(ro);
    });
    yield;
    if (!ok()) return false;
    step(() => r._nodes.updateForRender(ro));
    const T = r._textures;
    if (typeof T?.has === 'function' && typeof T.updateTexture === 'function') for (const b of ro.getBindings()) {
      if (b.bindings[0]?.groupNode?.shared) continue;
      for (const x of b.bindings) {
        const t = x.isSampledTexture ? x.texture : null;
        if (!t || t.isRenderTargetTexture || t.isDepthTexture || t.isFramebufferTexture || T.has(t)) continue;
        yield;
        if (!ok()) return false;
        step(() => T.updateTexture(t));
      }
    }
    yield;
    if (!ok()) return false;
    const list: Promise<unknown>[] = [];
    step(() => {
      r._nodes.updateBefore(ro);
      r._bindings.updateForRender(ro);
      r._pipelines.getForRender(ro, list);
      r._nodes.updateAfter(ro);
    });
    this.stats.prepared++;
    for (const q of list) {
      this.flight++; this.stats.compiled++;
      void Promise.resolve(q).catch(() => {}).finally(() => this.flight--);
    }
    yield;
    return true;
  }
}

export function prepareReturn(ctx: Ctx, pipes: { draw(render: () => void): void; stats: { pending: number } } | null): Ahead | null {
  const r: Any = ctx.renderer;
  if (!pipes || ctx.config.capture || ctx.config.quality === 'low' || r?.backend?.isWebGPUBackend !== true) return null;
  if (typeof r._objects?.get !== 'function' || typeof r._pipelines?.getForRender !== 'function' || typeof r._renderObjects !== 'function' ||
    typeof r._getPrecompilationState !== 'function' || typeof r._beginPreCompile !== 'function' || typeof r._finishPreCompile !== 'function' || typeof r._renderLists?.get !== 'function') return null;
  const a = new Ahead(ctx, () => streetWay(ctx)), draw = pipes.draw.bind(pipes);
  let last = ctx.time;
  pipes.draw = (render) => {
    draw(render);
    const dt = ctx.time - last;
    if (dt <= 0 || (pipes.stats.pending > 0 && streetWay(ctx))) return;
    last = ctx.time;
    a.tick(dt);
  };
  return a;
}
