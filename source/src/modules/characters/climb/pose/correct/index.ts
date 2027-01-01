


import { BufferAttribute, MathUtils, Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CHEST, HIPS, NB, fore, shin, thigh, upper } from '../../../rig.ts';
import { triangles } from '../../../detail/surfaces.ts';
import { BROW, WIDE, animated, deformOf, marksOf, source } from '../authored.ts';
import { HEM_SHAPE, calmShape } from '../deform/calm.ts';
import { SIM, bindSim, poseSim, simVertex, type Sim } from '../drape/shapes.ts';
import { drapeOf } from '../folds/drape.ts';
import { living } from '../helpers/index.ts';
import { holds, read, surely } from '../store.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';

const T: N = TSL;
const { If, floor, normalize, select, vec3 } = T;
const sm = MathUtils.smoothstep, clamp = MathUtils.clamp;

export const ATTR = 'aCorrect', MORE = 'aCorrect2', TILT = 'aCorrectN';
const SLOT = RANGE.correct[0];

export type Shape = 'stride' | 'trail' | 'knee' | 'elbow' | 'reach' | 'draw' | 'twist' | 'untwist' | 'hem'
  | 'smile' | 'frown' | 'surprise' | 'blink' | 'jaw' | 'breath';
interface Driver {
  from: (s: number) => number; to: (s: number) => number;
  angle: (d: Vector3) => number;
  lo: number; hi: number; over: number;
  swing: boolean;
}

const fwd = (d: Vector3) => Math.atan2(-d.z, -d.y);
const back = (d: Vector3) => -fwd(d);
const bend = (d: Vector3) => Math.acos(clamp(-d.y, -1, 1));
const hips = () => HIPS, chest = () => CHEST;
const DRIVERS: Partial<Record<Shape, Driver>> = {
  stride: { from: hips, to: thigh, angle: fwd, lo: 0.35, hi: 0.75, over: 1.2, swing: true },
  trail: { from: hips, to: thigh, angle: back, lo: 0.05, hi: 0.45, over: 0.9, swing: true },
  knee: { from: thigh, to: shin, angle: (d) => Math.atan2(d.z, -d.y), lo: 0.5, hi: 1.15, over: 2.0, swing: false },
  elbow: { from: upper, to: fore, angle: bend, lo: 0.3, hi: 1.1, over: 2.1, swing: false },
  reach: { from: chest, to: upper, angle: fwd, lo: 0.1, hi: 0.5, over: 1.2, swing: true },
  draw: { from: chest, to: upper, angle: back, lo: 0.08, hi: 0.45, over: 1.0, swing: true },
  twist: { from: chest, to: upper, angle: fwd, lo: 0.1, hi: 0.5, over: 1.2, swing: true },
  untwist: { from: chest, to: upper, angle: back, lo: 0.08, hi: 0.45, over: 1.0, swing: true },
  hem: { from: hips, to: thigh, angle: fwd, lo: 0.4, hi: 0.8, over: 1.4, swing: true },
};

const LEG: Shape[] = ['stride', 'trail', 'knee'], SLEEVE: Shape[] = ['elbow', 'reach', 'draw'], TORSO: Shape[] = ['twist', 'untwist', 'hem'];
export const GROUPS: { side: number; shapes: Shape[]; face: boolean }[] = [
  { side: 0, shapes: LEG, face: false }, { side: 0, shapes: SLEEVE, face: false }, { side: 0, shapes: TORSO, face: false },
  { side: 1, shapes: LEG, face: false }, { side: 1, shapes: SLEEVE, face: false }, { side: 1, shapes: TORSO, face: false },
  { side: 0, shapes: ['smile', 'frown', 'surprise'], face: true }, { side: 0, shapes: ['blink', 'jaw', 'breath'], face: true },
];
export const slotOf = (g: number) => SLOT + g;

export const OFF = 0.06, FACE_OFF = 0.016, TILT_OFF = 0.8;
const q8 = (v: number, r: number) => Math.round(clamp(v / r, -1, 1) * 127) + 128;
export const pack = (a: number, b: number, c: number, r = OFF) => q8(a, r) * 65536 + q8(b, r) * 256 + q8(c, r);
export const unpack = (x: number, r = OFF): [number, number, number] => {
  const a = Math.floor(x / 65536), b = Math.floor(x / 256) % 256, c = x % 256;
  return [((a - 128) / 127) * r, ((b - 128) / 127) * r, ((c - 128) / 127) * r];
};
const NONE = pack(0, 0, 0);

function weld(P: Float32Array, n: number) {
  const key = new Map<number, number>(), id = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const h = (Math.round(P[i * 3] * 4000) + 8192) * 268435456 + (Math.round(P[i * 3 + 1] * 4000) + 8192) * 16384 + Math.round(P[i * 3 + 2] * 4000) + 8192;
    let k = key.get(h);
    if (k === undefined) key.set(h, (k = m++));
    id[i] = k;
  }
  return { id, m };
}

function normals(P: Float32Array, n: number, I: ArrayLike<number>, id: Int32Array, m: number) {
  const N0 = new Float32Array(m * 3);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) { const o = id[I[t + k]] * 3; N0[o] += x; N0[o + 1] += y; N0[o + 2] += z; }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const o = id[i] * 3, l = Math.hypot(N0[o], N0[o + 1], N0[o + 2]) || 1;
    out[i * 3] = N0[o] / l; out[i * 3 + 1] = N0[o + 1] / l; out[i * 3 + 2] = N0[o + 2] / l;
  }
  return out;
}

export interface Bound { count: number; sim?: Sim }

const blank = (n: number) => {
  const A = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) A[i * 4] = A[i * 4 + 1] = A[i * 4 + 2] = NONE;
  return A;
};

function bind(b: Binding): Bound | null {
  if (!animated(b)) return null;
  let count = 0;
  const v = new Vector3(), calm = deformOf(b) > 0, marks = calm ? marksOf(b.parts, b.skins) : undefined;
  b.parts.forEach((p, m) => {
    const skin = b.skins[m];
    const full = calm && drapeOf(skin?.material) > 0;
    const layers = [0, 1].map((l) => [0, 1, 2].map((q) => source(skin, `_shape${l * 3 + q}`, p.n)));
    if (!layers[0][0] && !layers[1][0]) return;
    const out = [blank(p.n), blank(p.n)], tilt = blank(p.n);
    layers.forEach((L, l) => {
      const head = L[0];
      if (!head) return;
      const A = out[l], D = l ? null : [0, 1, 2].map(() => new Float32Array(p.n * 3));
      let any = 0;
      for (let i = 0; i < p.n; i++) {
        const g = Math.round(head.getW(i)) - 1;
        if (g < 0 || g >= GROUPS.length) continue;
        const r = GROUPS[g].face ? FACE_OFF : OFF;
        let moved = false;
        for (let q = 0; q < 3; q++) {
          const S = L[q];
          if (!S) continue;
          v.set(S.getX(i), S.getY(i), S.getZ(i));
          if (!(v.lengthSq() > 1e-10)) continue;
          b.D.carry?.(m, i, v);
          const G = GROUPS[g];
          if (full && !G.face) v.clampLength(0, OFF);
          else if (calm && (G.shapes === SLEEVE || (G.shapes === TORSO && q < 2))) calmShape(b.rig, p, i, G.side, G.shapes[q] !== 'elbow', v);
          else if (calm && G.shapes[q] === 'hem' && !marks?.has(p)) v.multiplyScalar(HEM_SHAPE);
          A[i * 4 + q] = pack(v.x, v.y, v.z, r);
          if (D) v.toArray(D[q], i * 3);
          moved = true;
        }
        if (!moved) continue;
        A[i * 4 + 3] = g + 1;
        any++;
      }
      count += any;
      if (!D || !any || p.kind !== 'body') return;
      const I = triangles(p.g), { id, m: wm } = weld(p.P, p.n), base = normals(p.P, p.n, I, id, wm), Q = new Float32Array(p.n * 3);
      for (let q = 0; q < 3; q++) {
        for (let k = 0; k < Q.length; k++) Q[k] = p.P[k] + D[q][k];
        const Nn = normals(Q, p.n, I, id, wm);
        for (let i = 0; i < p.n; i++) {
          if (!A[i * 4 + 3]) continue;
          tilt[i * 4 + q] = pack(Nn[i * 3] - base[i * 3], Nn[i * 3 + 1] - base[i * 3 + 1], Nn[i * 3 + 2] - base[i * 3 + 2], TILT_OFF);
        }
      }
    });
    p.g.setAttribute(ATTR, new BufferAttribute(out[0], 4));
    p.g.setAttribute(MORE, new BufferAttribute(out[1], 4));
    p.g.setAttribute(TILT, new BufferAttribute(tilt, 4));
  });
  const sim = bindSim(b);
  if (sim) return { count: count + sim.count, sim };
  return count ? { count } : null;
}

const qa = new Quaternion(), qb = new Quaternion(), dir = new Vector3();
function weight(table: Float32Array, o: number, D: Driver, s: number) {
  qa.fromArray(table, o + D.from(s) * 8).invert().multiply(qb.fromArray(table, o + D.to(s) * 8));
  const a = D.angle(dir.set(0, -1, 0).applyQuaternion(qa));
  return sm(a, D.lo, D.hi) * (1 - 0.4 * sm(a, D.over, D.over + 0.5));
}
const lift = (t: Float32Array, o: number, s: number) => {
  qa.fromArray(t, o + HIPS * 8).invert().multiply(qb.fromArray(t, o + thigh(s) * 8));
  return fwd(dir.set(0, -1, 0).applyQuaternion(qa));
};

const one = (x: number | undefined) => (x && x > 0 ? Math.min(1, x) : 0);

function pose(f: Frame, B?: Bound) {
  if (B?.sim) poseSim(f, B.sim);
  const t = f.table, life = living(f), st = f.state;
  const face: Partial<Record<Shape, number>> = {
    smile: one(st.smile), frown: one(st.frown), surprise: one(st.surprise + (life ? 0.4 * life.face[BROW] + 0.4 * life.face[WIDE] : 0)),
    blink: one(st.blink), jaw: one(st.jaw), breath: one(life?.fill),
  };
  const seated = sm(Math.min(lift(t, f.out, 0), lift(t, f.out, 1)), 0.8, 1.2);
  for (let g = 0; g < GROUPS.length; g++) {
    const G = GROUPS[g], i = f.out + (NB + slotOf(g)) * 8;
    for (let q = 0; q < 3; q++) {
      const s = G.shapes[q], D = DRIVERS[s];
      t[i + 4 + q] = f.w * (D ? weight(t, f.out, D, G.side) * (D.swing ? 1 - seated : 1) : face[s] ?? 0);
    }
  }
}

const un = (x: N, r: N) => {
  const a = floor(x.div(65536)), b = floor(x.div(256)), d = x.sub(b.mul(256));
  return vec3(a, b.sub(a.mul(256)), d).sub(128).mul(r);
};

function vertex(v: Vertex) {
  if (surely(SIM[0])) {
    simVertex(v);
    if (!surely(ATTR)) return;
  }
  const c = read(ATTR).toVar(), c2 = holds(MORE) ? read(MORE).toVar() : null, k = read(TILT).toVar();
  If(c.w.greaterThan(0.5), () => {
    const w = v.slot(c.w.add(SLOT - 1))[1].toVar();
    const r = select(c.w.greaterThan(6.5), FACE_OFF / 127, OFF / 127).toVar();
    v.p.addAssign(un(c.x, r).mul(w.x).add(un(c.y, r).mul(w.y)).add(un(c.z, r).mul(w.z)));
    const s = TILT_OFF / 127;
    v.n.assign(normalize(v.n.add(un(k.x, s).mul(w.x)).add(un(k.y, s).mul(w.y)).add(un(k.z, s).mul(w.z))));
  });
  if (c2) If(c2.w.greaterThan(0.5), () => {
    const w = v.slot(c2.w.add(SLOT - 1))[1].toVar();
    const r = select(c2.w.greaterThan(6.5), FACE_OFF / 127, OFF / 127).toVar();
    v.p.addAssign(un(c2.x, r).mul(w.x).add(un(c2.y, r).mul(w.y)).add(un(c2.z, r).mul(w.z)));
  });
}

export const correct: Lane<Bound> = { own: true, name: 'correct', attrs: [ATTR, MORE, TILT, ...SIM], bind, pose, vertex };
