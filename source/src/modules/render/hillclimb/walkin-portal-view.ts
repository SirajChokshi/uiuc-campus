



import * as THREE from 'three/webgpu';
import type { Rehearsal } from './walkin-portal-rehearse.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, abs, dot, select, type N } from '../tsl.ts';

export const MOST = 12;
export const MASK_W = 256, MASK_H = 96;

export interface Gate {
  x: number; y: number; z: number;
  nx: number; nz: number;
  hw: number; hh: number;
  deep: number;
  dressed?: boolean;
  cut: number;
  show: number;
  glass: number;
  dim?: number;
  mask?: Uint8Array;
}

export interface Backing { x: number; z: number; nx: number; nz: number; a0: number; a1: number; s0: number; s1: number; y0: number; y1: number; light: THREE.Color; wall: THREE.Color;   fill: boolean }

export const NEAR = 0, FAR = 1, BOTH = 2, TWICE = 3, NONE = 4, AFTER = 5;
export type Side = typeof NEAR | typeof FAR | typeof BOTH | typeof TWICE | typeof NONE | typeof AFTER;

type List = (items: N[], cam: N, s: N, lights: N, pass?: N) => void;

const v4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);

const safe = (v: N): N => { const q = v.toVar(), f = (c: N) => select(abs(c).lessThan(1e-5), float(1e-5), c); return vec3(f(q.x), f(q.y), f(q.z)).toVar(); };

const corners = new Float64Array(12), ORDER = [0, 1, 3, 2];

export function coverOf(g: Pick<Gate, 'x' | 'y' | 'z' | 'nx' | 'nz' | 'hw' | 'hh'>, V: ArrayLike<number>, P: ArrayLike<number>, near: number, out: number[]): boolean {
  for (let i = 0; i < 4; i++) {
    const k = ORDER[i], u = k & 1 ? g.hw : -g.hw, px = g.x - g.nz * u, py = g.y + (k & 2 ? g.hh : -g.hh), pz = g.z + g.nx * u;
    corners[i * 3] = V[0] * px + V[4] * py + V[8] * pz + V[12];
    corners[i * 3 + 1] = V[1] * px + V[5] * py + V[9] * pz + V[13];
    corners[i * 3 + 2] = V[2] * px + V[6] * py + V[10] * pz + V[14];
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (vx: number, vy: number, vz: number) => {
    const cx = (P[0] * vx + P[8] * vz) / -vz, cy = (P[5] * vy + P[9] * vz) / -vz;
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
  };
  for (let i = 0; i < 4; i++) {
    const a = i * 3, b = ((i + 1) & 3) * 3, za = corners[a + 2], zb = corners[b + 2], ia = za <= -near, ib = zb <= -near;
    if (ia) add(corners[a], corners[a + 1], za);
    if (ia !== ib) { const t = (-near - za) / (zb - za); add(corners[a] + (corners[b] - corners[a]) * t, corners[a + 1] + (corners[b + 1] - corners[a + 1]) * t, -near); }
  }
  out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1;
  return x0 <= x1;
}

export function canSplit(r: N): boolean {
  return typeof r?._renderObjects === 'function' && typeof r._renderLists?.get === 'function' && typeof r.renderObject === 'function' && typeof r.copyFramebufferToTexture === 'function';
}

export class PortalView {
  private r: N; private scene: THREE.Scene; private camera: THREE.PerspectiveCamera;
  private rows = Array.from({ length: MOST * 4 }, () => new THREE.Vector4());
  private cells = new Uint8Array(MASK_W * MASK_H * MOST);
  private atlas = new THREE.DataTexture(this.cells, MASK_W, MASK_H * MOST, THREE.RedFormat, THREE.UnsignedByteType);
  private laid: (Uint8Array | undefined)[] = [];
  private count = v4(); private eye = v4(); private fwd = v4(); private right = v4(); private up = v4(); private proj = v4(); private rect = v4(); private guard = v4();
  private room = v4(); private span = v4(); private rise = v4(); private light = v4(); private wall = v4(); private sky = v4();
  private kept: N = new THREE.DepthTexture(4, 4);
  private open: THREE.Mesh; private hold: THREE.Mesh; private back: THREE.Mesh; private sheen: THREE.Mesh;
  private unhook: (() => void) | null = null;
  private near: N[] = []; private far: N[] = []; private both: N[] = [];
  private farClear: N[] = []; private restClear: N[] = []; private restTwice: N[] = [];
  private box = [0, 0, 0, 0];
  private cleared = false;
  private holding: Rehearsal | null = null; private kept_: N[] = [];
  private glazed = false;
  private item = { object: null as N, geometry: null as N, material: null as N, group: null, clippingContext: null as N };
  private one = [this.item];
  private far_: number; private near_: number;

  side: (o: THREE.Object3D, clear: boolean) => Side = () => NEAR;
  begin: () => boolean = () => false;
  plain: () => boolean = () => false;
  trim: (far: { object: THREE.Object3D; geometry: THREE.BufferGeometry }[], clear: boolean) => void = () => {};
  veil: ((items: { object: THREE.Object3D; geometry: THREE.BufferGeometry }[], draw: () => void) => void) | null = null;
  live = false;
  usable = true;

  shading = false;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, shade?: () => N) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    const rev = !!this.r.reversedDepthBuffer;
    this.far_ = rev ? 0 : 1; this.near_ = rev ? 1 : 0;
    this.kept.minFilter = this.kept.magFilter = THREE.NearestFilter;
    this.kept.name = 'walkin.portal.depth';
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e5, -1e5, -1e5), new THREE.Vector3(1e5, 1e5, 1e5));
    const table = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup);
    this.atlas.minFilter = this.atlas.magFilter = THREE.LinearFilter; this.atlas.generateMipmaps = false; this.atlas.needsUpdate = true;
    this.atlas.name = 'walkin.portal.mask';
    const atlas = T.texture(this.atlas);
    const depthTex = T.texture(this.kept);
    const vertex = vec4(mix(this.rect.xy, this.rect.zw, T.positionGeometry.xy), 0.5, 1);
    const make = (name: string, fill: (m: N) => void) => {
      const m: N = new THREE.NodeMaterial();
      m.name = name; m.lights = false; m.fog = false; m.side = THREE.DoubleSide; m.vertexNode = vertex;
      m.depthTest = true; m.depthWrite = true; m.depthFunc = THREE.AlwaysDepth; m.blending = THREE.NoBlending;
      m.userData.weather = false;
      fill(m);
      const o = new THREE.Mesh(g, m);
      o.name = name; o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = o.receiveShadow = false;
      return o;
    };

    const look = (all: boolean) => {
      const st = T.screenUV.toVar(), ndc = vec2(st.x.mul(2).sub(1), st.y.mul(-2).add(1)).toVar();
      const ray = this.fwd.xyz.add(this.right.xyz.mul(ndc.x.sub(this.proj.x))).add(this.up.xyz.mul(ndc.y.sub(this.proj.y))).toVar();
      const d0 = depthTex.sample(st).level(0).r.toVar();
      const seen = this.proj.w.div(this.proj.z.add(d0)).toVar();
      const p = T.floor(T.screenCoordinate.xy).mod(4).toVar();
      const bayer = (v: N) => T.fract(v.x.mul(0.5).add(v.y.mul(v.y).mul(0.75)));
      const grain = bayer(p.mul(0.5).floor()).mul(0.25).add(bayer(p.mod(2))).add(1 / 32).toVar();
      const t = float(-1).toVar(), out = float(0).toVar(), face = float(0).toVar(), glass = float(0).toVar(), facing = float(1).toVar(), dim = float(0).toVar();
      Loop({ start: T.int(0), end: T.int(this.count.x), type: 'int', name: 'gi' }, ({ gi }: N) => {
        const k = gi.mul(4), A = table.element(k).toVar(), B = table.element(k.add(1)).toVar(), C = table.element(k.add(2)).toVar();
        const n = B.xy, u = vec2(n.y.negate(), n.x);
        const rel = this.eye.xyz.sub(A.xyz).toVar();
        const e = vec3(dot(rel.xz, n), dot(rel.xz, u), rel.y).toVar();
        const raw = vec3(dot(ray.xz, n), dot(ray.xz, u), ray.y).toVar();
        const d = safe(raw);
        const inv = vec3(1).div(d).toVar();
        const deep = B.w;
        const within = e.x.lessThanEqual(0).and(e.x.greaterThan(deep.negate().sub(0.02))).and(abs(e.y).lessThan(A.w.add(0.05))).and(abs(e.z).lessThan(B.z.add(0.05)));
        const tf = e.x.negate().mul(inv.x).toVar();
        const hit = e.add(d.mul(tf)).toVar();
        const enters = e.x.greaterThan(0).and(d.x.lessThan(0)).and(abs(hit.y).lessThan(A.w)).and(abs(hit.z).lessThan(B.z));
        const tc = C.x.sub(e.x).mul(inv.x);
        const clear = within.or(seen.greaterThanEqual(tc));
        If(t.lessThan(0).and(within.or(enters)).and(clear).and(grain.lessThan(C.y)), () => {
          const open = float(1).toVar();
          If(C.w.greaterThan(0.5), () => {
            const q = T.clamp(vec2(hit.y.div(A.w), hit.z.div(B.z)).mul(0.5).add(0.5), 0.5 / MASK_W, 1 - 0.5 / MASK_W);
            open.assign(atlas.sample(vec2(q.x, float(gi).add(q.y).div(MOST))).level(0).r);
          });
          const inward = d.x.lessThan(0).toVar();
          const ta = deep.negate().sub(e.x).mul(inv.x).toVar();
          const ts = select(d.y.greaterThan(0), A.w, A.w.negate()).sub(e.y).mul(inv.y).toVar();
          const ty = select(d.z.greaterThan(0), B.z, B.z.negate()).sub(e.z).mul(inv.z).toVar();
          const end = max(select(inward, ta, tf), 0).toVar();
          const side = min(ts, ty).toVar();
          const lined = deep.greaterThan(0.01).toVar();
          const wallHit = lined.and(side.lessThan(end)).and(table.element(k.add(3)).y.lessThan(0.5)).toVar();
          If(lined.and(inward.not()).and(wallHit.not()), () => { open.assign(0); });
          If(open.greaterThan(0.5), () => {
            t.assign(select(within, float(0), max(tf, 0)));
            glass.assign(C.z); facing.assign(abs(d.x).div(T.length(d))); dim.assign(table.element(k.add(3)).x);
            if (all) {
              out.assign(select(wallHit, max(side, t), float(-1)));
              face.assign(select(ts.lessThan(ty), float(1), select(d.z.greaterThan(0), float(2), float(3))));
            }
          });
        });
      });
      return { ray, d0, t, out, face, glass, facing, dim };
    };

    const both = (m: N, body: () => { z: N; c: N }) => {
      const c = T.property('vec4', 'portalC');
      m.depthNode = Fn(() => { const o = body(); c.assign(o.c); return o.z; })();
      m.fragmentNode = c;
    };
    const depthOf = (q: N) => T.clamp(this.proj.w.div(max(q, 1e-3)).sub(this.proj.z), 0, 1);
    this.open = make('walkin.portal.open', (m) => both(m, () => {
      const L = look(true);
      T.Discard(L.t.lessThan(0));
      const n = this.room.zw, u = vec2(n.y.negate(), n.x), rel = this.eye.xz.sub(this.room.xy);
      const e = vec3(dot(rel, n), dot(rel, u), this.eye.y).toVar();
      const d = safe(vec3(dot(L.ray.xz, n), dot(L.ray.xz, u), L.ray.y));
      const lo = vec3(this.span.x, this.span.z, this.rise.x), hi = vec3(this.span.y, this.span.w, this.rise.y);
      const ex = mix(lo, hi, T.step(0, d)).sub(e).div(d).toVar();
      const tb = max(min(ex.x, min(ex.y, ex.z)), L.t.add(0.5)).toVar();
      const at = e.add(d.mul(tb)).toVar();
      const hgt = T.saturate(at.z.sub(this.rise.x).div(max(this.rise.y.sub(this.rise.x), 0.5)));
      const flat = ex.z.lessThanEqual(min(ex.x, ex.y));
      const tone = select(flat, select(d.z.lessThan(0), float(0.55), float(0.8)), select(ex.x.lessThan(ex.y), float(0.75), float(0.62)).mul(mix(0.7, 1.05, hgt)));
      const lined = L.out.greaterThanEqual(0).toVar();
      const into = T.saturate(L.out.sub(L.t).mul(0.8));
      const jamb = this.wall.xyz.mul(select(L.face.greaterThan(2.5), float(1.15), select(L.face.greaterThan(1.5), float(0.6), float(0.85)))).mul(mix(1, 0.7, into));
      return { z: select(lined, depthOf(L.out), float(this.far_)), c: vec4(select(lined, jamb, this.light.xyz.mul(tone).mul(this.rise.z)), 1) };
    }));
    this.hold = make('walkin.portal.hold', (m) => {
      m.vertexNode = vec4(mix(this.guard.xy, this.guard.zw, T.positionGeometry.xy), 0.5, 1);
      m.colorWrite = false;
      both(m, () => {
        const L = look(false);
        T.Discard(L.t.greaterThanEqual(0));
        return { z: select(T.modelWorldMatrix.mul(vec4(0, 0, 0, 1)).y.greaterThan(0.5), L.d0, float(this.near_)), c: vec4(0) };
      });
    });
    this.back = new THREE.Mesh(g, this.hold.material);
    this.back.name = 'walkin.portal.back'; this.back.frustumCulled = false; this.back.matrixAutoUpdate = false;
    this.back.matrixWorld.makeTranslation(0, 1, 0);
    this.sheen = make('walkin.portal.sheen', (m) => {
      m.depthWrite = false; m.depthFunc = THREE.LessEqualDepth; m.transparent = true; m.forceSinglePass = true;
      Object.assign(m, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
      both(m, () => {
        const L = look(false), dim = shade ? max(L.dim, shade()).toVar() : L.dim;
        T.Discard(L.t.lessThan(0).or(L.glass.add(dim).lessThan(0.01)));
        const graze = L.facing.oneMinus().toVar();
        const F = float(0.06).add(graze.mul(graze).mul(graze).mul(0.6)).mul(L.glass).toVar();
        const cover = min(F.add(L.glass.mul(0.12)), 0.9).toVar();
        return { z: float(this.near_), c: vec4(this.sky.xyz.mul(F), cover.add(cover.oneMinus().mul(dim))) };
      });
    });
  }

  warm = false;
  rehearsal: Rehearsal | null = null;
  get meshes(): THREE.Mesh[] { return [this.open, this.hold, this.back, this.sheen]; }

  set(gates: readonly Gate[], room: Backing, sky: THREE.Color): boolean {
    const cam = this.camera, W = cam.matrixWorld.elements, P = cam.projectionMatrix.elements;
    const ex = W[12], ey = W[13], ez = W[14];
    this.eye.value.set(ex, ey, ez, 1);
    this.fwd.value.set(-W[8], -W[9], -W[10], 0);
    this.right.value.set(W[0] / P[0], W[1] / P[0], W[2] / P[0], 0);
    this.up.value.set(W[4] / P[5], W[5] / P[5], W[6] / P[5], 0);
    const gl = this.r.coordinateSystem !== THREE.WebGPUCoordinateSystem && !this.r.reversedDepthBuffer;
    this.proj.value.set(-P[8], -P[9], gl ? P[10] * 0.5 - 0.5 : P[10], gl ? P[14] * 0.5 : P[14]);
    let n = 0, x0 = 1, y0 = 1, x1 = -1, y1 = -1;
    this.glazed = !!this.shading;
    const V = cam.matrixWorldInverse.elements;
    for (const g of gates) {
      if (n >= MOST || g.show <= 0 || g.hw <= 0.005 || g.hh <= 0.005) continue;
      const rx = ex - g.x, ry = ey - g.y, rz = ez - g.z, a = rx * g.nx + rz * g.nz, s = rz * g.nx - rx * g.nz;
      const within = a <= 0 && a > -g.deep - 0.02 && Math.abs(s) < g.hw + 0.05 && Math.abs(ry) < g.hh + 0.05;
      if (a <= 0 && !within) continue;
      let gx0 = -1, gy0 = -1, gx1 = 1, gy1 = 1;
      if (!within && a >= cam.near * 3) {
        if (!coverOf(g, V, P, cam.near, this.box)) continue;
        [gx0, gy0, gx1, gy1] = this.box;
      }
      if (gx1 < -1 || gx0 > 1 || gy1 < -1 || gy0 > 1) continue;
      x0 = Math.min(x0, gx0); x1 = Math.max(x1, gx1); y0 = Math.min(y0, gy0); y1 = Math.max(y1, gy1);
      this.rows[n * 4].set(g.x, g.y, g.z, g.hw);
      this.rows[n * 4 + 1].set(g.nx, g.nz, g.hh, g.deep);
      this.rows[n * 4 + 2].set(g.cut, g.show >= 1 ? 2 : g.show, g.glass, g.mask ? 1 : 0);
      this.rows[n * 4 + 3].set(g.dim ?? 0, g.dressed ? 1 : 0, 0, 0);
      if (g.mask && this.laid[n] !== g.mask) { this.cells.set(g.mask, n * MASK_W * MASK_H); this.laid[n] = g.mask; this.atlas.needsUpdate = true; }
      if (g.glass + (g.dim ?? 0) > 0.01) this.glazed = true;
      n++;
    }
    this.count.value.x = n;
    if (!n) return false;
    const pad = 0.01;
    this.rect.value.set(Math.max(-1, x0 - pad), Math.max(-1, y0 - pad), Math.min(1, x1 + pad), Math.min(1, y1 + pad));
    this.guard.value.set(-1, -1, 1, 1);
    this.room.value.set(room.x, room.z, room.nx, room.nz);
    this.span.value.set(room.a0, room.a1, room.s0, room.s1);
    this.rise.value.set(room.y0, room.y1, room.fill ? 1 : 0, 0);
    this.light.value.set(room.light.r, room.light.g, room.light.b, 1);
    this.wall.value.set(room.wall.r, room.wall.g, room.wall.b, 1);
    this.sky.value.set(sky.r, sky.g, sky.b, 1);
    return true;
  }

  get cover(): THREE.Vector4 { return this.rect.value; }

  get attached() { return !!this.unhook; }

  attach() {
    if (this.unhook) return;
    const r = this.r, list: List = r._renderObjects, { scene, camera } = this;
    let on = true;
    const hook: List = (items, cam, s, lights, pass = null) => {
      if (!on || s !== scene || cam !== camera || s.overrideMaterial || r._precompilationState != null || r._currentRenderBundle || r._currentRenderObjectFunction !== r.renderObject) return list.call(r, items, cam, s, lights, pass);
      const L = r._renderLists.get(s, cam, r.lighting);
      if (items === L.opaque && pass === null) {
        const R = this.rehearsal;
        if (R && !R.over && items.length) {
          const rc = r._currentRenderContext;
          if (rc?.renderTarget && rc.depthTexture) { this.keep(rc); if (!this.live) { this.rect.value.set(-2, -2, -2, -2); this.count.value.x = 0; } R.step(lights, items[0].clippingContext ?? rc.clippingContext ?? null); }
          else R.stop();
        }
        this.holding = R && R.ready && !R.over ? R : null;
        if (!this.warm && this.plain()) { this.live = this.cleared = false; return list.call(r, this.due(items), cam, s, lights, pass); }
        return this.draw(L, (l, p = null) => list.call(r, this.due(l), cam, s, lights, p));
      }
      if (this.holding && !this.cleared) return list.call(r, this.due(items), cam, s, lights, pass);
      if (this.cleared) {
        const rest = pass !== null && items === L.transparentDoublePass ? this.restTwice : items === L.transparent ? this.restClear : null;
        if (rest) {
          if (rest === this.restClear) this.cleared = false;
          if (!rest.length) return undefined;
          if (this.live && this.veil) return this.veil(rest, () => list.call(r, rest, cam, s, lights, pass));
          return list.call(r, this.due(rest), cam, s, lights, pass);
        }
      }
      return list.call(r, items, cam, s, lights, pass);
    };
    r._renderObjects = hook;
    this.unhook = () => { on = false; if (r._renderObjects === hook) r._renderObjects = list; };
  }

  private due(items: N[]): N[] {
    const R = this.holding;
    if (!R) return items;
    let i = 0;
    while (i < items.length && !R.waits(items[i].object)) i++;
    if (i === items.length) return items;
    const out = this.kept_;
    out.length = 0;
    for (let k = 0; k < i; k++) out.push(items[k]);
    for (; i < items.length; i++) if (!R.waits(items[i].object)) out.push(items[i]);
    return out;
  }

  detach() {
    this.unhook?.(); this.unhook = null; this.live = this.cleared = false; this.holding = null; this.kept_.length = 0;
    for (const l of [this.near, this.far, this.both, this.farClear, this.restClear, this.restTwice]) l.length = 0;
  }

  free() {
    this.detach();
    if (this.kept.image.width > 4) { this.kept.dispose(); this.kept.image.width = this.kept.image.height = 4; this.kept.needsUpdate = true; }
  }

  private quad(o: THREE.Mesh, draw: (l: N[]) => void) {
    this.item.object = o; this.item.geometry = o.geometry; this.item.material = o.material;
    draw(this.one);
  }

  private clear(items: N[], twice: N[], draw: (l: N[], p?: N) => void) {
    if (!items.length) return;
    const back = twice.length ? twice.filter((i) => items.includes(i)) : twice;
    if (!back.length) { draw(items); return; }
    for (const i of back) i.material.side = THREE.BackSide;
    draw(back, 'backSide');
    for (const i of back) i.material.side = THREE.FrontSide;
    draw(items);
    for (const i of back) i.material.side = THREE.DoubleSide;
  }

  private draw(L: N, draw: (l: N[], p?: N) => void) {
    const r = this.r, rc = r._currentRenderContext;
    const { near, far, both, farClear, restClear, restTwice } = this;
    near.length = far.length = both.length = farClear.length = restClear.length = restTwice.length = 0;
    const fits = !!rc?.renderTarget && !!rc.depthTexture && !(rc.sampleCount > 1) && !rc.viewport && !rc.scissor;
    if (!fits && this.warm && rc && (!rc.renderTarget || !rc.depthTexture || rc.sampleCount > 1)) { this.usable = false; this.warm = false; }
    const live = (this.live = fits && this.begin());
    const O: N[] = L.opaque, C: N[] = L.transparent;
    for (let i = 0; i < O.length; i++) {
      const it = O[i], k = this.side(it.object, false);
      if (k === NEAR) near.push(it);
      else if (k === FAR) { if (live) far.push(it); }
      else if (k === BOTH) (live ? both : near).push(it);
      else if (k === TWICE) { near.push(it); if (live) far.push(it); }
      else if (k === AFTER) { if (live) { far.push(it); both.push(it); } else near.push(it); }
    }
    for (let i = 0; i < C.length; i++) {
      const it = C[i], k = this.side(it.object, true);
      if (k === FAR) { if (live) farClear.push(it); } else if (k !== NONE) restClear.push(it);
    }
    for (const it of L.transparentDoublePass as N[]) { const k = this.side(it.object, true); if (k !== FAR && k !== NONE) restTwice.push(it); }
    this.cleared = true;
    if (live) { this.trim(far, false); this.trim(farClear, true); }
    draw(near);
    this.item.clippingContext = O[0]?.clippingContext ?? rc.clippingContext ?? null;
    if (!live) {
      if (this.warm && fits) {
        this.keep(rc); this.rect.value.set(-2, -2, -2, -2); this.guard.value.set(-2, -2, -2, -2); this.count.value.x = 0;
        this.quad(this.hold, draw); this.quad(this.open, draw); this.quad(this.sheen, draw);
        this.warm = false;
      }
      if (!C.length) this.cleared = false;
      return;
    }
    this.keep(rc);
    r.copyFramebufferToTexture(this.kept);
    this.quad(this.hold, draw);
    this.quad(this.open, draw);
    if (far.length) draw(far);
    this.clear(farClear, L.transparentDoublePass, draw);
    this.quad(this.back, draw);
    if (this.glazed) this.quad(this.sheen, draw);
    if (both.length) draw(both);
    if (!C.length) this.cleared = false;
  }

  private keep(rc: N) {
    const K = this.kept;
    const D = rc.depthTexture;
    if (K.image.width !== rc.width || K.image.height !== rc.height || K.type !== D.type || K.format !== D.format) {
      K.image.width = rc.width; K.image.height = rc.height; K.type = D.type; K.format = D.format; K.needsUpdate = true;
    }
  }

  get bytes() { return this.kept.image.width * this.kept.image.height * 4; }
}
