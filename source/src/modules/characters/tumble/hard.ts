import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, foot, shin, sx, thigh, toe, upper } from '../rig.ts';
import type { TumbleWay } from './names.ts';
import { clamp, curve, ease, mix } from './poser.ts';
import { Frames, WAYS, bendOf, clearance, girth, reach, sample, spare, type Pose } from './track.ts';

export const HARD = 1.7, HARD_LANDS = 0.55, HARD_STOPS = 1.53;
export const HARD_FRAMES = 51;

const TAU = Math.PI * 2, UP = new Vector3(0, 1, 0);
const q = new Quaternion(), q2 = new Quaternion(), keep = new Quaternion(), e = new Euler(), v = new Vector3(), w = new Vector3(), mid = new Vector3(), hint = new Vector3();

type Shape = number[];
const shape = (l: number[], r: number[], a: number[], b: number[], curl: number, nod: number): Shape => [...l, ...r, ...a, ...b, curl, nod];

function limbs(r: Rig, s: Shape) {
  const twist = 0.25 * (s[0] - s[3]);
  r.bend(SPINE, s[12] / 2, twist).bend(CHEST, s[12] / 2, twist);
  r.bend(NECK, s[13] * 0.45, 0.15, 0.05).bend(HEAD, s[13] * 0.55, 0.2, 0.08);
  for (let i = 0; i < 2; i++) {
    const k = sx(i), o = i * 3, m = 6 + i * 3;
    r.local[thigh(i)].setFromEuler(e.set(s[o], -k * 0.1, k * s[o + 1], 'ZXY'));
    r.rot(shin(i), -s[o + 2]).rot(foot(i), -0.35).rot(toe(i), 0);
    r.shrug(i, 0.12 * clamp(s[m + 1]));
    r.swing(i, s[m], s[m + 1], s[m + 2], 0.35, 0.3);
    r.grip(i, 0.05);
  }
}

function unfold(r: Rig, a: number, fallback: number) {
  const b = a + 1, c = a + 2;
  bendOf(r, a, hint, fallback);
  for (let n = 0; n < 2; n++) {
    const low = girth(b) - r.at[b].y;
    if (low > 0) {
      w.subVectors(r.at[b], r.at[a]);
      const len = w.length(), y = Math.min(len * 0.9, w.y + low + 0.01);
      mid.set(w.x, 0, w.z);
      if (mid.lengthSq() < 1e-5) mid.set(hint.x, 0, hint.z + 1e-3);
      mid.setLength(Math.sqrt(Math.max(0.005, len * len - y * y))).setY(y).normalize();
      r.setWorld(a, q2.setFromUnitVectors(w.normalize(), mid).multiply(r.world[a]));
      r.fk(b);
    }
    const under = Math.max(girth(c) - r.at[c].y, girth(c + 1) - r.at[c + 1].y);
    if (under <= 0) { if (low <= 0) break; continue; }
    v.copy(r.at[c]); v.y += under + 0.01;
    keep.copy(r.local[c]);
    reach(r, a, v, hint);
    r.local[c].copy(keep); r.fk(c);
  }
}

interface Style {
    top: number;
  shapes: [number, Shape][];
}

const ROLL: [number, Shape][] = [
  [0.9, shape([1.0, 0.2, 1.4], [0.35, 0.25, 0.7], [1.1, 0.35, 1.6], [0.5, 0.8, 1.1], 0.5, 0.5)],
  [1.2, shape([0.45, 0.25, 0.8], [0.9, 0.15, 1.3], [0.5, 0.85, 1.0], [1.1, 0.4, 1.5], 0.4, 0.35)],
  [1.7, shape([0.3, 0.2, 0.6], [0.5, 0.2, 0.9], [0.7, 0.6, 1.0], [0.7, 0.6, 1.0], 0.2, 0.15)],
];
const swap = (list: [number, Shape][]): [number, Shape][] => list.map(([t, s]) => [t, [...s.slice(3, 6), ...s.slice(0, 3), ...s.slice(9, 12), ...s.slice(6, 9), ...s.slice(12)]]);
const SIDE: [number, Shape][] = [
  [0, shape([0.1, 0.1, 0.3], [0.1, 0.15, 0.3], [0.3, 0.5, 0.5], [0.3, 0.5, 0.5], 0.1, 0)],
  [0.14, shape([0.5, 0.0, 0.9], [0.3, 0.45, 0.5], [0.7, 1.25, 0.6], [1.0, 0.2, 1.0], 0.35, 0.15)],
  [0.36, shape([0.8, 0.15, 1.2], [0.4, 0.3, 0.7], [1.0, 1.0, 0.8], [1.2, 0.45, 1.1], 0.45, 0.3)],
  [0.6, shape([1.0, 0.15, 1.3], [0.5, 0.25, 1.0], [1.1, 0.5, 1.3], [1.0, 0.3, 1.4], 0.55, 0.4)],
  ...ROLL,
];
const STYLE: Record<TumbleWay, Style> = {
  forward: { top: 1.15, shapes: [
    [0, shape([0.1, 0.1, 0.3], [0, 0.1, 0.3], [0.3, 0.4, 0.4], [0.3, 0.4, 0.4], -0.1, -0.2)],
    [0.12, shape([0.5, 0.15, 1.1], [0.25, 0.2, 0.8], [0.4, 1.15, 0.5], [0.1, 1.05, 0.7], -0.3, -0.4)],
    [0.36, shape([-0.15, 0.2, 1.2], [0.3, 0.25, 0.9], [1.4, 0.85, 0.6], [1.1, 0.75, 0.9], 0.15, -0.25)],
    [0.6, shape([0.5, 0.2, 1.3], [0.25, 0.15, 0.9], [1.0, 0.45, 1.3], [1.2, 0.55, 1.0], 0.5, 0.45)],
    ...ROLL,
  ] },
  back: { top: 1.13, shapes: [
    [0, shape([0.1, 0.1, 0.3], [0, 0.1, 0.3], [0.4, 0.4, 0.5], [0.4, 0.4, 0.5], 0.3, 0.2)],
    [0.14, shape([0.9, 0.15, 0.9], [0.6, 0.2, 0.6], [1.2, 0.9, 0.6], [1.0, 1.0, 0.8], 0.5, 0.35)],
    [0.36, shape([1.15, 0.2, 1.2], [0.75, 0.25, 0.8], [0.9, 1.1, 0.7], [1.3, 0.8, 1.0], 0.5, 0.45)],
    [0.6, shape([1.0, 0.2, 1.15], [0.9, 0.2, 1.3], [0.8, 0.7, 1.2], [1.0, 0.5, 1.3], 0.55, 0.5)],
    ...swap(ROLL),
  ] },
  left: { top: 1.13, shapes: swap(SIDE) },
  right: { top: 1.13, shapes: SIDE },
};

const IDEAL = 7.2, OVER = 0.12, DRAG = 1.35;
const rolled = (u: number) => 1 - (1 - clamp(u)) ** DRAG;
const LAGS = [[0, 0.03], [3, 0.08], [6, 0.05], [9, 0.1]];

const ACROSS: Record<TumbleWay, TumbleWay> = { forward: 'left', back: 'right', left: 'back', right: 'forward' };
export const restAfter = (way: TumbleWay) => ACROSS[way];

export function hardTumble(r0: Rig, way: TumbleWay, fall: Pose): Pose {
  const S = STYLE[way], [dx, dz] = WAYS[way], start = sample(spare(r0), fall, 0), rest = sample(spare(r0), fall, 1), r = spare(r0), own = spare(r0);
  const Q0 = start.world[HIPS], QE = rest.world[HIPS], spine = UP.clone().applyQuaternion(QE), flat = new Vector3(spine.x, 0, spine.z);
  if (flat.length() < 0.2) flat.set(dz, 0, -dx);
  flat.normalize();
  const over = new Vector3().crossVectors(UP, flat).normalize();
  const rem = new Quaternion().setFromAxisAngle(over, -Math.PI / 2).multiply(new Quaternion().setFromUnitVectors(spine, flat)).multiply(QE);
  const sense = Math.sign(flat.x * dz - flat.z * dx) || 1;
  const gap = (2 * Math.atan2(rem.y, rem.w) * sense - IDEAL) / TAU, total = IDEAL + (gap - Math.round(gap)) * TAU;
  const toRest = 0.6 * Math.atan2(flat.z * dx - flat.x * dz, flat.x * dx + flat.z * dz);
  const air0 = clamp(total - 5.2, 0.5, 3.2), ground0 = total - air0;
  const span = HARD_STOPS - HARD_LANDS, m1 = Math.min(2.5 * air0, ((DRAG * (ground0 + OVER)) / span) * HARD_LANDS), m0 = air0 * 0.6;
  const form = curve(S.shapes.map((s) => s[0]), S.shapes.map((s) => s[1]));
  const src = new Frames(6);
  for (let f = 0; f <= 6; f++) src.set(f, sample(own, fall, f / 6));
  const N = HARD_FRAMES, out = new Frames(N), ground: number[] = [];
  const now: Shape = new Array(14), hip0 = start.at[HIPS].clone(), hip1 = rest.at[HIPS].clone();

  for (let f = 0; f <= N; f++) {
    const t = (f / N) * HARD;
    r.reset();
    for (const [o, lag] of LAGS) { const s = form(t - lag); for (let k = o; k < o + 3; k++) now[k] = s[k]; }
    now[12] = form(t)[12]; now[13] = form(t - 0.06)[13];
    const loose = ease(0.05, 0.2, t) * (1 - ease(1.2, 1.5, t));
    now[0] += 0.18 * Math.sin(t * 11) * loose; now[5] += 0.22 * Math.sin(t * 9 + 1) * loose;
    now[7] += 0.2 * Math.sin(t * 13 + 2) * loose; now[9] += 0.25 * Math.sin(t * 10 + 4) * loose;
    limbs(r, now);
    src.get(own, clamp(0.15 + t * 0.6));
    const settle = ease(1.25, 1.62, t), enter = ease(0, 0.1, t);
    for (let i = 1; i < r.local.length; i++) {
      r.local[i].slerp(own.local[i], 0.2);
      if (settle > 0) r.local[i].slerp(rest.local[i], settle);
      if (enter < 1) r.local[i].slerp(start.local[i], 1 - enter);
    }

    const a = clamp(t / HARD_LANDS), a2 = a * a, a3 = a2 * a;
    const rho = t < HARD_LANDS
      ? (3 * a2 - 2 * a3) * air0 + (a3 - 2 * a2 + a) * m0 + (a3 - a2) * m1
      : air0 + (ground0 + OVER) * rolled((t - HARD_LANDS) / span) - OVER * ease(HARD_STOPS - 0.12, HARD - 0.03, t);
    const lay = clamp(t / (HARD_LANDS + 0.03)), down = (Math.PI / 2) * (1 - (1 - lay) ** 1.4);
    const swing = toRest * (1 - ease(0.1, 1.0, t)), hip = r.local[HIPS];
    hip.setFromAxisAngle(UP, swing).multiply(q.setFromAxisAngle(over, down)).multiply(q2.setFromAxisAngle(UP, sense * rho - swing));
    const from = ease(0, 0.15, t);
    if (from < 1) { q.copy(hip); hip.copy(Q0).slerp(q, from); }
    if (t > 1.35) hip.slerp(QE, ease(1.35, 1.64, t));
    r.fk();
    w.copy(r.at[HIPS]).lerp(r.at[CHEST], 0.7).lerp(r.at[shin(0)], 0.12).lerp(r.at[shin(1)], 0.12).sub(r.at[HIPS]);
    const k = ease(0, 0.35, t) * (1 - ease(1.05, 1.6, t));
    v.lerpVectors(hip0, hip1, ease(0, 1.2, t));
    v.x = mix(v.x, -w.x + dx * 0.08, k); v.z = mix(v.z, -w.z + dz * 0.08, k);
    r.root.copy(v).sub(r.rest[HIPS]);
    r.fk();
    ground.push(r.at[HIPS].y - clearance(r, true));
    out.set(f, r);
  }

  const fl = Math.round((HARD_LANDS / HARD) * N), smooth = ground.map((g, f) => {
    let sum = 0;
    for (let j = -2; j <= 2; j++) sum += ground[clamp(f + j, 0, N)];
    return Math.max(g - 0.03, sum / 5);
  });
  const y0 = hip0.y, y1 = smooth[fl] + 0.04, up = Math.max(0.02, S.top - y0);
  const g = ((Math.sqrt(2 * up) + Math.sqrt(2 * Math.max(0.05, y0 + up - y1))) / HARD_LANDS) ** 2, v0 = (y1 - y0 + 0.5 * g * HARD_LANDS ** 2) / HARD_LANDS;
  for (let f = 0; f <= N; f++) {
    const t = (f / N) * HARD;
    if (f === 0) { out.set(f, start); continue; }
    if (f === N) { out.set(f, rest); continue; }
    out.get(r, f / N);
    let y: number;
    if (t < HARD_LANDS) y = Math.max(ground[f], y0 + v0 * t - 0.5 * g * t * t);
    else { const B = 0.24, b = clamp((t - HARD_LANDS) / B); y = smooth[f] + 0.04 * (1 - b) ** 2 + 5.5 * B * B * b * (1 - b); }
    r.root.y = mix(y, hip1.y, ease(1.35, 1.65, t)) - r.rest[HIPS].y;
    r.fk();
    own.copy(r);
    for (let i = 0; i < 2; i++) { unfold(r, thigh(i), -1); unfold(r, upper(i), 1); }
    const lo = clearance(r);
    if (lo < 0) r.root.y -= lo * 0.7;
    out.set(f, own.blend(r, 1 - ease(1.5, 1.68, t)));
  }
  out.soften(1, N - 2); out.soften(1, N - 2);
  const lowest = (o: Rig) => { let lo = 0; for (let i = 0; i < o.at.length; i++) lo = Math.min(lo, o.at[i].y - 0.015); return lo; };
  const floorAt = lowest(rest);
  for (let f = 1; f < N; f++) { out.get(r, f / N); const lo = lowest(r.fk()); if (lo < floorAt) out.lift(f, floorAt - lo); }
  return out.pose;
}
