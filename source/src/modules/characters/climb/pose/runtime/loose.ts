

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../../../detail/bind.ts';
import { CHEST, HEAD, HIPS, NB, NECK, SPINE, clav, foot, fore, hand, shin, thigh, upper, type Rig } from '../../../rig.ts';
import { animated } from '../authored.ts';
import { ATTR, LOOSE_STEP, clothOf } from '../folds/layout.ts';
import type { Binding, Frame, Lane, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';

const T: any = TSL;
const { If, attribute, floor, sin } = T;
const FIRST = RANGE.runtime[0];

const GROUPS = [
  { bone: HIPS, at: [0, -0.08, 0], stiff: 9, most: 0.03 },
  { bone: CHEST, at: [0, 0.05, 0.05], stiff: 10, most: 0.022 },
  { bone: HEAD, at: [0, 0.12, 0], stiff: 13, most: 0.012 },
  { bone: fore(0), at: [0, -0.08, 0], stiff: 11, most: 0.016 },
  { bone: fore(1), at: [0, -0.08, 0], stiff: 11, most: 0.016 },
  { bone: thigh(0), at: [0, -0.2, 0], stiff: 11, most: 0.014 },
  { bone: thigh(1), at: [0, -0.2, 0], stiff: 11, most: 0.014 },
  { bone: shin(0), at: [0, -0.25, 0], stiff: 12, most: 0.016 },
  { bone: shin(1), at: [0, -0.25, 0], stiff: 12, most: 0.016 },
];
const LEVELS = 31;
const sm = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(2, x) : 0);

export function clothAt(R: THREE.Vector3[], share: ArrayLike<number>, x: number, y: number, z: number, out: number[]) {
  const s = x < 0 ? 0 : 1, H = R[HIPS], C = R[CHEST], Nk = R[NECK], U = R[upper(s)], E = R[fore(s)], W = R[hand(s)], K = R[shin(s)], F = R[foot(s)], Th = R[thigh(s)];
  const arm = share[upper(s)] + share[fore(s)], leg = share[thigh(s)] + share[shin(s)];
  const torso = share[HIPS] + share[SPINE] + share[CHEST] + share[clav(s)];
  if (leg > torso && leg > 0.3) {
    const own = sm(leg - torso, 0, 0.6);
    if (y > K.y) { out[0] = 5 + s; out[1] = own * (0.4 + 0.4 * sm(y, Th.y - 0.05, K.y + 0.1)) * sm(y, K.y, K.y + 0.08); }
    else { out[0] = 7 + s; out[1] = own * (0.5 + 0.5 * sm(y, K.y, F.y + 0.05)) * sm(y, K.y, K.y - 0.08); }
    return out;
  }
  if (arm > torso && arm > 0.3) {
    const t = (U.y - y) / (U.y - W.y);
    out[0] = 3 + s;
    out[1] = sm(arm - torso, 0, 0.6) * sm(t, 0.1, 0.4) * (1 - sm(t, 0.8, 0.95)) * (y > E.y ? 0.7 : 1);
    return out;
  }
  const own = sm(torso - Math.max(arm, leg), 0, 0.5);
  if (y > C.y - 0.05) {
    const hood = sm(y, Nk.y - 0.16, Nk.y - 0.08) * sm(z, C.z + 0.04, C.z + 0.16);
    out[0] = 1; out[1] = own * Math.max(hood, 0.4 * sm(y, Nk.y, C.y) * sm(y, C.y - 0.05, C.y + 0.03));
    return out;
  }
  out[0] = 0;
  out[1] = own * sm(y, C.y - 0.05, H.y - 0.02);
  return out;
}

function lay(p: Part, rig: Rig, gain: number, hair: THREE.BufferAttribute | null) {
  const A = p.g.attributes[ATTR] as THREE.BufferAttribute | undefined;
  if (!A?.isBufferAttribute) return 0;
  const a = A.array as Float32Array, share = new Float32Array(NB), o = [0, 0];
  let n = 0;
  for (let i = 0; i < p.n; i++) {
    const c = i * 4;
    let k = 0, g = 2;
    if (hair) {
      if (p.S[i]) k = hair.getW(i);
    } else if (clothOf(p.S[i]) > 0) {
      share.fill(0);
      for (let j = 0; j < 4; j++) share[p.B[c + j]] += p.W[c + j];
      clothAt(rig.rest, share, p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2], o);
      g = o[0]; k = o[1] * clothOf(p.S[i]);
    }
    const lv = Math.round(Math.min(1, k * gain) * LEVELS);
    if (lv <= 0) continue;
    a[c + 2] += LOOSE_STEP * (g * (LEVELS + 1) + lv);
    n++;
  }
  return n;
}

interface Bound { at: THREE.Vector3[] }
interface State { seen: boolean; last: THREE.Vector3[]; vel: THREE.Vector3[]; off: THREE.Vector3[]; ov: THREE.Vector3[]; phase: number }

const UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), inv = new THREE.Quaternion(), pos = new THREE.Vector3(), v = new THREE.Vector3(), acc = new THREE.Vector3(), goal = new THREE.Vector3();

function vertex(vx: Vertex) {
  const a = attribute(ATTR, 'vec4');
  const code = floor(a.z.add(0.5).div(LOOSE_STEP)).toVar();
  If(code.greaterThan(0.5), () => {
    const g = floor(code.add(0.5).div(LEVELS + 1)).toVar(), k = code.sub(g.mul(LEVELS + 1)).div(LEVELS);
    const [s0, s1] = vx.slot(g.add(FIRST));
    const o = s0.xyz.toVar(), ph = s1.x, amp = s1.y;
    const p = T.positionGeometry;
    const wave = sin(p.y.mul(38).add(p.x.mul(17)).add(p.z.mul(11)).sub(ph)).mul(0.6).add(sin(p.x.mul(29).sub(p.y.mul(21)).add(ph.mul(1.3))).mul(0.4));
    vx.p.addAssign(o.mul(k).add(vx.n.mul(wave.mul(amp).mul(k))));
  });
}

export const loose: Lane<Bound, State> = {
  name: 'loose',
  bind(b: Binding) {
    if (animated(b)) return null;
    let n = 0;
    b.parts.forEach((p, m) => {
      const x = (b.skins[m].material as THREE.Material | undefined)?.userData ?? {};
      if (p.kind === 'hair') {
        const g = num(x.loose), S = b.skins[m].geometry.attributes._surf as THREE.BufferAttribute | undefined;
        if (g && S?.itemSize === 4 && S.count === p.n) n += lay(p, b.rig, g, S);
      } else if (p.kind === 'body') {
        const g = num(x.loose);
        if (g) n += lay(p, b.rig, g, null);
      }
    });
    if (!n) return null;
    return { at: GROUPS.map((G) => b.rig.rest[G.bone].clone().add(new THREE.Vector3(...G.at))) };
  },
  state: () => ({ seen: false, last: GROUPS.map(() => new THREE.Vector3()), vel: GROUPS.map(() => new THREE.Vector3()),
    off: GROUPS.map(() => new THREE.Vector3()), ov: GROUPS.map(() => new THREE.Vector3()), phase: 0 }),
  pose(f: Frame, B: Bound, S: State) {
    const t = f.table, st = f.P.stance, dt = f.dt;
    if (f.jumped || dt > 0.5) S.seen = false;
    let speed = 0;
    GROUPS.forEach((G, i) => {
      const o = f.src + G.bone * 8;
      q.fromArray(t, o);
      pos.copy(B.at[i]).applyQuaternion(q);
      pos.x += t[o + 4]; pos.y += t[o + 5]; pos.z += t[o + 6];
      pos.multiplyScalar(st.size); pos.x *= st.flip;
      pos.applyAxisAngle(UP, st.yaw); pos.x += st.x; pos.y += st.y; pos.z += st.z;
      const off = S.off[i], ov = S.ov[i], vel = S.vel[i];
      if (!S.seen) { off.set(0, 0, 0); ov.set(0, 0, 0); vel.set(0, 0, 0); }
      else if (dt > 0) {
        v.subVectors(pos, S.last[i]).divideScalar(dt).clampLength(0, 12);
        acc.subVectors(v, vel).divideScalar(dt).clampLength(0, 40);
        vel.lerp(v, 1 - Math.exp(-20 * dt));
        goal.copy(acc).multiplyScalar(-0.0016).addScaledVector(vel, -0.004);
        goal.clampLength(0, G.most);
        const K = G.stiff * G.stiff, C = 2 * 0.35 * G.stiff, steps = Math.ceil(dt / 0.01), h = dt / steps;
        for (let s = 0; s < steps; s++) {
          ov.addScaledVector(v.subVectors(goal, off), K * h).multiplyScalar(Math.exp(-C * h));
          off.addScaledVector(ov, h);
        }
        off.clampLength(0, G.most * 1.3);
      }
      S.last[i].copy(pos);
      speed = Math.max(speed, vel.length());
      v.copy(off).applyAxisAngle(UP, -st.yaw);
      v.x *= st.flip;
      v.applyQuaternion(inv.copy(q).invert()).multiplyScalar(f.w / Math.max(st.size, 1e-3));
      const w = f.out + (NB + FIRST + i) * 8;
      t[w] = v.x; t[w + 1] = v.y; t[w + 2] = v.z;
      t[w + 5] = Math.min(1, off.length() / G.most) * G.most * 0.35 * f.w;
    });
    S.seen = true;
    S.phase = (S.phase + dt * (2 + 4 * Math.min(speed, 6))) % (Math.PI * 20);
    for (let i = 0; i < GROUPS.length; i++) t[f.out + (NB + FIRST + i) * 8 + 4] = S.phase;
  },
  vertex,
};
