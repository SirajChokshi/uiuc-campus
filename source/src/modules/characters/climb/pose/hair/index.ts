import { Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { JUMP } from '../../../detail/sway.ts';
import { HEAD, NB } from '../../../rig.ts';
import { animated } from '../authored.ts';
import { read } from '../store.ts';
import type { Binding, Frame, Lane, N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { AROUND, CROWN, KEEP, MOVE, REGIONS, layHair, type Layout } from './layout.ts';

const T: N = TSL;
const { If, dot, floor, max, mix, mod } = T;
const FIRST = RANGE.hair[0];

export const TUNE = {
  inertia: 0.09,
  drag: 0.12,
  damp: 0.4,
  lift: 0.6,
  turn: 0.01,
  inward: 0.35,
  outward: 0.45,
};

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const soft = (x: number) => Math.tanh(x);
const UP = new Vector3(0, 1, 0);

export interface State {
  seen: number;
  o: Float32Array; ov: Float32Array;
  last: Vector3[]; v: Vector3[]; a: Vector3[];
  yaw: number; spin: number; spinA: number;
  of: object | null;
}

const makeState = (): State => ({
  seen: 0, o: new Float32Array(REGIONS * 3), ov: new Float32Array(REGIONS * 3),
  last: Array.from({ length: REGIONS }, () => new Vector3()), v: Array.from({ length: REGIONS }, () => new Vector3()), a: Array.from({ length: REGIONS }, () => new Vector3()),
  yaw: 0, spin: 0, spinA: 0, of: null,
});

const hq = new Quaternion(), ht = new Vector3(), wq = new Quaternion(), inv = new Quaternion(), yq = new Quaternion();
const pos = new Vector3(), vel = new Vector3(), acc = new Vector3(), goal = new Vector3(), tmp = new Vector3(), fwd = new Vector3();

function reset(S: State) {
  S.seen = 0; S.o.fill(0); S.ov.fill(0); S.spin = 0; S.spinA = 0;
  for (let r = 0; r < REGIONS; r++) { S.v[r].set(0, 0, 0); S.a[r].set(0, 0, 0); }
}

function limit(g: Vector3, away: Vector3) {
  g.set(soft(g.x), soft(g.y), soft(g.z));
  const d = g.dot(away);
  if (d < 0) g.addScaledVector(away, -d + TUNE.inward * Math.tanh(d / TUNE.inward));
  return g;
}

function pose(f: Frame, L: Layout, S: State) {
  if (f.w <= 0) return;
  const st = f.P.stance, dt = f.dt, o = f.out + HEAD * 8;
  hq.fromArray(f.table, o); ht.fromArray(f.table, o + 4);
  wq.copy(yq.setFromAxisAngle(UP, st.yaw)).multiply(hq);
  inv.copy(wq).invert();
  fwd.set(0, 0, -1).applyQuaternion(wq);
  const yaw = Math.atan2(fwd.x, fwd.z);

  const place = (r: number) => {
    pos.copy(L.regions[r].at).applyQuaternion(hq).add(ht).multiplyScalar(st.size);
    pos.applyAxisAngle(UP, st.yaw);
    pos.x += st.x; pos.y += st.y; pos.z += st.z;
    return pos;
  };
  if (dt <= 0) {
    if (f.jumped || S.of !== f.anim || S.seen < 2) { if (S.seen) reset(S); return; }
    write(f, S);
    return;
  }
  S.of = f.anim;
  if (f.jumped || !S.seen || dt > 0.5 || place(0).distanceTo(S.last[0]) > JUMP) {
    reset(S);
    for (let r = 0; r < REGIONS; r++) S.last[r].copy(place(r));
    S.yaw = yaw; S.seen = 1;
    return;
  }
  const kv = 1 - Math.exp(-20 * dt), ka = 1 - Math.exp(-16 * dt);
  let dy = yaw - S.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); S.yaw = yaw;
  const was = S.spin;
  S.spin += (clamp(dy / dt, -15, 15) - S.spin) * kv;
  S.spinA += (clamp((S.spin - was) / dt, -150, 150) - S.spinA) * ka;
  const steps = Math.ceil(dt / 0.01), h = dt / steps;
  for (let r = 0; r < REGIONS; r++) {
    const R = L.regions[r], V = S.v[r], A = S.a[r];
    vel.subVectors(place(r), S.last[r]).divideScalar(dt);
    S.last[r].copy(pos);
    if (S.seen === 1) V.copy(vel);
    tmp.copy(V);
    V.lerp(vel, kv);
    acc.subVectors(V, tmp).divideScalar(dt).clampLength(0, 40);
    A.lerp(acc, ka);
    goal.copy(A).applyQuaternion(inv).multiplyScalar(-TUNE.inertia);
    tmp.copy(V).applyQuaternion(inv);
    goal.addScaledVector(tmp, -TUNE.drag);
    goal.y *= TUNE.lift;
    if (r < AROUND) {
      const t = -S.spinA * TUNE.turn - S.spin * 0.03;
      goal.x += R.away.z * t; goal.z -= R.away.x * t;
    }
    limit(goal, R.away);
    const om = R.rate * (0.92 + 0.03 * (r % 5)), K = om * om, C = 2 * TUNE.damp * om;
    for (let c = 0; c < 3; c++) {
      const i = r * 3 + c, g = goal.getComponent(c);
      for (let k = 0; k < steps; k++) { S.ov[i] += (K * (g - S.o[i]) - C * S.ov[i]) * h; S.o[i] += S.ov[i] * h; }
      if (Math.abs(S.o[i]) > 1.3) { S.o[i] = clamp(S.o[i], -1.3, 1.3); S.ov[i] = 0; }
    }
    const k = r * 3, len = Math.hypot(S.o[k], S.o[k + 1], S.o[k + 2]);
    if (len > 1.25) for (let c = 0; c < 3; c++) S.o[k + c] *= 1.25 / len;
  }
  S.seen = 2;
  write(f, S);
}

function write(f: Frame, S: State) {
  const Tb = f.table;
  let most = 0;
  for (let i = 0; i < S.o.length; i++) most = Math.max(most, Math.abs(S.o[i]), Math.abs(S.ov[i]) * 0.05);
  if (most < 0.004) { S.o.fill(0); S.ov.fill(0); return; }
  for (let r = 0; r < REGIONS; r++) {
    const i = f.out + (NB + FIRST + r) * 8;
    Tb[i] = S.o[r * 3] * f.w; Tb[i + 1] = S.o[r * 3 + 1] * f.w; Tb[i + 2] = S.o[r * 3 + 2] * f.w; Tb[i + 3] = 0;
    Tb[i + 4] = S.ov[r * 3] * f.w; Tb[i + 5] = S.ov[r * 3 + 1] * f.w; Tb[i + 6] = S.ov[r * 3 + 2] * f.w;
  }
}

const RIPPLE = 0.04;

export function offsetOf(table: Float32Array, out: number, M: ArrayLike<number>, K: ArrayLike<number>, i: number, res: Vector3) {
  const a = M[i * 4], r0 = Math.floor(a), u = a - r0, c = M[i * 4 + 2], w = (M[i * 4 + 3] - 0.5) * RIPPLE;
  const at = (r: number) => out + (NB + FIRST + r) * 8;
  const s0 = at(r0 % AROUND), s1 = at((r0 + 1) % AROUND), sc = at(CROWN);
  const comp = (k: number) => { const x = table[s0 + k] + (table[s1 + k] - table[s0 + k]) * u; return x + (table[sc + k] - x) * c; };
  res.set(comp(0) + comp(4) * w, comp(1) + comp(5) * w, comp(2) + comp(6) * w).multiplyScalar(M[i * 4 + 1]);
  if (!res.lengthSq()) return res;
  const n = new Vector3(K[i * 4], K[i * 4 + 1], K[i * 4 + 2]), d = res.dot(n), room = K[i * 4 + 3];
  if (d < -room) res.addScaledVector(n, -room - d);
  else if (d > 0) res.addScaledVector(n, (TUNE.outward - 1) * d);
  return res;
}

function vertex(v: Vertex) {
  const M = read(MOVE).toVar(), K = read(KEEP).toVar();
  If(M.y.greaterThan(0), () => {
    const r0 = floor(M.x).toVar(), u = M.x.sub(r0).toVar(), r1 = mod(r0.add(1), AROUND).toVar();
    const [a0, b0] = v.slot(r0.add(FIRST)), [a1, b1] = v.slot(r1.add(FIRST)), [ac, bc] = v.slot(FIRST + CROWN);
    const sw = mix(mix(a0.xyz, a1.xyz, u), ac.xyz, M.z), rt = mix(mix(b0.xyz, b1.xyz, u), bc.xyz, M.z);
    const off = sw.add(rt.mul(M.w.sub(0.5).mul(RIPPLE))).mul(M.y).toVar();
    const n = K.xyz, d = dot(off, n).toVar();
    off.addAssign(n.mul(max(K.w.negate().sub(d), 0).add(max(d, 0).mul(TUNE.outward - 1))));
    v.p.addAssign(off);
  });
}

export const hair: Lane<Layout, State> = {
  own: true, name: 'hair',
  attrs: [MOVE, KEEP],
  bind: (b: Binding) => !animated(b) ? null : layHair(b.parts, b.skins, b.rig, b.D.chains),
  state: makeState,
  pose,
  vertex,
};
