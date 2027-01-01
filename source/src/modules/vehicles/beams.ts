import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { sideGain, sideOn, sideWiden } from './rendering/beamside.ts';
import { GROUP, RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { ReachGlide } from './rendering/lightpop/reach.ts';
import { aimed, lampsOn } from './wreck/lamps/lamps.ts';

type N = any;
const T: N = TSL;

export interface Body { readonly position: { x: number; y: number; z: number }; readonly yaw: number; readonly size: { x: number; y: number; z: number }; sheltered?: boolean }
interface Spot { x: number; y: number; z: number }

export interface Surround {
  ground(x: number, z: number, nearY: number): number;
  wall(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): number;
  people?(x: number, z: number, r: number): readonly { position: Spot }[];
  walker?(): Spot | null;
  clock?(): number;
}

export const LENGTH = 24, SHORT = 10;
const SPREAD = 0.2;
const CAP = 64, COLS = 5, ROWS = 9, PER = COLS * ROWS, STRIDE = 17;
const LIFT = 0.04, SLACK = 0.12, PULL = 1.2;
const STEP = 0.7;
const NONE = 1e4;
const SOLID = /^(building|landmark|storefront|wall|static)$/;

const ALONG = Array.from({ length: ROWS }, (_, r) => (r / (ROWS - 1)) ** 1.3);
const from = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };

export function surroundOf(ctx: Ctx): Surround {
  return {
    ground: (x, z, y) => ctx.services.world?.groundY(x, z, y) ?? ctx.geo.height(x, z),
    wall: (x, y, z, dx, dy, dz, far) => {
      const l = Math.hypot(1, dy);
      from.x = x; from.y = y; from.z = z; dir.x = dx / l; dir.y = dy / l; dir.z = dz / l;
      const hit = ctx.physics.raycast(from, dir, far * l, GROUP.static);
      if (!hit || hit.collider.shapeType() === RAPIER.ShapeType.Cylinder || !SOLID.test(hit.tag?.kind ?? 'static')) return Infinity;
      return hit.dist / l;
    },
    people: (x, z, r) => ctx.services.pedestrians?.near(x, z, r) ?? [],
    walker: () => { const p = ctx.services.player; return p?.mode === 'foot' ? p.position : null; },
    clock: ctx.config?.capture ? undefined : () => ctx.time,
  };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Shade { at: number; lo: number; hi: number; depth: number }

export function through(s: Shade, back: number, along: number, side: number) {
  const k = side / (along + back), soft = 0.02 + along * 0.002;
  return 1 - s.depth * smooth(s.at - 0.4, s.at + 0.5, along) * smooth(s.lo - soft, s.lo + soft, k) * (1 - smooth(s.hi - soft, s.hi + soft, k));
}

function material() {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
  const a = T.attribute('beamA', 'vec4'), b = T.attribute('beamB', 'vec4'), c = T.attribute('beamC', 'vec4'), d = T.attribute('beamD', 'vec2');
  const side = a.x, along = a.y, gain = a.z, reach = a.w, back = d.y;
  const k = side.div(along.add(back)).toVar(), soft = along.mul(0.002).add(0.02).toVar();
  const left = (s: N) => T.smoothstep(s.x.sub(0.4), s.x.add(0.5), along).mul(T.smoothstep(s.y.sub(soft), s.y.add(soft), k)).mul(T.smoothstep(s.z.sub(soft), s.z.add(soft), k).oneMinus()).mul(s.w).oneMinus();
  const u = T.saturate(T.abs(k).div(SPREAD)), v = T.saturate(along.div(d.x));
  const across = T.smoothstep(0, 1, u).oneMinus();
  const fade = T.smoothstep(0, 0.16, v).mul(v.oneMinus().pow(1.8)).mul(T.smoothstep(reach.sub(1.5), reach, along).oneMinus());
  const I = across.mul(across).mul(fade).mul(left(b)).mul(left(c)).mul(gain);
  m.colorNode = T.vec4(T.vec3(0.36, 0.33, 0.28).mul(I), 1);
  return m;
}

interface Kept { x: number; z: number; fx: number; fz: number; age: number; h: Float32Array; end: number; wall: number }

export class Beams {
  readonly mesh: THREE.Mesh;
  private buf: THREE.InterleavedBuffer;
  private out = new Float32Array(CAP * PER * STRIDE);
  private n = 0;
  private around: Surround;
  private bodies: readonly Body[] = [];
  private near: Body[] = [];
  private folk: readonly { position: Spot }[] = [];
  private eye: Spot = { x: 0, y: 0, z: 0 };
  private ready = false;
  private kept = new WeakMap<object, Kept>();
  private shades: Shade[] = [{ at: NONE, lo: 0, hi: 0, depth: 0 }, { at: NONE, lo: 0, hi: 0, depth: 0 }];
  readonly last = { reach: 0, back: 0, shades: this.shades as readonly Shade[] };
  private spare: Shade = { at: NONE, lo: 0, hi: 0, depth: 0 };
  private frame = 0;
  private glide: ReachGlide | null;

  constructor(parent: THREE.Object3D, around: Surround) {
    this.around = around;
    this.glide = around.clock ? new ReachGlide(around.clock) : null;
    const g = new THREE.BufferGeometry(), idx = new Uint16Array(CAP * (COLS - 1) * (ROWS - 1) * 6);
    let o = 0;
    for (let i = 0; i < CAP; i++) for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) {
      const p = i * PER + r * COLS + c;
      idx.set([p, p + 1, p + COLS, p + 1, p + COLS + 1, p + COLS], o); o += 6;
    }
    this.buf = new THREE.InterleavedBuffer(this.out, STRIDE).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.buf, 3, 0));
    ['beamA', 'beamB', 'beamC'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buf, 4, 3 + i * 4)));
    g.setAttribute('beamD', new THREE.InterleavedBufferAttribute(this.buf, 2, 15));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material());
    Object.assign(this.mesh, { name: 'vehicles.beams', frustumCulled: false, matrixAutoUpdate: false, renderOrder: 2, visible: false });
    parent.add(this.mesh);
  }

  begin(bodies: readonly Body[], eye: Spot) { this.bodies = bodies; this.eye = eye; this.ready = false; this.frame++; this.glide?.begin(eye); }

  private gather() {
    this.ready = true;
    const { x, z } = this.eye, R = 160 + LENGTH;
    this.near.length = 0;
    for (const b of this.bodies) if (!b.sheltered && b.size.z > 2.5 && Math.abs(b.position.x - x) < R && Math.abs(b.position.z - z) < R) this.near.push(b);
    this.folk = this.around.people?.(x, z, 60) ?? [];
  }

  private offer(reach: number) {
    const s = this.spare, [p, q] = this.shades;
    if (s.at > reach || s.hi < -SPREAD * 0.8 || s.lo > SPREAD * 0.8) return reach;
    const rank = (t: Shade) => (t.depth ? t.at + (t.depth < 1 ? 100 : 0) : Infinity);
    const put = (t: Shade, f: Shade) => { t.at = f.at; t.lo = f.lo; t.hi = f.hi; t.depth = f.depth; };
    if (rank(s) < rank(p)) { if (q.depth) reach = this.cut(q, reach); put(q, p); put(p, s); }
    else if (rank(s) < rank(q)) { if (q.depth) reach = this.cut(q, reach); put(q, s); }
    else reach = this.cut(s, reach);
    return reach;
  }
  private cut(s: Shade, reach: number) { return s.depth === 1 && s.lo < SPREAD / 2 && s.hi > -SPREAD / 2 ? Math.min(reach, s.at + 0.5) : reach; }

  add(car: Body, base: THREE.Matrix4, nose: number, width: number, length: number, gain: number, dist: number) {
    if (this.n >= CAP || gain <= 0) return false;
    if (!this.ready) this.gather();
    const aim = lampsOn(car)?.aim();
    if (aim) { base = aimed(base, aim, nose); width *= aim.width; length *= 1 + Math.max(-0.35, Math.min(0.15, aim.pitch * 4)); }
    const e = base.elements, fl = Math.hypot(e[8], e[10]);
    if (fl < 0.5 || e[5] < 0.7) return false;
    const fx = -e[8] / fl, fz = -e[10] / fl, rx = -fz, rz = fx;
    const x0 = e[12] + fx * nose, z0 = e[14] + fz * nose, y0 = e[13] - (e[9] / fl) * nose;
    const back = width / SPREAD, A = this.around;

    let K = this.kept.get(car);
    if (!K) this.kept.set(car, (K = { x: Infinity, z: 0, fx: 0, fz: 0, age: this.frame, h: new Float32Array(ROWS * 3), end: length, wall: Infinity }));
    const moved = Math.hypot(K.x - x0, K.z - z0) + (1 - (K.fx * fx + K.fz * fz)) * 400;
    if (!(moved < (dist < 50 ? 0.6 : 2)) || this.frame - K.age > 90) {
      K.x = x0; K.z = z0; K.fx = fx; K.fz = fz; K.age = this.frame; K.end = length;
      let prev = y0, was = 0;
      for (let r = 0; r < ROWS; r++) {
        const d = length * ALONG[r], cx = x0 + fx * d, cz = z0 + fz * d, h = A.ground(cx, cz, prev), lim = STEP + (d - was) * 0.25;
        if (K.end < length || Math.abs(h - prev) > lim) {
          if (K.end === length) K.end = r ? was + 0.5 : 0;
          K.h[r * 3] = K.h[r * 3 + 1] = K.h[r * 3 + 2] = prev;
          continue;
        }
        const w = (d + back) * SPREAD * 0.6;
        const l = A.ground(cx - rx * w, cz - rz * w, h), q = A.ground(cx + rx * w, cz + rz * w, h);
        K.h[r * 3] = Math.abs(l - h) > STEP ? h : l; K.h[r * 3 + 1] = h; K.h[r * 3 + 2] = Math.abs(q - h) > STEP ? h : q;
        prev = h; was = d;
      }
      K.wall = K.end > 1 ? A.wall(x0, K.h[1] + 0.8, z0, fx, (prev - K.h[1]) / Math.max(was, 1), fz, K.end) : Infinity;
    }
    let reach = Math.min(K.end, K.wall);
    if (reach < 1) return false;
    if (this.glide) reach = this.glide.of(car, x0, z0, reach, length);

    for (const s of this.shades) { s.at = NONE; s.lo = s.hi = s.depth = 0; }
    const s = this.spare;
    for (const b of this.near) {
      if (b === car) continue;
      const dx = b.position.x - x0, dz = b.position.z - z0, hl = b.size.z / 2, hw = b.size.x / 2;
      const al = dx * fx + dz * fz;
      if (al < -hl || al > reach + hl || Math.abs(b.position.y - y0) > 3) continue;
      const ac = dx * rx + dz * rz;
      if (Math.abs(ac) > hl + (al + back) * SPREAD) continue;
      const ox = -Math.sin(b.yaw), oz = -Math.cos(b.yaw), ua = ox * fx + oz * fz, uc = ox * rx + oz * rz;
      let at = Infinity, far = -Infinity, lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 4; i++) {
        const p = i & 1 ? hl : -hl, q = i & 2 ? hw : -hw, a = al + ua * p - uc * q, c = ac + uc * p + ua * q;
        at = Math.min(at, a); far = Math.max(far, a);
        const k = c / (Math.max(a, 0) + back);
        lo = Math.min(lo, k); hi = Math.max(hi, k);
      }
      if (far < 0.5) continue;
      s.at = Math.max(0, at) + 0.3; s.lo = lo; s.hi = hi; s.depth = 1;
      reach = this.offer(reach);
    }
    if (dist < 50) {
      const me = A.walker?.(), n = this.folk.length;
      for (let i = 0; i <= n; i++) {
        const p = i < n ? this.folk[i].position : me;
        if (!p) continue;
        const dx = p.x - x0, dz = p.z - z0, al = dx * fx + dz * fz;
        if (al < 1 || al > reach || Math.abs(p.y - y0) > 2.5) continue;
        const k = (dx * rx + dz * rz) / (al + back), w = 0.3 / (al + back) + 0.02;
        s.at = al; s.lo = k - w; s.hi = k + w; s.depth = 0.6;
        this.offer(reach);
      }
    }
    for (const t of this.shades) if (t.depth === 1 && t.lo < -SPREAD && t.hi > SPREAD) reach = Math.min(reach, t.at + 1);

    const O = this.out, [p, q] = this.shades, E = this.eye, stop = reach < length || (this.glide && reach < length + 1.5) ? reach : NONE;
    let o = this.n++ * PER * STRIDE;
    const seen = sideOn(E, x0, y0, z0, fx, fz, length), lit = gain * sideGain(seen), more = sideWiden(seen, length);
    for (let r = 0; r < ROWS; r++) {
      const d = length * ALONG[r], w = (d + back) * SPREAD, cx = x0 + fx * d, cz = z0 + fz * d;
      const hl = K.h[r * 3], hm = K.h[r * 3 + 1], hr = K.h[r * 3 + 2];
      for (let c = 0; c < COLS; c++) {
        const u = (c / (COLS - 1)) * 2 - 1, side = u * w, t = Math.min(1, Math.abs(u) / 0.6);
        const out = side + u * more;
        let x = cx + rx * out, y = hm + ((u < 0 ? hl : hr) - hm) * t + LIFT, z = cz + rz * out;
        const ex = E.x - x, ey = E.y - y, ez = E.z - z, el = Math.hypot(ex, ey, ez) || 1;
        const pull = Math.min(PULL, el * 0.2, (SLACK * el) / Math.max(ey, 0.3)) / el;
        x += ex * pull; y += ey * pull; z += ez * pull;
        O[o] = x; O[o + 1] = y; O[o + 2] = z;
        O[o + 3] = side; O[o + 4] = d; O[o + 5] = lit; O[o + 6] = stop;
        O[o + 7] = p.at; O[o + 8] = p.lo; O[o + 9] = p.hi; O[o + 10] = p.depth;
        O[o + 11] = q.at; O[o + 12] = q.lo; O[o + 13] = q.hi; O[o + 14] = q.depth;
        O[o + 15] = length; O[o + 16] = back;
        o += STRIDE;
      }
    }
    this.last.reach = reach; this.last.back = back;
    return true;
  }

  flush() {
    const verts = this.n * PER;
    this.mesh.visible = verts > 0;
    this.mesh.geometry.setDrawRange(0, this.n * (COLS - 1) * (ROWS - 1) * 6);
    if (verts) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, verts * STRIDE); this.buf.needsUpdate = true; }
    this.n = 0;
  }
}
