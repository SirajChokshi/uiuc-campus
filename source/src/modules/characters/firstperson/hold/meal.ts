import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import type { Arms, Frame } from '../types.ts';
import { Bites, bitten, scallop, type Cut } from './bites.ts';
import { strain } from './comfort.ts';
import type { Carry as Opts, Fit, Grasp } from './fit.ts';
import { bump, clamp, mix, onto, type Carry } from './hand.ts';
import { Hull } from './hull.ts';
import type { Skins } from './skin.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
type Body = (x: number, y: number, z: number) => number;

type Kind = 'round' | 'long' | 'flat';

export interface MealFit {
  kind: Kind;
  curls: number[][];
  turns: THREE.Quaternion[];
  edges: THREE.Vector3[];
  bites: Bites | null;
  rest: THREE.Quaternion; mouth: THREE.Quaternion;
  lips: THREE.Vector3;
}


export const RISE = 0.45, FALL = 0.7;
export interface Course {
  lift: number; bite: number; taken: number; tug: number;
  sweep: number;
}
export const course = (): Course => ({ lift: 0, bite: 0, taken: 0, tug: 0, sweep: 0 });

const glide = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const BITES = [[0.0, 0.5, 0.04, 0.4, 0.5, 0.6, 0.98], [0.5, 1.0, 0.1, 0.38, 0.46, 0.54, 0.86]];

export function courseAt(t: number, len: number, o: Course) {
  const a = RISE * 0.8, b = len - FALL * 0.75, span = Math.max(0.8, b - a), u = (t - a) / span;
  const i = u < BITES[1][0] ? 0 : 1, B = BITES[i], s = (u - B[0]) / (B[1] - B[0]);
  o.bite = i;
  o.sweep = clamp(((s - B[3]) / (B[5] - B[3])) * 2 - 1, -1, 1);
  o.lift = glide(B[2], B[3], s) * (1 - glide(B[5], B[6], s));
  o.tug = bump(B[4] - 0.06, B[4] + 0.04, B[4] + 0.06, B[5] + 0.14, s);
  o.taken = u < 0 ? 0 : i + (s > B[4] ? 1 : 0);
  return o;
}


const DP = new Float32Array(3 * 800);

interface Grip { shape: Shape; shape2: Shape; k: number; r: number; q: THREE.Quaternion; seat: THREE.Vector3; on: THREE.Vector3 }

function closeOn(sk: Skins, g: Grip, d: Body, give: number, lo: number, hi: number, free: number, thumb: [number, number]) {
  sk.try(g.shape, g.shape2, g.k, g.r);
  const curl = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i++) {
    const a = i === 4 ? thumb[0] : lo, b = i === 4 ? thumb[1] : hi, N = 24;
    const gap = (c: number) => { const n = sk.digit(i, c, DP); let w = 1; for (let j = 0; j < n * 3; j += 3) w = Math.min(w, d(DP[j], DP[j + 1], DP[j + 2])); return w + give; };
    let pick = NaN, met = false, most = -1, safest = a, near = 1, nearest = a;
    for (let n = 0; n <= N; n++) {
      const c = Math.round((a + ((b - a) * n) / N) * 50) / 50, w = gap(c);
      if (w > most) { most = w; safest = c; }
      if (w >= 0) { pick = c; if (w < near) { near = w; nearest = c; } } else if (!Number.isNaN(pick)) { met = true; break; }
    }
    if (Number.isNaN(pick)) curl[i] = safest;
    else if (met) curl[i] = pick;
    else if (i === 4) curl[i] = nearest;
    else curl[i] = gap(free) >= 0 ? free : nearest;
  }
  return curl;
}

const J4 = [V(), V(), V(), V()], mid4 = V();
function tipOn(sk: Skins, i: number, d: Body, lo: number, hi: number, give: number) {
  const rad = sk.thick * (i === 4 ? 1.15 : 1);
  let best = Infinity, pick = lo;
  for (let n = 0; n <= 40; n++) {
    const c = Math.round((lo + ((hi - lo) * n) / 40) * 100) / 100;
    sk.finger(i, c, J4);
    const tip = d(J4[3].x, J4[3].y, J4[3].z) - rad;
    mid4.lerpVectors(J4[2], J4[3], 0.5);
    const pad = d(mid4.x, mid4.y, mid4.z) - rad, joint = d(J4[2].x, J4[2].y, J4[2].z) - rad, root = d(J4[1].x, J4[1].y, J4[1].z) - rad;
    const cost = Math.abs(tip + give * 0.3) * 3 + Math.max(0, -pad - give) * 4 + Math.max(0, -joint - give * 1.5) * 2 + Math.max(0, -root - give * 2) + Math.abs(c) * 0.004;
    if (cost < best) { best = cost; pick = c; }
  }
  return pick;
}

function inHand(g: Grip, body: Body): Body {
  const e = new THREE.Matrix4().makeRotationFromQuaternion(g.q).elements;
  return (x, y, z) => {
    x -= g.seat.x; y -= g.seat.y; z -= g.seat.z;
    return body(e[0] * x + e[4] * y + e[8] * z + g.on.x, e[1] * x + e[5] * y + e[9] * z + g.on.y, e[2] * x + e[6] * y + e[10] * z + g.on.z);
  };
}

function seatOn(sk: Skins, g: Grip, body: Body, n: THREE.Vector3, give: number, pre: number[], root = 1.3) {
  const s = sk.of(g.shape, g.shape2, g.k, g.r, pre), d = inHand(g, body), start = g.seat.clone();
  const gap = () => { let w = 1; for (let i = 0; i < s.n; i++) { if (s.digit[i] === 4 || (s.digit[i] >= 0 && s.pts[i * 3 + 2] < -sk.palm * root)) continue; w = Math.min(w, d(s.pts[i * 3], s.pts[i * 3 + 1], s.pts[i * 3 + 2])); } return w; };
  let t = 0.06;
  for (; t > -0.05; t -= 0.002) { g.seat.copy(start).addScaledVector(n, t - 0.002); if (gap() < -give) break; }
  g.seat.copy(start).addScaledVector(n, t);
}

const euler = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const thumbward = (axis: THREE.Vector3) => { const a = axis.clone().normalize(); if (a.x > 0) a.negate(); return a; };

function atLips(edge: THREE.Vector3, q: THREE.Quaternion, lips: THREE.Vector3, tan = 0.7) {
  return V(lips.x, -lips.y * lips.z * tan, -lips.z).sub(edge.clone().applyQuaternion(q));
}

export function fitMeal(item: THREE.Object3D, o: Opts, F: Fit, arms: Arms, sk: Skins | null): Fit {
  if (!sk || o.meal !== 'food' || F.grasps.length !== 1 || F.grasps[0].side !== 1) return F;
  const kind: Kind = F.way === 'clasp' || F.way === 'cradle' ? 'round' : F.way === 'bar' ? 'long' : 'flat';
  const hull = new Hull(item, F.inner, F.half), H = F.half;
  let solid: Body = (x, y, z) => hull.dist(x, y, z);
  const whole: Body = (x, y, z) => solid(x, y, z);
  let g: Grip, rest: THREE.Quaternion, mouth: THREE.Quaternion, lips: THREE.Vector3;
  const at = F.rest.clone();
  let stages: Cut[][] = [], edges = [F.edge.clone()], give = 0.002, range = [-0.3, 0.5, 0.1], thumb: [number, number] = [-0.4, 0.4];

  const fist = (on: THREE.Vector3, r: number, palm: THREE.Vector3): Grip => {
    const sh: Shape = (r < 0.026 ? 'grip' : r < 0.037 ? 'grip_wide' : 'cup');
    const h = arms.hold(1, sh, r);
    return { shape: sh, shape2: sh, k: 0, r, q: onto(thumbward(h.axis), h.normal, V(0, 1, 0), palm, new THREE.Quaternion()), seat: h.at.clone(), on: on.clone() };
  };
  const cost = (G: Grip, R: THREE.Quaternion, Mq: THREE.Quaternion, L: THREE.Vector3) => {
    const hold = arms.hold(1, G.shape, G.r || undefined).at;
    const place = (pos: THREE.Vector3, q: THREE.Quaternion) => {
      const hq = q.clone().multiply(G.q), wrist = G.on.clone().applyQuaternion(q).add(pos).sub(G.seat.clone().applyQuaternion(hq));
      return strain(arms, hold.clone().applyQuaternion(hq).add(wrist), hq, hold);
    };
    return 2.2 * place(V(at.x, at.y, -at.z), R) + place(atLips(edges[0], Mq, L), Mq);
  };

  if (kind === 'long') {
    const on = F.grasps[0].on.clone(), r = clamp(o.radius ?? hull.side(on.y - 0.02, on.y + 0.02), 0.015, 0.05);
    rest = euler(-0.15, 0, 0.2);
    mouth = euler(0.75, 0.2, 0.45);
    lips = V(0.0, 0.98, 0.18);
    const bite = Math.min(0.022, (H.y - on.y) * 0.2), rad = Math.max(H.x, H.z) * 2.2;
    const up = V(0, 1, 0);
    edges = [V(0, H.y, 0)];
    for (let i = 0; i < 2; i++) {
      const y = H.y - bite * (i + 1);
      stages.push(scallop(V((i ? 0.3 : -0.3) * H.x, y + rad, 0), V(0, 0, 1), up, rad));
      edges.push(V(0, y, 0));
    }
    let best = Infinity; g = fist(on, r, V(-1, 0, 0.5));
    for (let i = 0; i < 14; i++) { const a = 0 + i * 0.1, G = fist(on, r, V(-Math.cos(a), 0, Math.sin(a))), c = cost(G, rest, mouth, lips); if (c < best) { best = c; g = G; } }
    give = 0.004; range = [-0.3, 0.5, 0.2]; thumb = [-0.3, 0.4];
  } else if (kind === 'flat') {
    const G0 = F.grasps[0];
    g = { shape: G0.shape, shape2: G0.shape2, k: G0.mix, r: G0.radius, q: G0.turn.clone(), seat: G0.seat.clone(), on: G0.on.clone() };
    rest = euler(-0.3, -0.25, 0.2);
    mouth = euler(0.7, -0.2, 0.35);
    lips = V(0, 0.86, 0.19);
    const bite = Math.min(0.02, (H.y - g.on.y) * 0.22), rad = Math.max(0.03, H.x * 1.2);
    edges = [V(0, H.y, 0)];
    for (let i = 0; i < 2; i++) {
      const y = H.y - bite * (i + 1);
      stages.push(scallop(V((i ? 0.25 : -0.25) * H.x, y + rad, 0), V(0, 0, 1), V(0, 1, 0), rad));
      edges.push(V(0, y, 0));
    }
  } else {
    const R = Math.min(H.x, H.z), r = clamp(R, 0.03, 0.06), h = arms.hold(1, 'cup', r);
    const palm = V(-0.75, 0.5, 0.45).normalize(), up = V(0.55, 1, 0.15).normalize();
    const on = V(palm.x, 0, palm.z).normalize().multiplyScalar(-R * 0.7); on.y = -H.y * 0.7;
    g = { shape: 'cup', shape2: 'cup', k: 0, r, q: onto(thumbward(h.axis), h.normal, up, palm, new THREE.Quaternion()), seat: h.at.clone(), on };
    const rr = R * 0.95, soft = Math.min(H.y, rr) * 0.4;
    solid = (x, y, z) => { const a = Math.hypot(x, z) - (rr - soft), b = Math.abs(y) - (H.y * 0.95 - soft); return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - soft; };
    seatOn(sk, g, solid, h.normal.clone().normalize(), 0.014, [-0.4, -0.4, -0.4, -0.4, 0], 1.3);
    lips = V(0.01, 1.25, 0.185);
    at.set(0.12, -0.15, 0.36);
    const face = V(-0.6, 0, 1).normalize(), rad = R * 0.5;
    const side = V().crossVectors(V(0, 1, 0), face);
    edges = [face.clone().multiplyScalar(R * 0.95)];
    for (let i = 0; i < 2; i++) {
      const dir = face.clone().addScaledVector(side, i ? -0.55 : -0.15).normalize(), deep = R * (i ? 0.26 : 0.22);
      stages.push(scallop(dir.clone().multiplyScalar(R + rad - deep), V(0, 1, 0), dir, rad));
      edges.push(face.clone().multiplyScalar(R - deep * 0.8));
    }
    give = 0.01; range = [-0.5, 0.8, 0.4]; thumb = [0.05, 0.4];
    g.seat.addScaledVector(thumbward(h.axis), 0.008);
    const hold = arms.hold(1, 'cup', r).at;
    const easiest = (pos: (q: THREE.Quaternion) => THREE.Vector3, x0: number, y0: number, z0: number) => {
      let best = Infinity, pick = euler(x0, y0, z0);
      for (const dx of [-0.15, 0, 0.15]) for (const dy of [-0.3, -0.15, 0, 0.15, 0.3]) for (const dz of [-0.2, -0.1, 0, 0.1, 0.2]) {
        const q = euler(x0 + dx, y0 + dy, z0 + dz), hq = q.clone().multiply(g.q);
        const wrist = g.on.clone().applyQuaternion(q).add(pos(q)).sub(g.seat.clone().applyQuaternion(hq));
        const c = strain(arms, hold.clone().applyQuaternion(hq).add(wrist), hq, hold) + 0.4 * Math.hypot(dx, dy, dz);
        if (c < best) { best = c; pick = q; }
      }
      return pick;
    };
    rest = easiest(() => V(at.x, at.y, -at.z), -0.15, 0, -0.15);
    mouth = rest.clone().multiply(euler(-0.1, 0.15, 0.05));
  }

  const skin: Body = kind === 'round' ? (x, y, z) => Math.max(whole(x, y, z), hull.dist(x, y, z)) : whole;
  const fitTo = (body: Body, more: number) => {
    if (kind !== 'round') return closeOn(sk, g, inHand(g, body), give, range[0], range[1] + more, range[2] + more / 2, thumb);
    sk.try(g.shape, g.shape2, g.k, g.r);
    const d = inHand(g, body);
    return [0, 1, 2, 3].map((i) => tipOn(sk, i, d, range[0], range[1] + more, give)).concat(tipOn(sk, 4, d, thumb[0], thumb[1], 0.002));
  };
  const curls = [kind === 'flat' ? [0, 0, 0.2, 0.3, 0] : fitTo(skin, 0)];
  const turns = [new THREE.Quaternion(), euler(0, kind === 'flat' ? 0.05 : kind === 'round' ? 0.1 : 0.2, kind === 'flat' ? 0.06 : 0), euler(0, kind === 'flat' ? 0.08 : kind === 'round' ? 0.18 : 0.35, kind === 'flat' ? 0.1 : 0)];
  const all: Cut[] = [];
  stages.forEach((s, i) => {
    if (kind === 'flat') { curls.push([0.04 * curls.length, 0.04 * curls.length, 0.25 + 0.08 * i, 0.35 + 0.1 * i, 0.03 * curls.length]); return; }
    all.push(...s);
    const cuts = all.slice(), inv = new THREE.Matrix4().makeRotationFromQuaternion(turns[i + 1].clone().invert()).elements;
    const turned = (b: Body): Body => (x, y, z) => { const X = inv[0] * x + inv[4] * y + inv[8] * z, Y = inv[1] * x + inv[5] * y + inv[9] * z, Z = inv[2] * x + inv[6] * y + inv[10] * z; return bitten(b(X, Y, Z), cuts, X, Y, Z); };
    curls.push(fitTo(turned(skin), 0.2));
  });
  const bites = stages.length ? Bites.make(item, F.inner, stages, /apple/.test(item.name) ? 0xe8dcb0 : undefined) : null;
  if (!bites && stages.length) { stages = []; curls.length = 1; edges = edges.slice(0, 1); turns.length = 1; }
  const grasp: Grasp = { side: 1, shape: g.shape, shape2: g.shape2, mix: g.k, radius: g.r, turn: g.q, seat: g.seat, on: g.on, curl: curls[0] };
  const inH = new THREE.Matrix4().makeRotationFromQuaternion(g.q.clone().invert()).setPosition(g.seat).multiply(new THREE.Matrix4().makeTranslation(-g.on.x, -g.on.y, -g.on.z));
  return { ...F, grasps: [grasp], inHand: inH, rest: at, edge: edges[0], eat: { kind, curls, turns, edges, bites, rest, mouth, lips } };
}


const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e0 = new THREE.Euler(0, 0, 0, 'YXZ');
const from = V(), to = V(), mid = V(), tmp = V(), edge = V();

export class Eating {
  c = course();
  seed = 0;
  worn = 0;
  private last = 0;
  shift = new THREE.Quaternion();

  start(seed: number) { this.seed = seed; this.worn = 0; this.last = 0; this.c.lift = this.c.tug = this.c.bite = this.c.taken = this.c.sweep = 0; this.shift.identity(); }
  follow(u: number) {
    const c = this.c;
    if (u > 0.5 && this.last <= 0.5) c.bite++;
    if (u < 0.5 && this.last >= 0.5) c.taken = Math.min(2, c.taken + 1);
    this.last = u; c.lift = u;
    c.tug = 0; c.sweep = 0;
  }

  place(f: Frame, M: MealFit, C: Carry, Vw: Carry, pos: THREE.Vector3, rot: THREE.Quaternion) {
    const c = this.c, v = this.seed, j1 = Math.sin(v * 12.9898), j2 = Math.sin(v * 78.233 + 1.3), t = f.time;
    const n = this.worn;
    q0.setFromEuler(e0.set(Math.sin(t * 1.3) * 0.02 - 0.05 * Math.sin(n * 2), (M.kind === 'round' ? 0.06 : 0.15) * n + 0.05 * j2, Math.sin(t * 0.9 + 1) * 0.025 + 0.08 * Math.sin(n * 2.4)));
    rot.multiply(M.rest).multiply(q0);
    pos.addScaledVector(C.dir(1, 0, 0, tmp), 0.008 * j2 - 0.012 * n).addScaledVector(C.dir(0, 1, 0, tmp), 0.006 * j1 + 0.008 * Math.sin(n * 2.4));
    if (c.lift < 0.7 || c.sweep === 0) this.worn += (Math.min(c.taken, M.curls.length - 1) - this.worn) * (1 - Math.exp(-7 * f.dt));
    const i0 = Math.min(M.turns.length - 1, Math.floor(this.worn)), i1 = Math.min(M.turns.length - 1, i0 + 1);
    this.shift.slerpQuaternions(M.turns[i0], M.turns[i1], this.worn - i0);
    const u = c.lift;
    if (u <= 0.0005) return;
    const i = Math.min(M.edges.length - 1, c.bite % 2);
    const two = c.bite % 2 === 1, sw = c.sweep;
    edge.copy(M.edges[i]).applyQuaternion(M.turns[Math.min(i, M.turns.length - 1)]);
    if (two) e0.set(-0.2 + 0.12 * sw, 0.35 - 0.2 * sw, -0.25 + 0.1 * sw);
    else e0.set(-0.08 - 0.08 * sw, -0.05 + 0.12 * sw, 0.02 - 0.06 * sw);
    e0.y += 0.06 * j1;
    q1.copy(M.mouth).multiply(q0.setFromEuler(e0));
    q2.multiplyQuaternions(Vw.q, q1);
    const tan = Math.tan(THREE.MathUtils.degToRad(f.camera.fov) / 2), L = M.lips, deep = L.z - (two ? 0.01 : 0) + 0.012 * sw * sw;
    Vw.point(L.x + 0.006 * j1 + (two ? 0.02 - 0.03 * sw : -0.015 + 0.025 * sw), -(L.y - 0.08) * L.z * tan + 0.004 * j2 + 0.01 * sw * (two ? -1 : 1), deep, to);
    from.copy(edge).applyQuaternion(rot).add(pos);
    const back = glide(-0.2, 0.6, sw);
    const up = two ? mix(-0.01, 0.03, back) : mix(0.06, 0.0, back), out = two ? mix(0.0, 0.04, back) : mix(0.04, 0.02, back), side = two ? mix(-0.06, 0.03, back) : mix(0.05, -0.01, back);
    mid.lerpVectors(from, to, 0.5).addScaledVector(Vw.dir(0, 1, 0, tmp), up).addScaledVector(Vw.dir(0, 0, 1, tmp), out).addScaledVector(Vw.dir(1, 0, 0, tmp), side);
    const w = 1 - u;
    tmp.copy(from).multiplyScalar(w * w).addScaledVector(mid, 2 * w * u).addScaledVector(to, u * u);
    if (c.tug > 0) tmp.addScaledVector(Vw.dir(two ? -0.3 : 0.4, -0.2, 1, from), 0.015 * c.tug);
    rot.slerp(q2, two ? glide(0, 0.8, u) : u);
    pos.copy(tmp).sub(from.copy(edge).applyQuaternion(rot));
  }

  fingers(f: Frame, M: MealFit, out: Float32Array) {
    const n = Math.min(M.curls.length - 1, this.worn), i0 = Math.floor(n), i1 = Math.min(M.curls.length - 1, i0 + 1), k = n - i0;
    const t = f.time + this.seed, u = this.c.lift;
    for (let j = 0; j < 5; j++) {
      let c = mix(M.curls[i0][j], M.curls[i1][j], k);
      const ph = (t * 0.8 + j * 0.37) % 1.6;
      const shift = Math.sin(Math.PI * k) * (j === 4 ? 0.06 : 0.03 + 0.01 * j);
      c -= shift + 0.03 * bump(0.1, 0.3, 0.45, 0.8, ph) * (1 - u * 0.5);
      out[j] = c;
    }
  }
}
