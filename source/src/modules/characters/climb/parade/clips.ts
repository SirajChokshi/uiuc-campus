import { Quaternion, Vector3 } from 'three/webgpu';
import { SEATS, type Clip } from '../../anims.ts';
import { SIDES, TAU, V, arm, body, bump, chestPt, clamp, ease, feet, hang, inChest, look, loop, mix, once, plant, sin, track } from '../../motionfx/pose.ts';
import { CHEST, HEAD, JAW, Rig, SPINE, clav, hand, shin, sx, thigh, upper } from '../../rig.ts';
import { FITS, LIPS, SNARE, aim, gripFor, holdAt, onHead, wornFrame } from './grip.ts';
import { THROW, type ParadeAnim } from './names.ts';

const q = new Quaternion(), q2 = new Quaternion(), at = new Vector3(), to = new Vector3(), ax = new Vector3(), tw = new Vector3(), el = new Vector3();
const Z = new Vector3(0, 0, 1);
const dir = (out: Vector3, x: number, y: number, z: number) => out.set(x, y, z).normalize();
const sdir = (out: Vector3, s: number, x: number, y: number, z: number) => out.set(sx(s) * x, y, z);
const inBody = (r: Rig, b: number, v: Vector3) => v.applyQuaternion(r.world[b]);
const hop = (u: number) => Math.sin(Math.PI * (u - Math.floor(u)));


const KAZOO = { dur: 4, beats: 8 };
const breath = (t: number) => bump(0.8, 0.86, 0.92, 0.99, t);

function kazooHand(r: Rig, t: number, k = 1) {
  const f = FITS.kazoo, off = breath(t), beat = hop(t * KAZOO.beats);
  const yaw = 0.12 * sin(t, 2), pitch = -0.12 - 0.1 * beat;
  inBody(r, HEAD, dir(ax, -Math.sin(yaw), pitch, -Math.cos(yaw)));
  inBody(r, HEAD, dir(tw, 0, 1, 0));
  aim(f, 1, ax, tw, 'face', q);
  onHead(r, LIPS, to).addScaledVector(ax, -0.008 + 0.07 * off);
  to.add(inBody(r, HEAD, el.set(0.03 * off, -0.09 * off, 0)));
  holdAt(r, 1, gripFor(f, 1, to, q, at), q, inBody(r, CHEST, el.set(0.7, -1, 0.1)), 0.7, k);
}

function kazoo(r: Rig, t: number) {
  const u = t * KAZOO.beats, dip = 1 - hop(u), sway = sin(t, 2), off = breath(t);
  const flourish = bump(0.45, 0.55, 0.7, 0.8, t);
  body(r, 0.035 * sway, 0.005 + 0.02 * dip * (1 - off), 0, 0.04 - 0.14 * flourish, 0.25 * sin(t, 1), 0.07 * sway, 0.05 * dip - 0.12 * flourish - 0.08 * off, 0.2 * sin(t, 1, 0.1), 0.08 * sway);
  feet(r, 0.13, 0.03);
  r.shrug(0, 0.06 * dip); r.shrug(1, 0.04);
  r.fk();
  kazooHand(r, t);
  const swing = sin(t, 4, -0.1);
  hang(r, 0, 0.25 + 0.15 * swing, 0.2 + 0.05 * sway, 0.9 + 0.25 * sin(t, 4, -0.2), 0.3, 0.3);
  r.fk(clav(0));
  arm(r, 0, flourish, chestPt(r, -0.5, 1.42 + 0.04 * dip, -0.2), inChest(r, -0.7, -1, 0.3), inChest(r, 0.3, 0.5, -0.8), inChest(r, -0.7, 0.7, -0.3), -0.2);
  r.fk();
}


export const DRUM = { dur: 2, steps: 8 };
const SCORE: [number, number, boolean?][] = [[1, 1], [0, 0.6], [1, 0.9], [1, 0.5], [0, 1], [1, 0.6], [0, 1, true], [0, 0.5]];
const HITS = SIDES.map((s) => SCORE.flatMap(([h, loud, rim], i) => (h === s ? [{ i, loud, rim: !!rim }] : [])));

export function stroke(s: number, u: number) {
  const H = HITS[s], n = DRUM.steps;
  u = ((u % n) + n) % n;
  let j = H.length - 1;
  while (j >= 0 && H[j].i > u) j--;
  if (j < 0) j = H.length - 1;
  const A = H[j], B = H[(j + 1) % H.length], gap = ((B.i - A.i + n) % n) || n, x = (((u - A.i) % n) + n) % n / gap;
  const top = (0.3 + 0.7 * B.loud) * (gap < 2 ? 0.6 : 1), peak = gap < 2 ? 0.5 : 0.6;
  const up = x < peak ? 1 - (1 - x / peak) ** 2 : 1 - ((x - peak) / (1 - peak)) ** 2;
  return { lift: top * up, rim: mix(+A.rim, +B.rim, ease(0.1, 0.8, x)) };
}

const wq = new Quaternion(), wo = new Vector3(), Y_UP = new Vector3(0, 1, 0), side = new Vector3(), hit = new Vector3();

function drumHands(r: Rig, t: number, k = 1, size = 1) {
  wornFrame(r, wo, wq);
  const f = FITS.stick;
  for (const s of SIDES) {
    const { lift, rim } = stroke(s, t * DRUM.steps);
    sdir(to, s, mix(0.045, 0.07, rim), 0.01, mix(-0.1, -0.05, rim)).add(SNARE.head).divideScalar(size).applyQuaternion(wq).add(wo);
    sdir(ax, s, -0.55, -0.3 - 0.08 * rim, -0.85).normalize();
    aim(f, s, hit.copy(ax).applyQuaternion(wq), sdir(tw, s, -0.25, -1, 0.1).applyQuaternion(wq), 'palm', q);
    gripFor(f, s, to, q, at);
    ax.x *= 1 - 0.5 * lift; ax.normalize();
    side.crossVectors(ax, Y_UP).normalize();
    ax.applyAxisAngle(side, lift * 1.15).applyQuaternion(wq);
    aim(f, s, ax, sdir(tw, s, -0.25 - 0.6 * lift, -1 + 0.4 * lift, 0.1).applyQuaternion(wq), 'palm', q);
    at.add(sdir(to, s, 0.02 * lift, 0.07 * lift, 0.03 * lift).applyQuaternion(wq));
    holdAt(r, s, at, q, sdir(el, s, 0.45 + 0.3 * lift, -0.9, 0.7).applyQuaternion(wq), 0.9, k);
  }
}

function drum(r: Rig, t: number) {
  const u = t * DRUM.steps, beat = t * 4;
  const dip = 0.5 + 0.5 * Math.cos(TAU * beat), nod = 0.5 + 0.5 * Math.cos(TAU * (beat - 0.12));
  const L = stroke(0, u).lift, R = stroke(1, u).lift, lead = R - L;
  body(r, 0.022 * sin(t, 1), 0.016 * dip - 0.004, 0, -0.02 + 0.07 * dip, 0.1 * lead + 0.08 * sin(t, 1), -0.05 * lead + 0.04 * sin(t, 1), 0.02 + 0.2 * nod, 0.2 * sin(t, 1, 0.2), 0.06 * sin(t, 2));
  for (const s of SIDES) r.shrug(s, 0.03 * dip + 0.1 * (s ? R : L), 0.04 * dip);
  feet(r, 0.13, 0.02);
  r.fk();
  drumHands(r, t);
  r.fk();
}


const REL = THROW.release / THROW.dur;
function path(out: Vector3, t: number, K: readonly (readonly number[])[]) {
  let i = 0;
  while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const k0 = K[Math.max(0, i - 1)], k1 = K[i], k2 = K[i + 1], k3 = K[Math.min(K.length - 1, i + 2)];
  const h = k2[0] - k1[0], x = clamp((t - k1[0]) / h), x2 = x * x, x3 = x2 * x;
  const f = (c: number) => {
    const m1 = i ? ((k2[c] - k0[c]) / (k2[0] - k0[0])) * h : 0, m2 = i + 2 < K.length - 1 ? ((k3[c] - k1[c]) / (k3[0] - k1[0])) * h : 0;
    return (2 * x3 - 3 * x2 + 1) * k1[c] + (x3 - 2 * x2 + x) * m1 + (3 * x2 - 2 * x3) * k2[c] + (x3 - x2) * m2;
  };
  return out.set(f(1), f(2), f(3));
}
const ARM = [[0, 0.2, 1.0, -0.2], [0.14, 0.3, 1.02, 0.08], [0.28, 0.42, 1.32, 0.3], [0.38, 0.38, 1.58, 0.24], [0.45, 0.3, 1.74, -0.08], [REL, 0.22, 1.66, -0.42], [0.58, 0.08, 1.36, -0.58], [0.7, -0.08, 1.06, -0.4], [1, 0.22, 0.9, -0.08]];
const POLE = [[0, 0.6, -1, 0.4], [0.28, 0.8, -0.8, 0.5], [0.4, 1, -0.3, 0.1], [0.5, 0.8, -0.4, -0.6], [0.7, 0.6, -0.8, -0.3], [1, 0.4, -1, 0.6]];

function toss(r: Rig, t: number) {
  const k = bump(0, 0.15, 0.75, 1, t);
  const twist = track(t, 0, 0, 0.36, -0.9, 0.52, 0.4, 0.66, 0.6, 1, 0);
  const lean = track(t, 0, 0.02, 0.34, -0.12, 0.5, 0.18, 0.66, 0.38, 1, 0.02);
  const z = track(t, 0, 0, 0.32, 0.08, 0.56, -0.14, 0.7, -0.15, 1, 0);
  const drop = track(t, 0, 0, 0.3, 0.05, 0.45, 0.03, 0.64, 0.08, 1, 0);
  body(r, 0, drop, z, lean, twist, track(t, 0, 0, 0.36, 0.12, 0.55, -0.14, 1, 0), -lean * 0.8, -twist * 0.85);
  const step = ease(0.12, 0.4, t) * (1 - ease(0.78, 0.98, t)), fling = bump(0.46, 0.6, 0.72, 0.92, t);
  plant(r, 0, -0.12, mix(-0.02, -0.32, step), 0, 0.1 * bump(0.12, 0.24, 0.28, 0.4, t) + 0.05 * bump(0.78, 0.86, 0.9, 0.98, t));
  plant(r, 1, 0.13, mix(0.02, 0.14, k), -0.7 * fling, 0, -0.1 - 0.5 * k * (1 - fling));
  r.shrug(1, 0.18 * bump(0.25, 0.4, 0.5, 0.62, t), 0.2 * fling);
  r.fk();
  path(at, t, ARM); path(el, t, POLE);
  const drive = ease(0.25, 0.45, t), cock = bump(0.2, 0.36, 0.44, 0.56, t);
  tw.set(mix(-1, -0.2, drive), mix(0, -0.4, drive), mix(-0.3, -1, drive));
  arm(r, 1, bump(0, 0.08, 0.78, 1, t), at, el, tw, undefined, t < REL ? 0.5 : mix(-0.3, 0.15, ease(0.7, 1, t)));
  r.local[hand(1)].multiply(q.setFromAxisAngle(Z, 0.5 * cock - 0.4 * bump(0.5, 0.56, 0.62, 0.8, t)));
  const sight = bump(0.05, 0.3, 0.42, 0.6, t), tuck = bump(0.42, 0.56, 0.72, 0.95, t);
  arm(r, 0, Math.max(sight, tuck), V(mix(-0.26, -0.12, sight), mix(1.08, 1.4, sight), mix(-0.12, -0.5, sight) + z), V(-0.8, -0.7, 0.4), V(0.7, -0.5, -0.4), V(mix(0.6, 0.1, sight), 0.1, -1), 0.1 + 0.4 * tuck);
  r.fk();
}


function wave(r: Rig, t: number) {
  const both = 1 - bump(0.3, 0.4, 0.9, 1, t), right = bump(0.3, 0.4, 0.58, 0.68, t), left = bump(0.58, 0.68, 0.9, 1, t);
  const turn = 0.55 * (left - right), swing = sin(t, 6), dip = 1 - hop(t * 6);
  body(r, 0.03 * sin(t, 3) * both, 0.012 * dip, 0, 0.0, turn, 0.08 * swing * both, -0.02, turn * 0.5, 0.06 * swing);
  feet(r, 0.13, 0.03);
  for (const s of SIDES) r.shrug(s, 0.14 * Math.max(both, s ? right : left));
  r.rot(JAW, -0.12 * both);
  r.fk();
  for (const s of SIDES) {
    const g = sx(s), up = Math.max(both, s ? right : left), w = sin(t, 12, s * 0.1 * (1 - both));
    const x = mix(0.46 + 0.1 * w, 0.36 + 0.16 * swing * g, both), y = mix(1.66, 1.8 - 0.04 * Math.abs(swing), both);
    const p = chestPt(r, g * x, y, -0.1);
    const rest = chestPt(r, g * 0.25, 0.93, -0.04).lerp(p, up);
    rest.add(inChest(r, g * 0.14 * Math.sin(Math.PI * up), 0, 0));
    arm(r, s, 1, rest, inChest(r, g * mix(0.4, 1, up), -0.8, mix(0.8, 0.1, up)), inChest(r, mix(-g, 0, up), 0, -up - 0.05),
      inChest(r, mix(g * 0.1, g * 0.25 + 0.5 * mix(w * g, swing, both), up) + g * 0.6 * Math.sin(Math.PI * up), mix(-1, 1, up), mix(-0.2, 0, up)), mix(0.15, -0.35, up));
  }
  r.fk();
}


type Motion = { at: [number, number, number]; to: [number, number, number]; el: [number, number, number] };
const M: Record<string, Motion> = {
  high: { at: [0.5, 1.78, -0.08], to: [0.6, 1, -0.1], el: [1, -0.5, 0.2] },
  low: { at: [0.5, 1.02, -0.14], to: [0.7, -0.7, -0.3], el: [0.6, 0.3, 1] },
  tee: { at: [0.66, 1.4, -0.06], to: [1, 0.15, -0.1], el: [0, -1, 0.4] },
  clasp: { at: [0.13, 1.24, -0.3], to: [0.6, 0.8, -0.5], el: [1, -0.6, 0.2] },
  punch: { at: [0.24, 1.86, -0.1], to: [0.15, 1, -0.15], el: [1, -0.3, -0.3] },
  hip: { at: [0.3, 1.06, -0.14], to: [0.5, -0.5, -0.8], el: [1, 0.2, 0.6] },
  front: { at: [0.2, 1.42, -0.5], to: [0.2, 0.6, -1], el: [0.6, -1, 0.2] },
};
const ROUTINE: [string, string][] = [['clasp', 'clasp'], ['high', 'high'], ['clasp', 'clasp'], ['low', 'low'], ['punch', 'hip'], ['hip', 'punch'], ['tee', 'tee'], ['front', 'front']];
const POM = { dur: 4 };

const lerp3 = (out: Vector3, s: number, A: number[], B: number[], k: number) => out.set(sx(s) * mix(A[0], B[0], k), mix(A[1], B[1], k), mix(A[2], B[2], k));

function pompom(r: Rig, t: number) {
  const n = ROUTINE.length, u = t * n, i = Math.floor(u) % n, x = u - Math.floor(u);
  const k = ease(0, 0.45, x), over = 0.06 * Math.sin(Math.PI * clamp((x - 0.2) / 0.4));
  const A = ROUTINE[(i + n - 1) % n], B = ROUTINE[i];
  const high = (m: [string, string]) => (M[m[0]].at[1] + M[m[1]].at[1]) / 2 - 1.4;
  const side = (m: [string, string]) => M[m[0]].at[1] - M[m[1]].at[1];
  const lift = mix(high(A), high(B), k), lean = mix(side(A), side(B), k);
  body(r, 0, 0.005 + 0.04 * (1 - hop(u)), 0, 0.06 - 0.2 * lift, 0.25 * lean, -0.08 * lean, -0.15 * lift - 0.03, 0.2 * lean);
  r.rot(JAW, -0.2 - 0.1 * hop(u));
  for (const s of SIDES) r.shrug(s, 0.2 * clamp(lift * 3 + (s ? lean : -lean)));
  feet(r, 0.16, 0.02);
  r.fk();
  for (const s of SIDES) {
    const a = M[A[s ? 0 : 1]], b = M[B[s ? 0 : 1]], shake = 0.012 * Math.sin(u * TAU * 4 + s);
    lerp3(at, s, a.at, b.at, k);
    lerp3(ax, s, a.to, b.to, k + over).normalize();
    at.addScaledVector(ax, over * 0.5); at.x += shake; at.y += shake * 0.7;
    r.carry(CHEST, at.x, at.y, at.z, at);
    inBody(r, CHEST, ax);
    tw.subVectors(at, r.at[upper(s)]).normalize();
    tw.y += 0.5; tw.z -= 0.5;
    aim(FITS.pompom, s, ax, tw, 'fingers', q);
    holdAt(r, s, at, q, inBody(r, CHEST, lerp3(el, s, a.el, b.el, k)), 0.95);
  }
  r.fk();
}


const lowered = (t: number) => bump(0.62, 0.72, 0.86, 0.97, t);

function megaphoneHand(r: Rig, t: number, k = 1) {
  const f = FITS.megaphone, low = lowered(t), call = Math.max(0, sin(t, 6)) * (1 - low);
  inBody(r, HEAD, dir(ax, 0, 0.1 + 0.08 * call, -1));
  aim(f, 1, ax, inBody(r, HEAD, dir(tw, 0, 1, 0)), 'face', q);
  onHead(r, LIPS, to).addScaledVector(ax, 0.004);
  to.add(inBody(r, HEAD, el.set(0, -0.005, 0)));
  gripFor(f, 1, to, q, at);
  if (low > 0) {
    aim(f, 1, inBody(r, CHEST, dir(ax, -0.15, -0.35, -1)), inBody(r, CHEST, dir(tw, 0, 1, 0)), 'face', q2);
    q.slerp(q2, low);
    at.lerp(r.carry(CHEST, 0.24, 1.08, -0.26, to), low);
  }
  holdAt(r, 1, at, q, inBody(r, CHEST, el.set(0.5, -1, mix(0.1, 0.5, low))), 0.85, k);
}

function megaphone(r: Rig, t: number) {
  const low = lowered(t), call = Math.max(0, sin(t, 6)) * (1 - low), sweep = 0.4 * sin(t, 1) * (1 - low);
  body(r, 0.015 * sin(t, 1), 0.008 * call, 0, 0.05 + 0.05 * call - 0.06 * low, sweep, 0, -0.08 * (1 - low) + 0.04 * call, sweep * 0.4);
  feet(r, 0.14, 0.04);
  r.shrug(1, 0.06 * (1 - low));
  r.fk();
  megaphoneHand(r, t);
  const beck = sin(t, 6, 0.2), on = 1 - low;
  arm(r, 0, 1, chestPt(r, mix(-0.21, -0.4, on), mix(1.04, 1.42 + 0.08 * beck, on), mix(0, -0.32 - 0.08 * beck, on)), inChest(r, -1, mix(0, -0.8, on), mix(0.45, 0.2, on)),
    inChest(r, mix(1, 0.3, on), mix(-0.3, 0.6, on), mix(0, -0.6, on)), inChest(r, mix(0.2, -0.4, on), mix(-1, 0.6, on), mix(-0.5, -0.8, on)), mix(0.1, -0.25, on));
  r.fk();
}


function flag(r: Rig, t: number) {
  const w = sin(t, 4), lag = sin(t, 4, -0.12), high = 0.5 - 0.5 * Math.cos(TAU * t), dip = 1 - hop(t * 4);
  body(r, 0.02 * w, 0.012 * dip, 0, 0.02, 0.12 * w + 0.15 * sin(t, 1), 0.05 * w, -0.06, 0.25 * sin(t, 1, 0.1), 0.04 * w);
  feet(r, 0.13, 0.03);
  r.shrug(1, 0.08 + 0.1 * high);
  r.fk();
  r.carry(CHEST, 0.36 + 0.13 * w, 1.56 + 0.12 * high - 0.04 * w * w, -0.2, at);
  inBody(r, CHEST, dir(ax, 0.25 + 0.6 * lag, 1, -0.15));
  aim(FITS.flag, 1, ax, inBody(r, CHEST, dir(tw, 1, 0, -0.35)), 'face', q);
  holdAt(r, 1, at, q, inBody(r, CHEST, el.set(1, -0.8, 0.2)), 0.95);
  const pump = bump(0.3, 0.45, 0.8, 0.97, t);
  arm(r, 0, pump, chestPt(r, -0.3, 1.38 + 0.1 * hop(t * 8), -0.22), inChest(r, -0.6, -1, 0.2), inChest(r, 0.6, 0, -0.6), inChest(r, 0.1, 1, -0.2), 0.9);
  r.fk();
}


const SEAT = 0.45;

function score(sit: Clip, rig: Rig): Clip['pose'] {
  const o = new Rig(rig.rest.flatMap((p) => p.toArray()));
  sit.pose(o, 0); o.fk();
  const h = o.at[thigh(0)], [y, z] = sit.seat ?? [h.y - 0.09, h.z];
  return (r, t) => {
    sit.pose(r, t);
    r.root.y += SEAT - y; r.root.z -= z;
    const up = bump(0.08, 0.22, 0.78, 0.94, t), pump = bump(0.2, 0.24, 0.36, 0.42, t) * Math.abs(sin(t, 6));
    r.bend(SPINE, mix(0.1, 0.0, up), 0.06 * up); r.bend(CHEST, mix(0.08, -0.02, up), 0.08 * up, -0.05 * up);
    look(r, mix(0.12, -0.02, up) + 0.06 * pump, 0.25 * sin(t, 1) * up - 0.2 * (1 - up));
    r.shrug(1, 0.18 * up, 0);
    r.fk();
    const sh = r.at[upper(1)];
    const lap = to.copy(r.at[thigh(1)]).lerp(r.at[shin(1)], 0.6); lap.x += 0.12; lap.y += 0.18;
    at.set(sh.x + 0.13, sh.y + 0.38 + 0.03 * pump, sh.z - 0.14);
    at.lerpVectors(lap, at, up);
    at.z -= 0.06 * Math.sin(Math.PI * up); at.x += 0.12 * Math.sin(Math.PI * up);
    const f = FITS.paddle;
    dir(ax, mix(-0.1, 0.1, up) + 0.3 * Math.sin(Math.PI * up), 1, mix(-0.9, -0.05, up));
    dir(tw, mix(0, 0.1, up), mix(0.3, 0.05, up), -1);
    aim(f, 1, ax, tw, 'face', q);
    holdAt(r, 1, at, q, el.set(0.7, mix(-0.4, -1, up), mix(0.6, 0.1, up)), 0.9);
    const p = r.at[thigh(0)].clone().lerp(r.at[shin(0)], 0.6); p.y += 0.1 + 0.04 * pump;
    arm(r, 0, 1, p, V(-0.6, -0.3, 1), V(0, -1, 0), V(0.2, -0.2, -1), 0.2);
    r.fk();
  };
}

export const PINNED: Partial<Record<ParadeAnim, (r: Rig, t: number, k: number, size?: number) => void>> = {
  parade_kazoo: kazooHand, parade_megaphone: megaphoneHand, parade_drum: drumHands,
};
export const AT_MOUTH: Partial<Record<ParadeAnim, (t: number) => number>> = {
  parade_kazoo: (t) => 1 - breath(t), parade_megaphone: (t) => 1 - lowered(t),
};

export function paradeClips(list: readonly Clip[], rig: Rig): Clip[] {
  const sit = list.find((c) => c.name === 'sit');
  const out: Clip[] = [
    loop('parade_kazoo', KAZOO.dur, kazoo, { frames: 48, upper: true }),
    loop('parade_drum', DRUM.dur, drum, { frames: 48 }),
    once('parade_throw', THROW.dur, toss, { frames: 36, upper: true, impact: THROW.release, fade: 0.12 }),
    loop('parade_wave', 6, wave, { frames: 60, upper: true, fade: 0.3 }),
    loop('parade_pompom', POM.dur, pompom, { frames: 64, upper: true, fade: 0.2 }),
    loop('parade_megaphone', 6, megaphone, { frames: 40, upper: true, fade: 0.3 }),
    loop('parade_flag', 4, flag, { frames: 48, upper: true, fade: 0.3 }),
  ];
  if (sit) {
    SEATS.parade_score = SEAT;
    out.push({ ...loop('parade_score', 6, score(sit, rig), { frames: 40, planted: false, fade: 0.4 }), seat: [SEAT, 0] });
  }
  return out;
}
