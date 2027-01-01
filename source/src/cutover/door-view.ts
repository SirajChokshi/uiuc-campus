import * as THREE from 'three/webgpu';
import { outlook } from '../core/outlook.ts';
import type { Ctx } from '../core/types.ts';
import { housing } from '../modules/render/inlight.ts';
import { cut, type Any } from './api.ts';
import { Carver, holder, type Carve } from './door-carve.ts';
import { doorExt, type DoorFrame } from './door-ext.ts';
import type { Faces } from './door-face.ts';
import { ROW, along, aside, eyeAt, gather, type Cover, type Eye, type Opening, type Slab } from './door-geom.ts';
import type { Hold, Keeper } from './door-ready.ts';
import { BOTH, FAR, Fader, NEAR, NONE, Splitter, TWICE, type Plan } from './door-split.ts';


export type Side = 'inside' | 'outside' | 'both' | 'twice' | 'none';
export interface DrawItem { object: THREE.Object3D; geometry: THREE.BufferGeometry }

export interface SeededFrame {
  encoder: GPUCommandEncoder;
  device: GPUDevice;
  color: GPUTexture[];
  depth: GPUTexture;
  street: { color: GPUTextureView; depth: GPUTextureView; gain: number };
  width: number; height: number;
  view: Float32Array; proj: Float32Array;
  eye: Eye;
}

export interface ViewSpec {
  interior: THREE.Object3D | THREE.Object3D[];
  openings: Opening[];
  eye?: 'auto' | Eye | ((x: number, y: number, z: number) => Eye);
  before?(x: number, y: number, z: number): void;
  split?: boolean | { outside?: boolean; inside?: boolean };
  side?(o: THREE.Object3D, root: THREE.Object3D, clear: boolean): Side | undefined;
  trim?(items: DrawItem[], clear: boolean): void;
  waits?(o: THREE.Object3D): boolean;
  sealed?: boolean;
  walls?: boolean;
  keep?: readonly Slab[];
  holds?(x: number, y: number, z: number): boolean;
  backing?: ArrayLike<number> | null;
  gain?: number;
  streetGain?: number;
  fade?: number;
  street?: 'keep' | 'auto';
  shadows?: boolean;
  carve?: Carve | null | false;
  seeded?(f: SeededFrame): void;
  drawn?(f: SeededFrame): void;
}

export type ViewState = 'waiting' | 'drawing' | 'failed' | 'replaced' | 'closed';
export type ViewEnd = 'failed' | 'replaced' | 'closed';

export interface View {
  readonly spec: ViewSpec;
  readonly eye: Eye;
  readonly cover: Cover | null;
  readonly state: ViewState;
  readonly live: boolean;
  readonly splitting: boolean;
  onEnd(fn: (why: ViewEnd) => void): () => void;
  close(): void;
}

class Shown implements View {
  spec: ViewSpec;
  eye: Eye;
  cover: Cover | null = null;
  state: ViewState = 'waiting';
  splitting = false;
  ends = new Set<(why: ViewEnd) => void>();
  get live() { return this.state === 'drawing'; }
  onEnd(fn: (why: ViewEnd) => void) {
    if (this.state !== 'waiting' && this.state !== 'drawing') { fn(this.state); return () => {}; }
    this.ends.add(fn);
    return () => { this.ends.delete(fn); };
  }
  finish(why: ViewEnd) {
    this.state = why; this.splitting = false; this.hold.release();
    const l = [...this.ends]; this.ends.clear();
    for (const f of l) { try { f(why); } catch (e) { console.warn('[door]', e); } }
  }
  hold: Hold;
  box: Cover = [-1, -1, 1, 1];
  private owner: Views;
  private of: Any = undefined;
  private rooms: ((x: number, y: number, z: number) => boolean) | undefined;
  constructor(owner: Views, spec: ViewSpec, hold: Hold, eye: Eye) { this.owner = owner; this.spec = spec; this.hold = hold; this.eye = eye; }
  get holds() {
    const s = this.spec;
    if (s.holds) return s.holds;
    if (s.carve !== this.of) { this.of = s.carve; this.rooms = holder(s.carve); }
    return this.rooms;
  }
  close() { this.owner.close(this); }
}

const TRAFFIC = /^vehicles([.:]|$)/;
const NOTHING = () => {};
const sph = new THREE.Sphere(), crop = new THREE.Matrix4(), m4 = new THREE.Matrix4(), frustum = new THREE.Frustum();

export class Views {
  readonly stats = { frames: 0, outside: 0, inside: 0, faded: 0, eye: '' as string, openings: 0 };
  readonly carver: Carver;
  readonly splitter: Splitter;
  private ctx: Ctx;
  private env: Any;
  private I: Any;
  private r: Any;
  private keeper: Keeper;
  private now: Shown | null = null;
  private fader: Fader | null = null;
  private undo: (() => void)[] = [];
  private roots: THREE.Object3D[] = [];
  private sides = new Map<Any, number>();
  private masks: (Uint8Array | undefined)[] = [];
  private frame: SeededFrame | null = null;
  private drawing = false;
  private fading = false;
  private took = false;
  private plan: Plan = { inside: false, count: 0, cover: [-1, -1, 1, 1], batches: [], fill: true, gained: false, mask: false, where: (o, c) => this.where(o, c), trim: (l, c, b) => this.trim(l, c, b) };
  private F: DoorFrame | null = null;
  private usual: ((y: number, post: () => void) => void) | null = null;
  private lining = [0, 0, 0];
  faces: Faces | null = null;
  changed: (v: View | null) => void = () => {};

  constructor(ctx: Ctx, env: Any, I: Any, keeper: Keeper) {
    this.ctx = ctx; this.env = env; this.I = I; this.r = ctx.renderer; this.keeper = keeper;
    this.carver = new Carver(ctx, I);
    this.splitter = new Splitter(this.r, ctx.scene, ctx.camera);
    keeper.fitted = (t) => (Splitter.can(this.r) ? this.splitter.prepare(t).then(() => { if (this.splitter.ready) this.splitter.fit(); }) : undefined);
  }


  get shown(): View | null { return this.now; }

  show(spec: ViewSpec): View {
    const hold = this.keeper.hold({ hurry: true });
    const was = this.now;
    const v = (this.now = new Shown(this, spec, hold, was?.eye ?? (this.playerInside() ? 'inside' : 'outside')));
    if (was) { if (was.live) v.state = 'drawing'; was.finish('replaced'); }
    else this.attach();
    void hold.ready.then((ok) => { if (!ok && this.now === v) this.close(v, 'failed'); });
    if (this.now === v) this.changed(v);
    return v;
  }

  close(v: Shown, why: ViewEnd = 'closed') {
    if (this.now !== v) return;
    this.now = null;
    this.detach();
    v.finish(why);
    if (!this.now) this.changed(null);
  }

  private playerInside() { return !!((this.ctx.services as Any).interiors?.inside ?? this.env.inside); }

  private wrap(o: Any, k: string, make: (was: Any) => Any) {
    const own = Object.hasOwn(o, k), was = o[k], f = make(was);
    let on = true;
    const mine = function (this: Any, a?: Any, b?: Any, c?: Any, d?: Any, e?: Any) { return (on ? f : was).call(this, a, b, c, d, e); };
    o[k] = mine;
    this.undo.push(() => { on = false; if (o[k] !== mine) return; if (own) o[k] = was; else delete o[k]; });
  }

  private attach() {
    const env = this.env, I = this.I, self = this, { scene, camera } = this.ctx;
    this.wrap(env, 'cross', (was) => function (within: boolean) { if (!within && self.now?.live) return; return was.call(env, within); });
    this.wrap(env, 'render', (was) => function () { self.enter(); return was.call(env); });
    this.usual = housing.draw ?? null;
    this.wrap(housing, 'draw', (was) => (y: number, post: () => void) => {
      const v = self.now;
      if (!v?.live || !env.within) return was(y, post);
      try { self.draw(y, post); } catch (e) {
        console.error('[door] the view failed', e);
        (cut.notes.errors ??= []).push(`door: ${(e as Error)?.message ?? e}`);
        self.close(v, 'failed');
      }
    });
    this.wrap(I, 'carve', (was) => () => { if (!self.carver.held) was.call(I); });
    const pipe = this.r.drawingPipeline;
    if (pipe?.project) this.wrap(pipe, 'project', (was) => function (this: Any, o: Any, cam: Any, order: Any, L: Any, clip: Any) {
      if (self.drawing && o.parent === scene && !o.isLight && self.skips(o, cam === camera ? 'main' : clip?.shadowPass ? 'shadow' : 'other')) return;
      const r = was.call(this, o, cam, order, L, clip);
      if (self.unwall && o === scene && cam === camera) for (const it of L.opaque) if (it.object._batch) self.unwall.rest?.(it.object);
      return r;
    });
  }

  private detach() {
    for (const u of this.undo.splice(0).reverse()) u();
    this.splitter.detach();
    this.fader?.free();
    this.carver.restore();
    this.sides.clear(); this.roots = [];
    this.I.post = NOTHING; this.plan.over = null; this.plan.keep = undefined;
    if (this.took) { this.took = false; if (!this.playerInside()) this.I.carve(); }
    this.I.mask?.use?.(null);
  }

  private skips(o: Any, pass: 'main' | 'shadow' | 'other') {
    const v = this.now!, F = this.F;
    if (this.I.sight.street) return this.routed ? !(this.movers(o) || !!F?.shared?.(o)) : false;
    if (pass === 'main') return this.routed && this.moved && this.movers(o);
    return pass === 'shadow' && v.eye === 'outside' && !v.spec.shadows && this.roots.includes(o);
  }
  routes(root: THREE.Object3D) { return this.routed && this.I.sight.street && this.movers(root); }
  get routing() { return this.routed && !!this.I.sight.street; }
  private routed = false;
  private unwall: Any = null;
  private moved = false;

  private movers(o: Any) {
    if (TRAFFIC.test(o.name)) return true;
    if (this.roots.includes(o)) return false;
    if (this.F?.movers) return this.F.movers(o);
    return this.fading && this.sideOf(o) === 'outside';
  }

  private enter() {
    const v = this.now, env = this.env;
    if (!v) return;
    if (!v.live) {
      if (this.keeper.state === 'off') { this.close(v, 'failed'); return; }
      if (!this.keeper.drawable) return;
      if (!this.splitter.ready && !this.splitter.broken && Splitter.can(this.r)) {
        const pass = env.indoor.rig.post.graph.pass, s = this.r.getDrawingBufferSize(new THREE.Vector2());
        pass._setupRenderTarget(this.r); pass.setSize(s.x, s.y); this.r._textures.updateRenderTarget(pass.renderTarget);
        void this.splitter.prepare(pass.renderTarget);
        return;
      }
      if (this.splitter.broken && v.spec.split !== false) { this.close(v, 'failed'); return; }
      v.state = 'drawing';
    }
    if (!env.within) { env.cross(true); env.solve(); }
  }

  private adopt(rig: Any) {
    const I = this.I;
    I.rig = rig; rig.seed = (t: THREE.RenderTarget) => I.seed(t); I.stats.buildMs = Math.round(rig.ms);
  }

  private draw(groundY: number, post: () => void) {
    const v = this.now!, s = v.spec, I = this.I, env = this.env, cam = this.ctx.camera, rig = env.indoor;
    const W = cam.matrixWorld.elements, x = W[12], y = W[13], z = W[14];
    s.before?.(x, y, z);
    if (this.now !== v) { if (this.usual) this.usual(groundY, post); else post(); return; }
    const eye = (v.eye = typeof s.eye === 'function' ? s.eye(x, y, z) : s.eye === 'inside' || s.eye === 'outside' ? s.eye : eyeAt(s.openings?.[0], x, y, z, this.playerInside(), v.holds));
    const inside = eye === 'inside';
    this.roots = this.rootsOf(s.interior);
    this.sides.clear();

    if (I.rig !== rig) this.adopt(rig);
    I.stats.frames++; this.stats.frames++; this.stats[eye]++; this.stats.eye = eye;
    I.ground = groundY;

    this.took = true;
    const c = s.carve;
    this.carver.use(c === false || !inside ? null : c ?? undefined);

    const sealed = inside && !!s.sealed;
    let split = !sealed && (typeof s.split === 'boolean' ? s.split : inside ? !!s.split?.inside : s.split?.outside ?? true);
    if (split && !this.splitter.ready) split = false;
    if (split && inside && !this.splitter.insideReady) { void this.splitter.prepareInside(); split = false; }
    v.splitting = split;
    const plan = this.plan, fill = s.backing !== null;
    const k = 0.04 + 0.08 * (env.daylight?.level ?? 1);
    this.lining[0] = k * 1.3; this.lining[1] = k * 1.22; this.lining[2] = k * 1.12;
    let list: readonly Opening[] = s.openings ?? [];
    const adjust = doorExt.opening;
    if (adjust) list = list.flatMap((o, i) => adjust(o, i, eye, v) ?? []);
    const n = gather(list, eye, W, cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, cam.near, this.splitter.table, v.box, this.masks, inside ? 1 : s.gain ?? 1, plan.batches, this.lining);
    v.cover = n ? v.box : null;
    this.stats.openings = n;

    const hooks = doorExt.hooks;
    const F: DoorFrame | null = (this.F = hooks.length ? { view: v, eye, inlight: I, env, split, mask: false, onto: null, movers: null, shared: null, cover: null, canvas: null } : null);
    if (F) for (const h of hooks) h.begin?.(F);

    if (split) {
      plan.inside = inside; plan.count = n; plan.cover = v.box; plan.fill = fill; plan.gained = false; plan.mask = !!F?.mask; plan.keep = s.keep;
      plan.over = F && hooks.some((h) => h.over) ? (p) => { for (const h of hooks) h.over?.(F, p); } : null;
      for (let i = 0; i < n; i++) {
        this.splitter.mask(i, this.masks[i]);
        if (Math.abs(this.splitter.table[i * ROW + 10] - 1) > 0.005) plan.gained = true;
        if (!fill) this.splitter.table[i * ROW + 15] = 0;
      }
      this.splitter.backing(s.backing ?? [k, k * 0.93, k * 0.85]);
    }

    const sight = I.sight, C = (globalThis as Any).__compose;
    const keep = (s.street ?? (inside ? 'auto' : 'keep')) === 'keep', thin = outlook.thin;
    const fade = Math.min(1, Math.max(0, s.fade ?? 1));
    const E: Any = cut.engine ?? I.E, app = E.app, cv = this.ctx.canvas;
    let onto: GPUTextureView | null = F?.onto ?? null;
    const mineFade = !onto && fade < 1;
    if (mineFade) {
      this.fader ??= new Fader(I.dev, E.format);
      onto = this.fader.target(cv.width, cv.height);
    }
    const gain0 = I.gain, seed0 = rig.seed, pass = rig.rig.post.graph.pass, after0 = pass.updateBefore;
    const hooked = !!(s.seeded || s.drawn);

    const M = typeof I.mask?.use === 'function' ? I.mask : null, walls = sight.walls;
    const walled = !!s.walls && inside && !split && !sealed && !onto && !hooked && !s.side && !s.waits && !this.faces?.waiting;
    let shell: Any = null;
    try {
      if (keep) outlook.thin = false;
      let shut = sealed;
      if (inside && !split && !sealed) {
        shut = sight.look(groundY);
        if (walled) { shell = walls?.shell ?? null; if (!shut && shell && M?.closed?.(shell, cam)) shut = true; }
        else if (walls) { sight.walled = false; walls.occ?.off?.(); }
      } else sight.view.update(null, x, y, z, y - groundY);
      this.unwall = walls && !walled ? walls : null;
      sight.apart = !!C?.on && typeof C.hdr === 'function' && !outlook.parked && !this.ctx.services.player?.vehicle;
      this.fading = mineFade && !!onto && sight.apart && !inside;
      this.routed = this.fading || (sight.apart && !!(F?.movers || F?.shared));
      this.moved = false;
      I.gain = gain0 * (s.streetGain ?? 1);
      if (hooked) {
        rig.seed = (t: THREE.RenderTarget) => {
          const ok = seed0(t);
          if (ok) { this.frame = this.seeded(t, eye); if (s.seeded) this.access(this.frame, s.seeded); }
          return ok;
        };
        pass.updateBefore = (f: Any) => { const r = after0(f); if (this.frame && s.drawn) this.access(this.frame, s.drawn); this.frame = null; return r; };
      }
      const room = () => {
        this.drawing = true;
        this.splitter.begin(split ? plan : null);
        try { post(); } finally { if (F) F.cover = this.splitter.covered; this.splitter.end(); this.drawing = false; }
      };
      I.post = F ? () => hooks.reduceRight<() => void>((next, h) => (h.around ? () => h.around!(F, next) : next), room)() : room;
      if (shut && !onto) { I.stats.sealed++; I.post(); }
      else {
        if (app.frame.width !== cv.width || app.frame.height !== cv.height) E.resize(cv.width, cv.height);
        const mine = I.mine, faces = this.faces?.waiting ? this.faces : null;
        M?.use(shell, cam);
        app.solo = onto || faces || this.routed || F ? {
          ...mine,
          opaque: (h: Any) => { faces?.sample(h); mine.opaque?.(h); if (F) for (const k of hooks) k.opaque?.(F, h); },
          hdr: (h: Any) => { if (this.routed) this.street(h); else mine.hdr?.(h); if (F) for (const k of hooks) k.hdr?.(F, h); },
          late: (h: Any) => { mine.late(h); if (onto) app.solo = null; },
        } : mine;
        I.drawn = false;
        this.drawing = true;
        try { E.draw(onto ?? I.target()); } finally { app.solo = null; this.drawing = false; M?.sent?.(); }
        if (!I.drawn) { this.fading = false; this.moved = false; I.post(); if (F) F.onto = null; }
      }
      let done = false;
      if (F) { F.canvas = I.target(); for (const h of hooks) if (h.end?.(F)) done = true; }
      if (!done && mineFade && onto && I.drawn) { this.fader!.mix(I.target(), 1 - fade); this.stats.faded++; }
    } finally {
      if (keep) outlook.thin = thin;
      this.unwall = null;
      I.gain = gain0; this.fading = this.routed = this.moved = false; this.frame = null; this.F = null; plan.over = null;
      if (hooked) { rig.seed = seed0; pass.updateBefore = after0; }
      sight.apart = false; sight.end();
      if (!this.now) { I.post = NOTHING; plan.keep = undefined; }
    }
  }

  private street(h: Any) {
    const I = this.I, C = (globalThis as Any).__compose, L = I.E.app.envlink;
    C.ground = I.ground;
    I.sight.street = true;
    I.sight.apart = false;
    try { this.env.asOutdoors(() => C.hdr(h), L?.active && L.apply ? () => L.apply(L) : undefined); this.moved = true; } finally { I.sight.street = false; I.sight.apart = true; }
  }

  private seeded(t: THREE.RenderTarget, eye: Eye): SeededFrame {
    const I = this.I, h = I.hook, be = this.r.backend;
    return {
      encoder: null as Any, device: I.dev, color: t.textures.map((q) => be.get(q).texture), depth: be.get(t.depthTexture).texture,
      street: { color: h.color, depth: h.depth, gain: I.base * I.gain }, width: h.width, height: h.height, view: this.viewM, proj: this.projM, eye,
    };
  }
  private viewM = new Float32Array(16);
  private projM = new Float32Array(16);

  private access(f: SeededFrame, fn: (f: SeededFrame) => void) {
    f.view.set(this.ctx.camera.matrixWorldInverse.elements); f.proj.set(this.ctx.camera.projectionMatrix.elements);
    f.encoder = f.device.createCommandEncoder({ label: 'door.access' });
    try { fn.call(this.now!.spec, f); } finally { f.device.queue.submit([f.encoder.finish()]); }
  }

  private rootsOf(i: ViewSpec['interior']): THREE.Object3D[] {
    const list = Array.isArray(i) ? i : i ? [i] : [];
    const I = (this.ctx.services as Any).interiors, g = I?.floor?.group, id = I?.inside?.building?.id;
    if (!g || !id || !list.includes(g)) return list;
    const real = this.ctx.scene.children.find((o) => o.name === `interior:${id}`);
    return real && !list.includes(real) ? [...list, real] : list;
  }

  private rootOf(o: Any) { const scene = this.ctx.scene; while (o.parent && o.parent !== scene) o = o.parent; return o; }

  private mine(o: Any, root: Any) {
    if (this.roots.includes(root)) return true;
    if (this.roots.some((q) => q.parent && q.parent !== this.ctx.scene)) for (let n = o; n && n !== root; n = n.parent) if (this.roots.includes(n)) return true;
    return false;
  }

  private sideOf(root: Any): Side {
    const v = this.now!, s = v.spec, name: string = root.name;
    const given = doorExt.side?.(root, v);
    if (given) return given;
    if (root === (this.ctx.services.player as Any)?.character?.object || root.userData.walkinShared || root.userData.walkinLeaf || name.startsWith('walkin')) return 'both';
    if (this.roots.includes(root)) return 'inside';
    if (name === 'character') {
      const e = root.matrixWorld.elements, x = e[12], y = e[13], z = e[14], o = s.openings?.[0];
      if (o) {
        const a = along(o, x, z), deep = o.deep ?? 0;
        if (a > -deep - 0.8 && a < 0.8 && Math.abs(aside(o, x, z)) < o.hw + 0.3 && Math.abs(y - (o.y - o.hh)) < 1.5) return 'both';
      }
      const holds = v.holds;
      if (holds) return holds(x, y + 1, z) ? 'inside' : 'outside';
      return o && along(o, x, z) < -(o.deep ?? 0) ? 'inside' : 'outside';
    }
    return name === 'crowd' ? 'twice' : 'outside';
  }

  private where(o: Any, clear: boolean): number {
    const s = this.now!.spec;
    if (s.waits?.(o)) return NONE;
    const root = this.rootOf(o);
    let k = s.side?.(o, root, clear);
    let w: number | undefined;
    if (k === undefined) {
      if (o.userData.walkinLeaf || o.userData.walkinShared || (o.name && o.name.startsWith('walkin-leaf:'))) return BOTH;
      if (this.nested() && this.mine(o, root)) k = 'inside';
      else if ((w = this.sides.get(root)) !== undefined) return w;
      else k = this.sideOf(root);
      w = this.map(k);
      if (!this.nested()) this.sides.set(root, w);
      return w;
    }
    return this.map(k);
  }
  private nested() { for (const q of this.roots) if (q.parent && q.parent !== this.ctx.scene) return true; return false; }

  private map(k: Side): number {
    switch (k) {
      case 'inside': return this.plan.inside ? NEAR : FAR;
      case 'outside': return this.plan.inside ? FAR : NEAR;
      case 'both': return BOTH;
      case 'twice': return TWICE;
      case 'none': return NONE;
      default: { const never: never = k; void never; return NEAR; }
    }
  }

  private trim(list: Any[], clear: boolean, R: Cover) {
    const cam = this.ctx.camera;
    const sx = 2 / Math.max(1e-3, R[2] - R[0]), sy = 2 / Math.max(1e-3, R[3] - R[1]);
    crop.set(sx, 0, 0, -((R[0] + R[2]) / 2) * sx, 0, sy, 0, -((R[1] + R[3]) / 2) * sy, 0, 0, 1, 0, 0, 0, 0, 1);
    m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(crop);
    frustum.setFromProjectionMatrix(m4, cam.coordinateSystem, (cam as Any).reversedDepth);
    let n = 0;
    for (const it of list) {
      const o = it.object, g = it.geometry;
      if (o.frustumCulled && !g.isInstancedBufferGeometry && !o.isSkinnedMesh && !o.userData.walkinRest && !o.userData.walkinSill) {
        let b: THREE.Sphere | null;
        if (o.boundingSphere !== undefined) { if (o.boundingSphere === null) o.computeBoundingSphere(); b = o.boundingSphere; }
        else { if (g.boundingSphere === null) g.computeBoundingSphere(); b = g.boundingSphere; }
        if (b && b.radius < 2000 && !frustum.intersectsSphere(sph.copy(b).applyMatrix4(o.matrixWorld))) continue;
      }
      list[n++] = it;
    }
    list.length = n;
    this.now!.spec.trim?.(list, clear);
  }
}
