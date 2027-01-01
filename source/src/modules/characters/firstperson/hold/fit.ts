import * as THREE from 'three/webgpu';
import type { HoldOptions, Shape } from '../api.ts';
import type { Arms, Hold } from '../types.ts';
import { bearing, finish as through, restFor, type Bearing, type Steps } from './bear.ts';
import { clamp, onto, orient, upright } from './hand.ts';
import type { Found, FoundKind } from './found.ts';
import { Hull } from './hull.ts';
import type { MealFit } from './meal.ts';
import type { PhoneGrip } from './phonegrip.ts';
import type { Skin, Skins } from './skin.ts';

export type Way = 'bar' | 'slab' | 'pinch' | 'cradle' | 'clasp' | 'hang' | 'both' | 'tray' | 'ball' | 'hose';

export interface Carry extends HoldOptions {
  way?: Way;
  most?: number;
  grip?: readonly [number, number, number];
  up?: readonly [number, number, number];
  front?: readonly [number, number, number];
  meal?: 'drink' | 'straw' | 'food' | 'dish';
  edge?: readonly [number, number, number];
  film?: boolean;
  tall?: number;
  scale?: number;
  found?: FoundKind;
  load?: boolean;
}

export interface Grasp {
  side: number;
  shape: Shape; shape2: Shape; mix: number; radius: number;
  turn: THREE.Quaternion; seat: THREE.Vector3;
  on: THREE.Vector3;
  curl?: readonly number[];
  closed?: readonly number[];
  keep?: THREE.Vector3;
  firm?: boolean;
  tap?: number;
}

export const LEAST = 0.74;

export interface Fit {
  way: Way;
  half: THREE.Vector3;
  inner: THREE.Matrix4;
  scale: number;
  grasps: Grasp[];
  inHand: THREE.Matrix4;
  edge: THREE.Vector3;
  meal?: Carry['meal'];
  film: boolean;
  rest: THREE.Vector3;
  eat?: MealFit;
  phone?: PhoneGrip;
  found?: Found;
  load?: boolean;
  borne?: { hull: Hull; hands: Bearing[] };
}

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const arr = (a: readonly number[]) => V(a[0], a[1], a[2]);

export function boundsOf(o: THREE.Object3D, out = new THREE.Box3()) {
  out.makeEmpty();
  const b = new THREE.Box3();
  const walk = (n: THREE.Object3D, to: THREE.Matrix4) => {
    const mesh = n as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
      const mat = mesh.material as THREE.Material;
      if (!(mat && !Array.isArray(mat) && mat.transparent && mat.depthWrite === false)) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox && !mesh.geometry.boundingBox.isEmpty()) out.union(b.copy(mesh.geometry.boundingBox).applyMatrix4(to));
      }
    }
    for (const c of n.children) {
      if (!c.visible) continue;
      if (c.matrixAutoUpdate) c.updateMatrix();
      walk(c, new THREE.Matrix4().multiplyMatrices(to, c.matrix));
    }
  };
  walk(o, new THREE.Matrix4());
  if (out.isEmpty()) out.set(V(-0.04, -0.04, -0.04), V(0.04, 0.04, 0.04));
  return out;
}

function pointsOf(o: THREE.Object3D, most = 400) {
  const list: [THREE.BufferAttribute | THREE.InterleavedBufferAttribute, THREE.Matrix4][] = [];
  let total = 0;
  const walk = (n: THREE.Object3D, to: THREE.Matrix4) => {
    const mesh = n as THREE.Mesh, P = mesh.isMesh ? mesh.geometry?.attributes.position : undefined;
    if (P) { list.push([P, to]); total += P.count; }
    for (const c of n.children) if (c.visible) { if (c.matrixAutoUpdate) c.updateMatrix(); walk(c, to.clone().multiply(c.matrix)); }
  };
  walk(o, new THREE.Matrix4());
  const out: THREE.Vector3[] = [], step = Math.max(1, Math.floor(total / most));
  for (const [P, to] of list) for (let i = 0; i < P.count; i += step) out.push(V().fromBufferAttribute(P, i).applyMatrix4(to));
  return out;
}

const KINDS: [RegExp, Way][] = [
  [/hose|nozzle|pole|staff/i, 'hose'],
  [/ball/i, 'ball'],
  [/phone|book$|tablet|map|paper|card|flyer|letter|note|clipboard|folder|menu/i, 'slab'],
  [/key|coin|pen\b|ticket|chip/i, 'pinch'],
  [/bag|lantern|bucket|briefcase|toolbox|kit|basket|pail|kettle/i, 'both'],
  [/tray|pizza|plate|platter|stack|books/i, 'tray'],
  [/box|parcel|crate|package|cake|cargo|load|case/i, 'both'],
  [/drink|cup|mug|bottle|can\b|glass|umbrella|handle|torch|stick|tube|cone|coffee/i, 'bar'],
];

export function wayFor(size: THREE.Vector3, o: Carry): Way {
  if (o.way) return o.way;
  const big = Math.max(size.x, size.y, size.z), wide = Math.max(size.x, size.z), thin = Math.min(size.x, size.y, size.z);
  let way: Way | undefined;
  if (o.kind) for (const [re, w] of KINDS) if (re.test(o.kind)) { way = w; break; }
  if (way === 'slab' && big > 0.34) way = 'both';
  if (way === 'both' && big < 0.16) way = 'cradle';
  if (way === 'tray' && big < 0.16) way = 'cradle';
    if (way === 'ball' && big < 0.13) way = 'cradle';
  if (!way) {
    if (o.shape === 'phone') way = 'slab';
    else if (o.shape === 'pinch' || o.shape === 'dart') way = 'pinch';
    else if (o.shape === 'ball') way = 'ball';
    else if (o.shape === 'cup' || o.shape === 'grip' || o.shape === 'grip_wide') way = 'bar';
    else if (o.radius) way = 'bar';
    else if (big < 0.06) way = 'pinch';
    else if (thin < big * 0.28 && big < 0.3 && size.y !== thin) way = 'slab';
    else if (wide < 0.11 && size.y > wide * 1.2) way = 'bar';
    else if (big < 0.2) way = 'cradle';
    else if (size.y < wide * 0.35) way = 'tray';
    else way = 'both';
  }
  if (o.side === 'both' && way !== 'both' && way !== 'tray' && way !== 'ball' && way !== 'hose') way = size.y < wide * 0.35 ? 'tray' : 'both';
  if ((o.side === 'left' || o.side === 'right') && (way === 'both' || way === 'tray' || way === 'ball' || way === 'hose')) way = way === 'hose' ? 'bar' : 'cradle';
  return way;
}


type Solid = (x: number, y: number, z: number) => number;
function probe(s: Skin, d: Solid, cx: number, cy: number, cz: number, out: { deep: number; touch: number }) {
  let deep = 0, touch = 0;
  const p = s.pts;
  for (let i = 0; i < s.n * 3; i += 3) {
    const g = d(p[i] - cx, p[i + 1] - cy, p[i + 2] - cz);
    if (g < 0) { if (-g > deep) deep = -g; }
    else if (g < 0.012) touch++;
  }
  out.deep = deep; out.touch = touch;
  return out;
}
const pr = { deep: 0, touch: 0 };

function clear(s: Skin | null, seat: THREE.Vector3, n: THREE.Vector3, d: Solid, settle: boolean) {
  if (!s) return seat;
  const at = (t: number) => probe(s, d, seat.x + n.x * t, seat.y + n.y * t, seat.z + n.z * t, pr).deep;
  if (!settle && at(0) < 0.006) return seat;
  let t = 0.1;
  while (t > -0.06 && at(t - 0.01) < 0.0025) t -= 0.01;
  for (let i = 0; i < 4 && at(t - 0.0025) < 0.0025; i++) t -= 0.0025;
  return seat.addScaledVector(n, t);
}

function nest(s: Skin | null, seat: THREE.Vector3, axis: THREE.Vector3, n: THREE.Vector3, d: Solid) {
  if (!s || probe(s, d, seat.x, seat.y, seat.z, pr).deep < 0.006) return seat;
  const along = V().crossVectors(axis, n).normalize();
  let best = Infinity, bu = 0, bv = 0;
  const tryAt = (u: number, w: number) => {
    probe(s, d, seat.x + n.x * u + along.x * w, seat.y + n.y * u + along.y * w, seat.z + n.z * u + along.z * w, pr);
    const cost = pr.deep * 4000 + (pr.deep > 0.004 ? 40 : 0) - pr.touch * 0.6 + Math.hypot(u, w) * 300;
    if (cost < best) { best = cost; bu = u; bv = w; }
  };
  for (let u = -0.02; u <= 0.071; u += 0.01) for (let w = -0.03; w <= 0.061; w += 0.01) tryAt(u, w);
  const u0 = bu, w0 = bv;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) tryAt(u0 + i * 0.005, w0 + j * 0.005);
  return seat.addScaledVector(n, bu).addScaledVector(along, bv);
}

const barSolid = (axis: THREE.Vector3, r: number, half: number): Solid => (x, y, z) => {
  const a = x * axis.x + y * axis.y + z * axis.z;
  if (Math.abs(a) > half) return 1;
  return Math.sqrt(Math.max(0, x * x + y * y + z * z - a * a)) - r;
};
const ballSolid = (r: number): Solid => (x, y, z) => Math.sqrt(x * x + y * y + z * z) - r;
const boxSolid = (m: THREE.Matrix4, h: THREE.Vector3): Solid => {
  const e = m.elements;
  return (x, y, z) => {
    const a = Math.abs(x * e[0] + y * e[1] + z * e[2]) - h.x, b = Math.abs(x * e[4] + y * e[5] + z * e[6]) - h.y, c = Math.abs(x * e[8] + y * e[9] + z * e[10]) - h.z;
    return Math.max(a, b, c);
  };
};

interface Ctx2 { arms: Arms; skins: Skins | null }
const skinOf = (c: Ctx2, g: Grasp) => (c.skins && c.skins.has(g.shape) ? c.skins.of(g.shape, g.shape2, g.mix, g.radius, g.curl) : null);
const flip = (v: THREE.Vector3, side: number) => { if (!side) v.x = -v.x; return v; };

function grasp(side: number, shape: Shape, shape2: Shape = shape, mix = 0, radius = 0): Grasp {
  return { side, shape, shape2, mix, radius, turn: new THREE.Quaternion(), seat: V(), on: V() };
}
const holdOf = (c: Ctx2, g: Grasp): Hold => c.arms.hold(1, g.shape, g.radius || undefined);

function wrap(c: Ctx2, side: number, r: number, half: number, on: THREE.Vector3, up: THREE.Vector3, palm: THREE.Vector3, shape?: Shape) {
  const g = grasp(side, shape ?? (r < 0.026 ? 'grip' : r < 0.037 ? 'grip_wide' : 'cup'), undefined, 0, r);
  const h = holdOf(c, g), axis = h.axis.clone().normalize(), n = h.normal.clone().normalize();
  if (axis.x > 0) axis.negate();
  g.seat.copy(h.at);
  const q = onto(axis, n, flip(up.clone(), side), flip(palm.clone(), side), new THREE.Quaternion());
  nest(skinOf(c, g), g.seat, axis, n, barSolid(axis, r, Math.min(half, 0.08)));
  return finish(g, q, on);
}

function lay(c: Ctx2, side: number, shape: Shape, shape2: Shape, k: number, on: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, half: THREE.Vector3, ball = 0, along = -0.075, round = false) {
  const g = grasp(side, shape, shape2, k);
  const fR = flip(fingers.clone(), side), pR = flip(palm.clone(), side);
  const q = onto(V(0, 0, -1), V(0, -1, 0), fR, pR, new THREE.Quaternion());
  const inv = new THREE.Matrix4().makeRotationFromQuaternion(q.clone().invert());
  const h = c.arms.hold(1, 'ball'), depth = Math.max(0.012, -h.at.y - h.radius);
  const n = V(0, -1, 0);
  const reach = ball || Math.abs(half.x * inv.elements[1]) + Math.abs(half.y * inv.elements[5]) + Math.abs(half.z * inv.elements[9]);
  g.seat.set(0, -(Math.min(depth, 0.025) + reach), along);
  const s = skinOf(c, g);
  if (ball && shape === 'ball' && !k) {
    g.seat.copy(h.at).addScaledVector(h.normal, ball - h.radius);
    clear(s, g.seat, h.normal, ballSolid(ball), false);
  } else if (s) {
    const e = inv.elements;
    clear(s, g.seat, n, ball ? ballSolid(ball) : round ? barSolid(V(e[4], e[5], e[6]), Math.max(half.x, half.z), half.y) : boxSolid(inv, half), true);
  }
  return finish(g, q, on);
}

function finish(g: Grasp, qR: THREE.Quaternion, on: THREE.Vector3) {
  g.on.copy(on);
  g.turn.copy(qR);
  if (!g.side) { g.turn.set(qR.x, -qR.y, -qR.z, qR.w); g.seat.x = -g.seat.x; }
  return g;
}

type Body = (x: number, y: number, z: number) => number;
const drum = (r: number, y0: number, y1: number, soft = 0): Body => (x, y, z) => {
  const a = Math.hypot(x, z) - (r - soft), b = Math.abs(y - (y0 + y1) / 2) - ((y1 - y0) / 2 - soft);
  return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - soft;
};
const J = [V(), V(), V(), V()], jp = V();

interface Hold2 {
  shape: Shape; shape2?: Shape; k?: number; r?: number;
  seat: THREE.Vector3; at: THREE.Vector3; out: THREE.Vector3;
  lo?: number; hi?: number; free?: number; thumb?: [number, number, number];
  pre?: number; root?: number;
  sink?: number;
}

function close(sk: Skins, d: Body, H: Hold2) {
  const curl = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i++) {
    const [lo, hi, free] = i === 4 ? H.thumb ?? [-0.6, 0.8, 0] : [H.lo ?? -0.5, H.hi ?? 0.6, H.free ?? 0];
    const rad = sk.thick * (i === 4 ? 1.2 : 1);
    const gap = (c: number) => {
      sk.finger(i, c, J);
      let g = 1;
      for (let j = 1; j < 3; j++) for (let t = 0.25; t <= 1; t += 0.25) { jp.lerpVectors(J[j], J[j + 1], t); g = Math.min(g, d(jp.x, jp.y, jp.z) - rad + (H.sink ?? 0)); }
      return g;
    };
    let from = 0, most = -1;
    const N = 30, at = (n: number) => lo + ((hi - lo) * n) / N;
    for (let n = 0; n <= N; n++) { const g = gap(at(n)); if (g > most) { most = g; from = n; } if (g > 0.002) break; }
    let c = at(from), met = most < 0.002, near = most, best = c;
    for (let n = from + 1; n <= N && most >= 0; n++) {
      const g = gap(at(n));
      if (g < 0) { met = true; break; }
      c = at(n);
      if (g < near) { near = g; best = c; }
    }
    curl[i] = Math.round((met ? c : i === 4 ? best : free) * 50) / 50;
  }
  return curl;
}

function clasp(c: Ctx2, side: number, body: Body, fingers: THREE.Vector3, palm: THREE.Vector3, H: Hold2, shrinks = false) {
  const g = grasp(side, H.shape, H.shape2 ?? H.shape, H.k ?? 0, H.r ?? 0);
  const q = onto(V(0, 0, -1), V(0, -1, 0), fingers, palm, new THREE.Quaternion());
  const e = new THREE.Matrix4().makeRotationFromQuaternion(q).elements, m = side ? 1 : -1;
  const at = H.at.clone(), out = H.out.clone().normalize();
  const d: Body = (x, y, z) => {
    x -= H.seat.x; y -= H.seat.y; z -= H.seat.z;
    return body(m * (e[0] * x + e[4] * y + e[8] * z + at.x), e[1] * x + e[5] * y + e[9] * z + at.y, e[2] * x + e[6] * y + e[10] * z + at.z);
  };
  const sk = c.skins && c.skins.has(g.shape) ? c.skins : null;
  const L = sk?.palm ?? 0.085;
  H = { ...H, seat: V(H.seat.x * L, H.seat.y * L, -H.seat.z * L) };
  const sink = 0.002 + (H.sink ?? 0);
  if (sk) {
    const pre = H.pre ?? -0.3, s = sk.of(g.shape, g.shape2, g.mix, g.radius, [pre, pre, pre, pre, -0.6]);
    const deep = () => {
      let w = 0;
      for (let i = 0; i < s.n; i++) {
        if (s.digit[i] === 4) continue;
        const z = s.pts[i * 3 + 2];
        if (s.digit[i] >= 0 && z < -sk.palm * (H.root ?? 1.4)) continue;
        const v = d(s.pts[i * 3], s.pts[i * 3 + 1], z); if (v < w) w = v;
      }
      return -w;
    };
    at.addScaledVector(out, 0.1);
    for (let i = 0; i < 40; i++) { at.addScaledVector(out, -0.005); if (deep() > sink) { at.addScaledVector(out, 0.005); break; } }
    for (let i = 0; i < 5; i++) { at.addScaledVector(out, -0.001); if (deep() > sink) { at.addScaledVector(out, 0.001); break; } }
    sk.try(g.shape, g.shape2, g.mix, g.radius);
    g.curl = close(sk, d, H);
    if (shrinks) {
      const keep = at.clone().addScaledVector(out, -Math.max(0, d(H.seat.x, H.seat.y, H.seat.z)));
      keep.x *= m;
      g.keep = keep;
      const less: Body = (x, y, z) => {
        x -= H.seat.x; y -= H.seat.y; z -= H.seat.z;
        const X = m * (e[0] * x + e[4] * y + e[8] * z + at.x), Y = e[1] * x + e[5] * y + e[9] * z + at.y, Z = e[2] * x + e[6] * y + e[10] * z + at.z;
        return body(keep.x + (X - keep.x) / LEAST, keep.y + (Y - keep.y) / LEAST, keep.z + (Z - keep.z) / LEAST) * LEAST;
      };
      g.closed = close(sk, less, { ...H, hi: (H.hi ?? 0.6) + 0.25 }).map((v, i) => Math.min(0.9, Math.max(v, g.curl![i] + 0.15)));
    }
  } else at.addScaledVector(out, 0.02);
  g.seat.copy(H.seat);
  at.x *= m;
  return finish(g, q, at);
}

function phoneGrip(c: Ctx2, side: number, half: THREE.Vector3, on: THREE.Vector3) {
  const g = grasp(side, 'phone'), h = holdOf(c, g);
  const n = h.normal.clone().normalize(), top = h.axis.clone().normalize();
  if (top.z > 0) top.negate();
  const tq = onto(top, n, V(0, 1, 0), V(0, 0, 1), new THREE.Quaternion()), inv = tq.clone().invert();
  g.seat.copy(h.at);
  const sk = c.skins && c.skins.has('phone') ? c.skins : null;
  if (sk) {
    sk.try('phone');
    const loc = (p: THREE.Vector3, seat: THREE.Vector3) => p.clone().sub(seat).applyQuaternion(tq);
    const rest = V(half.x * 0.6, -half.y * 0.62, 0);
    let best = Infinity, bc = 0; const shift = V();
    const own = loc(sk.finger(4, 0, J)[3], h.at), clear0 = Math.abs(own.x) > half.x * 0.55 || own.y < -half.y * 0.4;
    if (!clear0) for (let cu = -1; cu <= 0.61; cu += 0.05) {
      const q = loc(sk.finger(4, cu, J)[3], h.at);
      for (let sx = -0.012; sx <= 0.0081; sx += 0.004) for (let sy = 0; sy <= 0.0301; sy += 0.005) {
        const miss = Math.hypot(q.x - sx - rest.x, q.y - sy - rest.y);
        const cost = miss * 3 + Math.hypot(sx * 2, sy) * 1.3 + Math.abs(cu) * 0.008 + (q.z < half.z ? 0.1 : 0);
        if (cost < best) { best = cost; bc = cu; shift.set(sx, sy, 0); }
      }
    }
    g.seat.add(shift.applyQuaternion(inv));
    bc = Math.round(bc * 20) / 20;
    if (clear0) {
      let low = Infinity;
      for (let cu = -0.3; cu <= 0.41; cu += 0.05) {
        const q = loc(sk.finger(4, cu, J)[3], g.seat), d = Math.abs(q.x - (half.x - 0.008)) + Math.abs(cu) * 0.005;
        if (d < low) { low = d; bc = Math.round(cu * 20) / 20; }
      }
    }
    const curl = [0, 0, 0, 0, bc];
    for (let i = 0; i < 4; i++) {
      const tip = loc(sk.finger(i, 0, J)[3], g.seat);
      if (Math.abs(tip.y) > half.y) continue;
      if (tip.x < -half.x - 0.008) {
        let pick = 0;
        for (let cu = 0.02; cu <= 0.2; cu += 0.02) { if (loc(sk.finger(i, cu, J)[3], g.seat).x > -half.x - 0.004) break; pick = cu; }
        curl[i] = Math.round(pick * 50) / 50;
        continue;
      }
      if (tip.x < -half.x + 0.006 || tip.z < 0) continue;
      let pick = 0, low = Infinity;
      for (let cu = -0.5; cu <= 0.31; cu += 0.05) {
        sk.finger(i, cu, J);
        let cost = Math.abs(cu) * 0.02;
        for (let k = 1; k < 4; k++) {
          const q = loc(J[k], g.seat);
          const inside = Math.min(half.x - Math.abs(q.x), half.y - Math.abs(q.y), half.z + sk.thick - Math.abs(q.z));
          if (inside > 0) cost += inside * 4;
          if (q.z > 0 && q.x > -half.x + 0.006 && Math.abs(q.y) < half.y) cost += (q.x + half.x) * 2;
        }
        const q = loc(J[3], g.seat);
        cost += Math.abs(q.x + half.x) * 0.5;
        if (cost < low) { low = cost; pick = cu; }
      }
      curl[i] = Math.round(pick * 20) / 20;
    }
    const from = loc(sk.finger(4, bc, J)[3], g.seat), tapAt = V(Math.min(from.x - 0.02, 0.004), from.y - 0.015, 0);
    let tc = bc, near = Infinity;
    for (let cu = Math.max(-1, bc - 0.6); cu <= Math.min(0.8, bc + 0.6); cu += 0.05) {
      const q = loc(sk.finger(4, cu, J)[3], g.seat), d = Math.hypot(q.x - tapAt.x, (q.y - tapAt.y) * 0.6) + (q.z < half.z + 0.004 ? 0.1 : 0);
      if (d < near) { near = d; tc = cu; }
    }
    g.curl = curl;
    g.tap = tc;
  }
  return finish(g, tq, on);
}

function pinch(c: Ctx2, side: number, on: THREE.Vector3, fingers: THREE.Vector3, palm: THREE.Vector3, shape: Shape = 'pinch') {
  const g = grasp(side, shape);
  const q = onto(V(0, 0, -1), V(0, -1, 0), flip(fingers.clone(), side), flip(palm.clone(), side), new THREE.Quaternion());
  pinchPoint(c.arms, c.skins, g.seat);
  return finish(g, q, on);
}

export function pinchPoint(arms: Arms, sk: Skins | null, out: THREE.Vector3) {
  out.copy(arms.hold(1, 'pinch').at);
  const s = sk?.has('pinch') ? sk.of('pinch') : null;
  if (s) { const mid = s.tips.index.clone().lerp(s.tips.thumb, 0.5); if (mid.distanceTo(out) > 0.03) out.copy(mid); }
  return out;
}

function frameFor(way: Way, size: THREE.Vector3, o: Carry) {
  let up = V(0, 1, 0), front = V(0, 0, 1);
  const ax = [size.x, size.y, size.z], unit = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
  const order = [0, 1, 2].sort((a, b) => ax[a] - ax[b]);
  if (way === 'slab' || way === 'pinch') { up = unit[order[2]].clone(); front = unit[order[0]].clone(); }
  else if (way === 'hose') { front = unit[order[2]].clone().negate(); up = order[2] === 1 ? V(0, 0, 1) : V(0, 1, 0); }
  else if (way === 'bar' && size.y < Math.max(size.x, size.z) * 0.6) { up = unit[order[2]].clone(); front = order[0] === 1 ? V(0, 1, 0) : unit[order[0]].clone(); }
  else if ((way === 'both' || way === 'tray') && size.z > size.x * 1.15) front = V(1, 0, 0);
  if (o.up) up = arr(o.up);
  if (o.front) front = arr(o.front);
  else if (o.up && Math.abs(up.clone().normalize().z) > 0.9) front = V(0, 1, 0);
  return upright(up, front, new THREE.Quaternion());
}

export function fit(item: THREE.Object3D, o: Carry, arms: Arms, skins: Skins | null): Fit { return through(fitting(item, o, arms, skins)); }
export function* fitting(item: THREE.Object3D, o: Carry, arms: Arms, skins: Skins | null): Steps<Fit> {
  const c: Ctx2 = { arms, skins };
  const box = boundsOf(item), raw = box.getSize(V()), mid = box.getCenter(V());
  let scale = o.scale ?? (item.scale.x || 1);
  const big = Math.max(raw.x, raw.y, raw.z) * scale;
  if (o.most && big > o.most) scale *= o.most / big;
  else if (!o.most && big > 0.75 && !/hose|umbrella|guitar/i.test(o.kind ?? '')) scale *= 0.6 / big;
  if (o.tall && raw.y * scale > o.tall) scale = o.tall / raw.y;
  const way = wayFor(raw.clone().multiplyScalar(scale), o);
  const q = frameFor(way, raw, o), inv = q.clone().invert();
  const inner = new THREE.Matrix4().compose(V(), inv, V(scale, scale, scale)).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z));
  const cb = box.clone().applyMatrix4(inner), half = cb.getSize(V()).multiplyScalar(0.5);
  const toC = (a: readonly number[]) => arr(a).applyMatrix4(inner);
  const side = o.side === 'left' ? 0 : 1, x = side ? 1 : -1;
  const G: Grasp[] = [];
  let borne: Fit['borne'];
  const rest = V(x * 0.15, -0.17, 0.42);
  const given = o.grip ? toC(o.grip) : null;
  const pts = way === 'bar' || way === 'hose' || way === 'hang' ? pointsOf(item).map((p) => p.applyMatrix4(inner)) : [];
  const girth = (y: number, cx = 0, cz = 0) => {
    let r = 0;
    for (const p of pts) if (Math.abs(p.y - y) < 0.035) r = Math.max(r, Math.hypot(p.x - cx, p.z - cz));
    return r || Math.min(half.x, half.z);
  };

  switch (way) {
    case 'bar': {
      const on = given ?? V(0, half.y > 0.12 ? -half.y * 0.35 : -half.y * 0.15, 0);
      let r = clamp(o.radius ?? girth(on.y, on.x, on.z), 0.012, 0.07);
      if (o.meal) {
        let best = r, gap = 0.008;
        for (const s of ['grip_wide', 'cup'] as const) { const own = c.arms.hold(1, s).radius; if (own > 0 && Math.abs(own - r) < gap) { gap = Math.abs(own - r); best = own; } }
        r = best;
      }
      G.push(wrap(c, side, r, half.y, on, V(0, 1, 0), V(-x, 0.05, 0.6), o.shape));
      rest.set(x * 0.13, -0.14 - Math.max(0, half.y - 0.08) * 0.6, 0.37);
      if (half.y > 0.2) rest.set(x * 0.2, -0.22 - on.y, 0.4);
      break;
    }
    case 'slab': {
      if (half.x > 0.06 || o.shape === 'pinch') {
        const on = given ?? V(x * half.x * 0.55, -half.y * 0.8, 0);
        G.push(pinch(c, side, on, V(-x * 0.35, 0.9, -0.2), V(-x * 0.5, 0.1, -0.85)));
        rest.set(x * 0.12, -0.14, 0.36 + half.y);
      } else {
        G.push(phoneGrip(c, side, half, given ?? V()));
        rest.set(x * 0.09, -0.11, 0.32);
      }
      break;
    }
    case 'pinch': {
      const on = given ?? V(x * half.x * 0.3, -half.y * 0.6, 0);
      G.push(pinch(c, side, on, o.meal ? V(-x * 0.6, 0.75, 0.1) : V(-x * 0.4, 0.85, -0.35), o.meal ? V(-x * 0.5, -0.3, -0.8) : V(-x * 0.6, 0, -0.8), o.shape === 'dart' ? 'dart' : 'pinch'));
      rest.set(x * 0.11, -0.14, 0.38);
      break;
    }
    case 'clasp': {
      const body = drum(half.x * 0.97, -half.y, half.y, Math.min(half.y, half.x) * 0.7), P = V(-0.65, 0.75, 0.2);
      G.push(clasp(c, side, body, V(-0.65, 0.65, -0.4), P, { shape: 'cup', shape2: 'ball', k: 0.2, seat: V(0, -0.22, 0.6), at: given ? V(given.x * x, given.y, given.z) : V(half.x * 0.55, -half.y * 0.7, half.z * 0.1), out: P.clone().negate(), lo: -0.8, hi: 0.6, free: 0.2, thumb: [-1, 0.8, 0], pre: -0.8, sink: 0.01, root: 1.2 }, true));
      rest.set(x * 0.11, -0.14, 0.36);
      break;
    }
    case 'hang': {
      let on = given;
      if (!on) {
        let top = -Infinity; for (const p of pts) top = Math.max(top, p.y);
        on = V(); let n = 0;
        for (const p of pts) if (p.y > top - 0.015) { on.add(p); n++; }
        if (n) on.divideScalar(n);
        on.y = (n ? top : half.y) - 0.008;
      }
      const g = grasp(side, 'grip', 'grip', 0, o.radius ?? 0), h = holdOf(c, g);
      const bar = h.axis.clone().normalize(); if (bar.x > 0) bar.negate();
      const q = onto(V(0, 0, -1), V(0, -1, 0), V(-0.35, 0.7, -0.6), V(-0.6, -0.6, -0.4), new THREE.Quaternion());
      g.seat.copy(h.at);
      const sk = c.skins && c.skins.has('grip') ? c.skins : null;
      if (sk) {
        sk.try('grip', 'grip', 0, g.radius);
        const mid = V();
        for (let i = 0; i < 3; i++) { sk.finger(i, 0, J); for (const p of J) mid.add(p); }
        mid.divideScalar(12).sub(h.at); mid.addScaledVector(bar, -mid.dot(bar));
        if (mid.length() < 0.02) g.seat.addScaledVector(mid, 0.6);
        g.curl = [0.4, 0.2, 0.2, 0.2, 0.35];
      }
      const ax = h.axis.clone().applyQuaternion(q);
      if (!side) ax.x = -ax.x;
      const spin = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(-ax.z, ax.x));
      const lean = clamp(Math.asin(clamp(ax.y / (ax.length() || 1), -1, 1)), -0.4, 0.4);
      spin.premultiply(new THREE.Quaternion().setFromAxisAngle(V(-ax.z, 0, ax.x).normalize(), lean));
      inner.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(spin));
      on.applyQuaternion(spin);
      G.push(finish(g, q, on));
      rest.set(x * 0.18, -0.09 - on.y, 0.38);
      break;
    }
    case 'cradle': {
      const roundish = Math.abs(half.x - half.y) < half.x * 0.25 && Math.abs(half.x - half.z) < half.x * 0.25 && half.x < 0.06;
      const on = given ?? V();
      if (roundish && o.meal) G.push(wrap(c, side, clamp(half.x, 0.02, 0.045), 0.03, on, V(0, 1, 0), V(-x, 0.2, 0.2)));
      else G.push(lay(c, side, 'flat', 'ball', 0.3, on, V(-x * 0.5, 0.1, -0.85), V(-x * 0.15, 1, 0), half, 0, -0.08));
      rest.set(x * (0.12 + half.x * 0.3), -0.17 - half.y * 0.3, 0.4 + half.z);
      break;
    }
    case 'both': case 'tray': {
      let hull = new Hull(item, inner, half, true);
      if (Math.abs(half.x - half.z) < half.x * 0.5 && hull.side(hull.y0, hull.y1, 1, 0) > hull.side(hull.y0, hull.y1, 0, 1) * 1.12 && hull.side(hull.y0, hull.y0 + 0.03, 1, 1) < hull.side(hull.y0, hull.y0 + 0.03, 0, 1) * 1.1) {
        inner.premultiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
        [half.x, half.z] = [half.z, half.x];
        hull = new Hull(item, inner, half, true);
      }
      restFor(half, rest);
      if (arms.skeleton) yield;
      const hands = yield* bearing(arms, hull, half, rest);
      if (hands) {
        borne = { hull, hands };
        for (const b of hands) {
          const g = grasp(b.side, 'relaxed'), H = b.holds[0];
          g.turn.copy(H.q); g.on.copy(H.at); g.firm = true;
          G.push(g);
        }
      } else for (const s of [1, 0]) {
        const k = s ? 1 : -1, g = grasp(s, 'relaxed', 'grip_wide', 0.5);
        orient(V(-k * 0.5, 0, -0.85), V(-k * 0.7, 0.7, 0), g.turn);
        g.on.set(k * (half.x + 0.05), -half.y - 0.01, half.z * 0.6); g.firm = true;
        G.push(g);
      }
      break;
    }
    case 'ball': {
      const r = o.radius ?? (half.x + half.y + half.z) / 3;
      for (const s of [1, 0]) { const k = s ? 1 : -1; G.push(lay(c, s, 'ball', 'ball', 0, V(), V(-k * 0.25, 0.6, -0.8), V(-k, 0.35, -0.15), half, r, -0.075)); }
      rest.set(0, -0.24, 0.42);
      break;
    }
    case 'hose': {
      let r = 0; for (const p of pts) if (Math.abs(p.z) < half.z * 0.5) r = Math.max(r, Math.hypot(p.x, p.y));
      r = clamp(o.radius ?? (r || 0.025), 0.015, 0.045);
      const span = Math.min(0.16, half.z * 0.6);
      G.push(wrap(c, 1, r, 0.05, V(0, 0, span), V(0, 0, -1), V(-1, 0.3, 0)));
      G.push(wrap(c, 0, r, 0.05, V(0, 0, -span), V(0, 0, -1), V(0.6, 0.8, 0)));
      rest.set(0.1, -0.22, 0.42);
      break;
    }
    default: { const never: never = way; void never; }
  }
  const a = G[0];
  const inHand = new THREE.Matrix4().makeRotationFromQuaternion(a.turn.clone().invert()).setPosition(a.seat).multiply(new THREE.Matrix4().makeTranslation(-a.on.x, -a.on.y, -a.on.z));
  const edge = o.edge ? toC(o.edge) : V(0, half.y, half.z * 0.8);
  return { way, half, inner, scale, grasps: G, inHand, edge, meal: o.meal, film: !!o.film, rest, borne };
}
