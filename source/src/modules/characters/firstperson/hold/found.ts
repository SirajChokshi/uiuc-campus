import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { mixFinger, mixPose } from '../arms/hand.ts';
import type { Arms } from '../types.ts';
import { Fingers, drum, slab, within, type Solid } from './digits.ts';
import type { Fit, Grasp } from './fit.ts';
import { onto, orient } from './hand.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export type Pair = [THREE.Vector3, THREE.Vector3];
const pair = (f: number[], p: number[]): Pair => [V(f[0], f[1], f[2]), V(p[0], p[1], p[2])];

export type FoundKind = 'phone' | 'small' | 'keys' | 'tube';

export interface Found {
  rest: Float32Array; open: Float32Array; shut: Float32Array; slack: Float32Array;
  enter: THREE.Vector3;
  take: Pair;
  carry: Pair; glance: Pair;
  at: THREE.Vector3; look: THREE.Vector3;
  solid: Solid;
}

function seatIn(F: Fit, g: Grasp): Fit {
  const inHand = new THREE.Matrix4().makeRotationFromQuaternion(g.turn.clone().invert()).setPosition(g.seat).multiply(new THREE.Matrix4().makeTranslation(-g.on.x, -g.on.y, -g.on.z));
  return { ...F, grasps: [g], inHand };
}
const grasp = (shape: Shape, turn: THREE.Quaternion, seat: THREE.Vector3, on: THREE.Vector3, radius = 0): Grasp => ({ side: 1, shape, shape2: shape, mix: 0, radius, turn, seat, on, firm: true });

function ready(D: Fingers, like: Float32Array, k: number) {
  const p = D.pose('open', 'ball', 0.45);
  return mixPose(p, p, like, k);
}

function wrapOn(D: Fingers, open: Float32Array, toward: Float32Array, s: Solid, most: number[], give = 0.0015) {
  const p = open.slice();
  for (let d = 0; d < 4; d++) D.close(p, d, open, toward, s, most[d], give);
  return p;
}

function eased(shut: Float32Array, open: Float32Array, k: number[]) {
  const p = shut.slice();
  for (let d = 0; d < 5; d++) mixFinger(p, open, d, k[d]);
  return p;
}

function phone(F: Fit, arms: Arms, D: Fingers): Fit {
  const h = arms.hold(1, 'phone'), n = h.normal.clone().normalize(), top = h.axis.clone().normalize();
  if (top.z > 0) top.negate();
  const turn = onto(top, n, V(0, 1, 0), V(0, 0, 1), new THREE.Quaternion());
  const own = D.pose('phone');
  const body = slab(0.036, 0.075, 0.0042, 0.003), mid = V().applyMatrix4(F.inner);
  let G = seatIn(F, grasp('phone', turn, h.at.clone(), mid));
  const back = G.inHand.clone().invert();
  let past = 0;
  for (let d = 1; d < 4; d++) past += (-0.036 - (D.finger(own, d)[d * 4 + 3].clone().applyMatrix4(back).x - mid.x)) / 3;
  const draw = Math.min(0.01, Math.max(0, past - 0.002));
  G = seatIn(F, grasp('phone', turn, h.at.clone(), mid.clone().add(V(draw, 0, 0))));
  const s = within((x, y, z) => body(x - mid.x, y - mid.y, z - mid.z), G.inHand);
  const shut = own.slice();
  for (let d = 1; d < 4; d++) if (D.finger(own, d)[d * 4 + 3].clone().applyMatrix4(back).x - draw - mid.x < -0.034) D.curlOn(shut, d, s, [0.3, 0.8, 0.5], 0.002);
  const inv = G.inHand.clone().invert(), tip = D.finger(own, 4)[19].clone().applyMatrix4(inv);
  tip.x = Math.max(tip.x, mid.x + 0.036);
  D.thumbTo(shut, tip.applyMatrix4(G.inHand), s, ['phone'], 0.0015);
  const open = own.slice(), wide = D.pose('open', 'flat', 0.5);
  for (let d = 0; d < 4; d++) { mixFinger(open, wide, d, 0.8); D.bend(open, d, 0, -0.12); }
  mixFinger(open, D.pose('open'), 4, 0.7);
  open[61] = 0;
  G.found = {
    rest: D.pose('relaxed'), open, shut, slack: eased(shut, open, [0.1, 0.12, 0.12, 0.14, 0.2]),
    enter: V(0.01, -0.04, -0.01), solid: s,
    take: pair([-0.6, -0.5, 0.6], [-0.6, -0.75, 0.2]),
    carry: pair([-0.55, 0.05, 0.85], [-0.7, 0.68, -0.15]),
    glance: pair([-0.6, 0.35, 0.7], [-0.5, 0.5, -0.7]),
    at: V(0.18, -0.215, 0.39), look: V(0.13, -0.16, 0.37),
  };
  return G;
}

function small(F: Fit, D: Fingers, keys: boolean): Fit {
  const L = D.palm / 0.0735, h = F.half;
  const hx = keys ? 0.014 : h.x, hy = keys ? 0.012 : h.y, hz = keys ? 0.004 : h.z;
  const on = keys ? V(0, -0.006, 0).applyMatrix4(F.inner) : V();
  const body = slab(hx, hy, hz, Math.min(hz, 0.01) * 0.9);
  const pinch = D.pose('pinch'), tipI = D.finger(pinch, 0)[3].clone(), tipT = D.finger(pinch, 4)[19].clone();
  const outward = V(0.15, -0.55, -0.8).normalize();
  const across = V(0.35, 0.8, -0.5); across.addScaledVector(outward, -across.dot(outward)).normalize();
  const carry = pair([-0.5, 0.15, 0.85], [-0.8, 0.55, -0.2]);
  const turn = onto(across, outward, V(0, 0, 1), V(0, 1, 0), new THREE.Quaternion());
  if (keys) {
    const held = orient(V(carry[0].x, carry[0].y, -carry[0].z), V(carry[1].x, carry[1].y, -carry[1].z), new THREE.Quaternion()).invert();
    onto(V(-0.45, -1, -0.1).applyQuaternion(held), across, V(0, 1, 0), V(0, 0, 1), turn);
  }
  const seat = tipI.lerp(tipT, 0.5).addScaledVector(outward, hy * (keys ? 0.2 : 0.4)).addScaledVector(across, 0.006 * L);
  const G = seatIn(F, grasp('pinch', turn, seat, on));
  const s = within((x, y, z) => body(x - on.x, y - on.y, z - on.z), G.inHand);
  const open = ready(D, D.pose('cup'), 0.25);
  const to = D.pose('pinch', 'fist', 0.3);
  const shut = wrapOn(D, open, to, s, [1, 1, 0.75, 0.7]);
  const goal = on.clone().add(V(0, -0.2 * hy, -hz - D.thick)).applyMatrix4(G.inHand);
  D.thumbTo(shut, goal, s, ['pinch', 'grip', 'relaxed', 'phone', 'dart'], 0.0015);
  shut[61] = 0.3;
  G.found = {
    rest: D.pose('relaxed'), open, shut, slack: eased(shut, open, [0.03, 0.06, 0.15, 0.18, 0.03]),
    enter: outward.clone().multiplyScalar(0.05), solid: s,
    take: pair([-0.45, -0.75, 0.5], [-0.4, -0.6, -0.6]),
    carry, glance: pair([-0.5, 0.5, 0.7], [-0.7, 0.4, -0.6]),
    at: V(0.15, keys ? -0.185 : -0.2, 0.38), look: V(0.11, -0.15, 0.36),
  };
  return G;
}

function tube(F: Fit, D: Fingers): Fit {
  const g0 = F.grasps[0], r = g0.radius || 0.038;
  const G = seatIn(F, grasp(g0.shape, g0.turn.clone(), g0.seat.clone(), g0.on.clone(), r));
  const s = within(drum(r, F.half.y), G.inHand);
  const own = D.pose(g0.shape, g0.shape, 0, r), open = D.pose('open', 'ball', 0.4);
  const shut = wrapOn(D, open, own, s, [1, 1, 1, 1], 0.004);
  const goal = D.finger(own, 4)[19].clone();
  D.thumbTo(shut, goal, s, [g0.shape, 'cup', 'grip_wide', 'ball'], 0.003);
  const wide = open.slice();
  for (let k = 0.6; k >= 0; k -= 0.1) { mixFinger(open, shut, 4, 1); mixFinger(open, wide, 4, k); if (D.gap(open, 4, s, 1) > -0.002) break; }
  shut[61] = own[61];
  G.found = {
    rest: D.pose('relaxed'), open, shut, slack: eased(shut, open, [0.06, 0.05, 0.05, 0.06, 0.06]),
    enter: V(0.02, -0.07, -0.03), solid: s,
    take: pair([-0.35, -0.6, 0.7], [-0.2, -1, 0.1]),
    carry: pair([-0.35, -0.4, 0.85], [-0.9, 0.35, -0.2]),
    glance: pair([-0.4, -0.3, 0.85], [-0.9, 0.4, -0.2]),
    at: V(0.22, -0.23, 0.42), look: V(0.21, -0.21, 0.42),
  };
  return G;
}

export function fitFound(kind: FoundKind, F: Fit, arms: Arms): Fit {
  const D = Fingers.of(arms);
  if (!D) return F;
  switch (kind) {
    case 'phone': return phone(F, arms, D);
    case 'small': return small(F, D, false);
    case 'keys': return small(F, D, true);
    case 'tube': return tube(F, D);
    default: { const never: never = kind; void never; return F; }
  }
}
