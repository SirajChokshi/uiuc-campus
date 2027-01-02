



import { BufferAttribute, Quaternion, Vector3, type BufferGeometry } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../../../detail/bind.ts';
import { CHEST, HIPS, NB, SPINE, clav, fing, foot, fore, hand, shin, sx, thigh, toe, upper, type Rig } from '../../../rig.ts';
import { deformOf, marksOf } from '../authored.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { specOf } from '../drape/data.ts';
import { flareOf, hangOf } from '../runtime/hang.ts';
import { evenHere, eveningDeferred, inSlices, keepEvening } from '../../../lanes/mix/evenaway.ts';
import { RANGE } from '../slots.ts';
import { isSwung, holds, read } from '../store.ts';
import { calmFolds, calmSway, recordTrims, seatTrims, unevenFolds } from './calm.ts';
import { FIT, driveFit, fitVertex, layFit, type Fit, type HipHold } from './fit.ts';
import { evenCopies, evenLater, evenNow } from './even.ts';
import { keepKnees, trousered } from './knees.ts';

const T: N = TSL;
const { If, cos, cross, dot, float, floor, length, max, min, mix, normalize, sin, vec3 } = T;

export const ATTR = 'aDeform', MORE = 'aDeform2';
export const FIRST = RANGE.deform[0];
export const HIP = 0, KNEE = 1, SHOULDER = 2, ELBOW = 3, JOINTS = 8;
export const MOST = 0.07, DEEPEST = 2.3;

export const TUNE = {
  hip: 0.6, knee: 0.8, shoulder: 0.1, elbow: 0.6,
  hipIn: 0.25, kneeIn: 0.15, shoulderIn: 0.15, elbowIn: 0.15,
  firm: 0.35,
  cover: 0.25,
  sleeve: 0.5,
  spread: 0.008, swell: 0.004,
};
export const TROUSER_TUNE = { ...TUNE, hip: 0.45, knee: 0.85, kneeIn: 0.65, spread: 0.003, swell: 0 };

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bell = (x: number, r: number) => Math.exp(-((x / r) ** 2));

interface Joint { kind: number; side: number; from: number; to: number; up: number[]; down: number[] }
export const TABLE: Joint[] = [0, 1].flatMap((s) => {
  const leg = [thigh(s), shin(s), foot(s), toe(s)], arm = [upper(s), fore(s), hand(s), fing(s)];
  return [
    { kind: HIP, side: s, from: HIPS, to: thigh(s), up: [HIPS, SPINE, CHEST], down: leg },
    { kind: KNEE, side: s, from: thigh(s), to: shin(s), up: [HIPS, SPINE, thigh(s)], down: leg.slice(1) },
    { kind: SHOULDER, side: s, from: clav(s), to: upper(s), up: [SPINE, CHEST, clav(s)], down: arm },
    { kind: ELBOW, side: s, from: upper(s), to: fore(s), up: [CHEST, clav(s), upper(s)], down: arm.slice(1) },
  ];
});

export interface Hold { f: number; g: number; k: number; push: number }

const sum = (share: ArrayLike<number>, list: number[]) => { let w = 0; for (const b of list) w += share[b]; return w; };

export function holdAt(R: Vector3[], j: number, share: ArrayLike<number>, x: number, y: number, z: number, top: boolean, out: Hold, U = TUNE) {
  const J = TABLE[j], C = R[J.to], o = sx(J.side);
  const a = sum(share, J.up), b = sum(share, J.down), all = a + b;
  out.f = out.g = out.k = out.push = 0;
  if (all < 0.5) return 0;
  const own = sm(all, 0.5, 0.9), f = b / all;
  const ox = (x - C.x) * o, oy = y - C.y, oz = z - C.z, r = Math.hypot(ox, oz) || 1e-6, back = oz / r, outer = ox / r;
  let g = f, k = 0, push = 0;
  switch (J.kind) {
    case HIP: {
      const front = sm(-back, -0.3, 0.5);
      if (top) {
        const arm = sum(share, TABLE[j + 2].down);
        const side = sm(x * o, -0.07, 0.07) * (1 - sm(arm, 0.1, 0.4));
        const low = sm(-oy, -0.14, 0.05);
        g = Math.max(f, low * side * U.cover * (1 - front));
        k = own;
      } else {
        const side = sm(x * o, -0.03, 0.05);
        k = U.hip * side * mixN(1, U.hipIn, front);
        g = f + (1 - f) * U.firm * sm(-oy, 0.02, 0.16) * sm(f, 0.3, 0.6) * side;
        push = U.spread * bell(oy + 0.15, 0.11) * sm(outer, 0, 0.8) * sm(f, 0.3, 0.7);
      }
      break;
    }
    case KNEE: case ELBOW: {
      const knee = J.kind === KNEE, inside = sm(knee ? back : -back, -0.3, 0.5), reach = knee ? 0.13 : 0.1;
      const near = 1 - sm(Math.abs(oy), reach * 1.1, reach * 2);
      k = (knee ? U.knee : U.elbow) * mixN(1, knee ? U.kneeIn : U.elbowIn, inside) * near;
      push = U.swell * bell(oy, reach * 0.6) * sm(Math.abs(outer), 0.3, 0.9) * Math.sign(ox);
      break;
    }
    case SHOULDER: {
      const near = 1 - sm(Math.hypot(ox, oy, oz), 0.12, 0.22);
      k = U.shoulder * mixN(U.shoulderIn, 1, sm(ox + 0.5 * oy, -0.04, 0.03)) * near;

      const mine = sm(f, 0.3, 0.8) * sm(ox, -0.05, 0.01) * (1 - sm(r, 0.1, 0.14));
      g = f + (1 - f) * U.sleeve * sm(-oy, 0.06, 0.22) * mine;
    }
  }
  out.f = f; out.g = f + (g - f) * own; out.k = k * own; out.push = push * own;
  const moved = Math.abs(out.g - f) * Math.min(r + Math.abs(oy) * 0.5, 0.3);
  return moved + out.k * 4 * f * (1 - f) * Math.min(Math.hypot(r, oy), 0.3) * 0.4 + Math.abs(out.push);
}
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;

export function hangs(R: Vector3[], p: Part) {
  let leg = 0, low = 9, high = -9, n = 0;
  for (let i = 0; i < p.n; i++) {
    let arm = 0, l = 0;
    for (let c = i * 4; c < i * 4 + 4; c++) {
      const b = p.B[c];
      if (b >= thigh(0)) l += p.W[c];
      else if ((b >= upper(0) && b < clav(1)) || b >= upper(1)) arm += p.W[c];
    }
    leg += l;
    if (arm > 0.3) continue;
    n++;
    low = Math.min(low, p.P[i * 3 + 1]); high = Math.max(high, p.P[i * 3 + 1]);
  }
  return n > 0 && leg / p.n < 0.25 && low > R[shin(0)].y + 0.1 && high > R[thigh(0)].y + 0.1;
}

interface Bound { pivots: Vector3[]; gain: number; count: number; fit: Fit }

export function lay(rig: Rig, parts: Part[], U = TUNE, hanging = hangs) {
  const steps = laySteps(rig, parts, U, hanging);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

function* laySteps(rig: Rig, parts: Part[], U: typeof TUNE, hanging: typeof hangs): Generator<void, number, void> {
  const R = rig.rest, share = new Float32Array(NB), h: Hold = { f: 0, g: 0, k: 0, push: 0 };
  let count = 0;
  for (const p of parts) {
    if (p.kind !== 'body') continue;
    const top = hanging(R, p), A = [new Float32Array(p.n * 4), new Float32Array(p.n * 4)];
    const S = p.g.attributes.aSurf;
    for (let i = 0; i < p.n; i++) {
      if (i % 500 === 0) yield;
      const kind = S ? Math.round(S.getX(i)) : p.S[i];
      if (kind >= 8) continue;
      share.fill(0);
      for (let c = i * 4; c < i * 4 + 4; c++) share[p.B[c]] += p.W[c];
      let s0 = 0.0004, s1 = 0.0004, any = false;
      for (let j = 0; j < JOINTS; j++) {
        const s = holdAt(R, j, share, p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2], top, h, U);
        if (s <= s1) continue;
        const o = i * 4;
        if (s > s0) { for (let c = 0; c < 4; c++) A[1][o + c] = A[0][o + c]; s1 = s0; s0 = s; put(A[0], o, j, h); }
        else { s1 = s; put(A[1], o, j, h); }
        any = true;
      }
      if (any) count++;
    }
    p.g.setAttribute(ATTR, new BufferAttribute(A[0], 4));
    p.g.setAttribute(MORE, new BufferAttribute(A[1], 4));
  }
  return count;
}
function put(A: Float32Array, o: number, j: number, h: Hold) { A[o] = (j + 1) * 2 + h.f; A[o + 1] = h.g; A[o + 2] = h.k; A[o + 3] = h.push; }

const qa = new Quaternion(), qb = new Quaternion(), d = new Vector3();

export function drive(t: Float32Array, at: number, pivots: Vector3[], gain: number) {
  for (let j = 0; j < JOINTS; j++) {
    const J = TABLE[j], i = at + (NB + FIRST + j * 2) * 8, C = pivots[j], o = sx(J.side);
    qa.fromArray(t, at + J.from * 8).invert().multiply(qb.fromArray(t, at + J.to * 8));
    d.set(0, -1, 0).applyQuaternion(qa);
    const ax = -d.z, az = d.x, s = Math.hypot(ax, az), bend = Math.atan2(s, -d.y);
    t[i] = s > 1e-5 ? ax / s : 1; t[i + 1] = 0; t[i + 2] = s > 1e-5 ? az / s : 0; t[i + 3] = Math.min(bend, DEEPEST);
    t[i + 4] = C.x; t[i + 5] = C.y; t[i + 6] = C.z; t[i + 7] = gain;
    const fwd = Math.atan2(-d.z, -d.y);
    let amt = sm(bend, 0.5, 1.6), follow = 1;
    if (J.kind === HIP) { amt = sm(fwd, 0.5, 1.4); follow = sm(fwd, 0, 0.3); }
    else if (J.kind === SHOULDER) follow = 1 - 0.6 * sm(bend, 1.2, 2.2);
    t[i + 8] = o * amt; t[i + 9] = 0; t[i + 10] = 0; t[i + 11] = follow;
  }
}

export function offset(t: Float32Array, at: number, A: ArrayLike<number>, c: number, p: Vector3, out: Vector3) {
  out.set(0, 0, 0);
  if (A[c] < 1) return out;
  const code = Math.floor(A[c] / 2), f = A[c] - code * 2, i = at + (NB + FIRST + (code - 1) * 2) * 8;
  const ax = t[i], az = t[i + 2], th = t[i + 3];
  const ox = p.x - t[i + 4], oy = p.y - t[i + 5], oz = p.z - t[i + 6];
  const x = -oy, y = ox * az - oz * ax;
  const g = mixN(f, A[c + 1], t[i + 11]), k = A[c + 2], cs = Math.cos(th), sn = Math.sin(th);
  const lx = 1 - f + f * cs, ly = f * sn;
  const tx = mixN(1 - g + g * cs, Math.cos(g * th), k), ty = mixN(g * sn, Math.sin(g * th), k);
  const n = lx * lx + ly * ly, qx = (tx * lx + ty * ly) / n - 1, qy = (ty * lx - tx * ly) / n;
  const dx = qx * x - qy * y, dy = qx * y + qy * x;
  out.set(az * dy + t[i + 8] * A[c + 3], -dx, -ax * dy);
  return out.clampLength(0, MOST).multiplyScalar(t[i + 7]);
}

function one(v: Vertex, name: typeof ATTR | typeof MORE) {
  if (!holds(name)) return;
  const a = read(name).toVar();
  If(a.x.greaterThan(1), () => {
    const code = floor(a.x.mul(0.5)).toVar(), f = a.x.sub(code.mul(2)).toVar(), slot = code.sub(1).mul(2).add(FIRST).toVar();
    const [s0, s1] = v.slot(slot), [s2] = v.slot(slot.add(1));
    const axis = s0.xyz.toVar(), th = s0.w.toVar(), gain = s1.w.toVar(), push = s2.toVar();
    const e1 = vec3(0, -1, 0), e2 = cross(axis, e1).toVar();
    const o = T.positionGeometry.sub(s1.xyz).toVar(), x = dot(o, e1).toVar(), y = dot(o, e2).toVar();
    const g = mix(f, a.y, push.w).toVar(), cs = cos(th).toVar(), sn = sin(th).toVar();
    const lx = f.mul(cs).add(1).sub(f).toVar(), ly = f.mul(sn).toVar();
    const tx = mix(g.mul(cs).add(1).sub(g), cos(g.mul(th)), a.z).toVar(), ty = mix(g.mul(sn), sin(g.mul(th)), a.z).toVar();
    const n = max(lx.mul(lx).add(ly.mul(ly)), 0.05).toVar();
    const qx = tx.mul(lx).add(ty.mul(ly)).div(n).toVar(), qy = ty.mul(lx).sub(tx.mul(ly)).div(n).toVar();
    const rx = qx.sub(1).toVar();
    const dx = rx.mul(x).sub(qy.mul(y)), dy = rx.mul(y).add(qy.mul(x));
    const off = e1.mul(dx).add(e2.mul(dy)).add(vec3(push.x.mul(a.w), 0, 0)).toVar();
    v.p.addAssign(off.mul(min(float(1), float(MOST).div(max(length(off), 1e-5)))).mul(gain));
    const l = max(length(T.vec2(qx, qy)), 1e-4).toVar(), ux = qx.div(l).sub(1).mul(min(gain, 1)).toVar(), uy = qy.div(l).mul(min(gain, 1)).toVar();
    const nx = dot(v.n, e1).toVar(), ny = dot(v.n, e2).toVar();
    v.n.assign(normalize(v.n.add(e1.mul(ux.mul(nx).sub(uy.mul(ny)))).add(e2.mul(ux.mul(ny).add(uy.mul(nx))))));
  });
}

export const hipHold: HipHold = (p, i, s, out) => {
  for (const name of [ATTR, MORE]) {
    const A = p.g.attributes[name]?.array as Float32Array | undefined, o = i * 4;
    if (!A || A[o] < 1) continue;
    const J = TABLE[Math.floor(A[o] / 2) - 1];
    if (J.kind === HIP && J.side === s) { out[0] = A[o + 1]; out[1] = A[o + 2]; return true; }
  }
  return false;
};

const seats = new WeakMap<Part, number[]>();
function reseat(p: Part) {
  const l = seats.get(p);
  if (l) for (const nm of [ATTR, MORE]) {
    const A = p.g.attributes[nm]?.array as Float32Array | undefined;
    if (A) for (let k = 0; k < l.length; k += 2) A.copyWithin(l[k] * 4, l[k + 1] * 4, l[k + 1] * 4 + 4);
  }
}
const laid = new WeakMap<object, { rig: Rig; again: () => Generator<void, void, void> }>();
export function refitJoints(geos: BufferGeometry[]) {
  for (const g of geos) {
    const W = g.attributes.aWeights?.array, l = W && laid.get(W);
    if (!l) continue;
    for (const o of geos) if (o.attributes.aWeights) laid.delete(o.attributes.aWeights.array);
    if (!eveningDeferred()) {
      evenNow(geos, l.rig);
      for (const steps = l.again(); !steps.next().done;);
      return;
    }
    const joints = l.rig.rest.flatMap((v) => [v.x, v.y, v.z]);
    const later = async (away: Parameters<Parameters<typeof keepEvening>[1]>[0]) => {
      const list = evenCopies(geos), job = { joints, meshes: list.map((c) => c.mesh) };
      let done = await away(job);
      if (!done) done = await inSlices(evenHere({ joints, meshes: list.map((c) => ({ ...c.mesh, bones: (c.p.g.attributes.aBones.array as Float32Array).slice(), wts: (c.p.g.attributes.aWeights.array as Float32Array).slice() })) }));
      list.forEach(({ p }, i) => {
        (p.g.attributes.aBones.array as Float32Array).set(done![i].bones);
        (p.g.attributes.aWeights.array as Float32Array).set(done![i].wts);
      });
      await inSlices(l.again());
    };
    for (const o of geos) if (o.attributes.aWeights) keepEvening(o.attributes.aWeights.array, later);
    return;
  }
}

export const deform: Lane<Bound> = {
  own: true, name: 'deform', attrs: [ATTR, MORE, FIT], bodyOnly: true,
  bind(b: Binding) {
    const gain = deformOf(b);
    if (!gain) return null;
    const over = b.skins.some((s) => hangOf(s?.material) > 0) ? () => false : hangs;
    const loose = b.skins.some((s) => hangOf(s?.material) > 0 && flareOf(s?.material) > 0);
    const own = b.parts.map((_, m) => !!specOf(b.skins[m]?.material)?.trousers);
    b.parts.forEach((p, m) => { if (own[m] && trousered(b.rig.rest, p)) keepKnees(b.rig, p); });
    const count = lay(b.rig, b.parts, own.some(Boolean) ? TROUSER_TUNE : TUNE, over), fit = layFit(b.rig, b.parts, over, undefined, hipHold, loose ? undefined : marksOf(b.parts, b.skins));
    if (!count && !fit.count) return null;
    const freeSwing = () => {
    for (const p of b.parts) if (isSwung(p.g)) {
      const C = p.g.attributes.aCloth.array as Float32Array;
      for (const nm of [ATTR, MORE]) {
        const A = p.g.attributes[nm].array as Float32Array;
        for (let i = 0; i < p.n; i++) if (C[i * 4 + 2] > 0 && C[i * 4 + 3] < 10 && A[i * 4] >= 1 && TABLE[Math.floor(A[i * 4] / 2) - 1].kind === HIP) A.fill(0, i * 4, i * 4 + 4);
      }
    }
    };
    freeSwing();
    const tops = new Set(b.parts.filter((p) => over(b.rig.rest, p))), parts = b.parts;
    const again = function* (): Generator<void, void, void> {
      yield* laySteps(b.rig, parts, own.some(Boolean) ? TROUSER_TUNE : TUNE, (_, p) => tops.has(p));
      freeSwing();
      yield;
      for (const p of parts) reseat(p);
    };
    for (const p of parts) laid.set(p.W, { rig: b.rig, again });
    evenLater(b.rig, parts, b.skins);
    recordTrims(seats);
    unevenFolds(b.parts);
    calmSway(b.D);
    seatTrims(b.parts, [ATTR, MORE, FIT]);
    return { pivots: TABLE.map((J) => b.rig.rest[J.to].clone()), gain, count, fit };
  },
  pose(f: Frame, B: Bound) { drive(f.table, f.out, B.pivots, B.gain * f.w); driveFit(f.table, f.out, B.fit, B.gain * f.w); calmFolds(f.table, f.out); },
  vertex(v: Vertex) { one(v, ATTR); one(v, MORE); if (holds(FIT)) fitVertex(v); },
};
