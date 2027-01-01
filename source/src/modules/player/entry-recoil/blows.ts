import { Vector3 } from 'three/webgpu';
import type { Take } from '../../characters/melee/clips.ts';
import { HEAD, HIPS, type Rig, fing, hand, sx, upper } from '../../characters/rig.ts';
import { carry, clamp, ease, hold, in2, mix, nudge, out2, out3, plant, reachArm, shrug, steady, torso, yawOf } from './body.ts';

type V = readonly [number, number, number];
interface Key {
  at: V;
  turn: number;
  lean: number;
  tilt: number;
  fist: V;
  elbow: V;
  palm: V;
}
interface Shape {
  load: Key; land: Key;
  via?: V;
  after: { turn: number; lean?: number; rise?: number; fist: V };
  hips?: number;
  both?: boolean;
}

const IN: V = [-1, 0, 0.2], DOWN: V = [-0.2, -1, 0];

const SHAPES: Record<string, Shape> = {
  straight: {
    load: { at: [0.02, -0.02, 0.03], turn: -0.18, lean: -0.02, tilt: 0.03, fist: [0.16, 1.46, -0.2], elbow: [0.4, -1, 0.5], palm: IN },
    land: { at: [-0.03, -0.04, -0.06], turn: 1.05, lean: 0.14, tilt: -0.1, fist: [0, 1.49, -0.72], elbow: [0.7, -0.8, 0], palm: DOWN },
    after: { turn: 0.12, fist: [0, 0, -0.02] },
  },
  jab: {
    load: { at: [0, -0.01, 0.01], turn: 0.08, lean: 0, tilt: 0, fist: [0.05, 1.47, -0.36], elbow: [0.4, -1, 0.2], palm: IN },
    land: { at: [0, -0.02, -0.06], turn: 0.5, lean: 0.1, tilt: -0.04, fist: [0, 1.49, -0.72], elbow: [0.7, -0.8, 0], palm: DOWN },
    after: { turn: 0.05, fist: [0, 0, -0.01] },
  },
  hook: {
    load: { at: [0.05, -0.05, 0.02], turn: -0.35, lean: 0.04, tilt: 0.1, fist: [0.36, 1.42, -0.2], elbow: [1, 0.1, 0.5], palm: [-0.6, -0.8, 0] },
    via: [0.36, 1.47, -0.5],
    land: { at: [-0.06, -0.03, -0.05], turn: 1.15, lean: 0.12, tilt: -0.14, fist: [0.04, 1.48, -0.66], elbow: [1, 0.35, 0.2], palm: [-0.2, -1, 0] },
    after: { turn: 0.28, fist: [-0.16, -0.03, 0.06] }, hips: 0.7,
  },
  body: {
    load: { at: [0.06, -0.13, 0.0], turn: -0.35, lean: 0.14, tilt: 0.16, fist: [0.3, 1.1, -0.14], elbow: [0.8, -0.5, 0.6], palm: IN },
    via: [0.3, 1.1, -0.42],
    land: { at: [-0.04, -0.18, -0.08], turn: 1.05, lean: 0.24, tilt: -0.02, fist: [0.04, 1.14, -0.64], elbow: [1, -0.1, 0.2], palm: [-0.7, -0.7, 0] },
    after: { turn: 0.2, fist: [-0.1, 0.02, 0.05] }, hips: 0.7,
  },
  uppercut: {
    load: { at: [0.06, -0.14, 0.0], turn: -0.3, lean: 0.12, tilt: 0.16, fist: [0.3, 1.08, -0.26], elbow: [0.3, -1, 0.4], palm: [-0.3, 0.2, 1] },
    via: [0.12, 1.16, -0.52],
    land: { at: [-0.03, -0.03, -0.1], turn: 1.1, lean: 0.1, tilt: -0.1, fist: [0.02, 1.46, -0.6], elbow: [0.15, -1, -0.3], palm: [0, 0.3, 1] },
    after: { turn: 0.18, lean: -0.1, rise: 0.03, fist: [-0.02, 0.16, 0.04] }, hips: 0.7,
  },
  overhand: {
    load: { at: [0.06, -0.04, 0.06], turn: -0.32, lean: -0.06, tilt: 0.12, fist: [0.4, 1.64, 0.0], elbow: [1, 0.1, 0.6], palm: [-0.6, -0.3, -0.7] },
    via: [0.3, 1.74, -0.4],
    land: { at: [-0.05, -0.07, -0.08], turn: 1.2, lean: 0.2, tilt: -0.14, fist: [0, 1.5, -0.74], elbow: [1, 0.6, 0], palm: DOWN },
    after: { turn: 0.3, lean: 0.08, rise: -0.02, fist: [-0.18, -0.24, 0.1] }, hips: 0.7,
  },
  shove: {
    load: { at: [0, -0.1, 0.06], turn: 0, lean: 0.06, tilt: 0, fist: [0.16, 1.2, -0.2], elbow: [0.6, -0.8, 0.8], palm: [0, 0.2, -1] },
    land: { at: [0, -0.1, -0.1], turn: 0, lean: 0.26, tilt: 0, fist: [0.12, 1.2, -0.66], elbow: [0.6, -0.8, 0], palm: [0, 0.2, -1] },
    after: { turn: 0, lean: 0.04, fist: [0, 0.02, -0.03] }, both: true,
  },
};

export interface BlowSpec {
  shape: keyof typeof SHAPES | string;
  hand: 0 | 1;
  big: number;
  donor?: string;
  over?: number;
  ownArm?: boolean;
}

export const BLOWS: Record<string, BlowSpec> = {
  jab: { shape: 'jab', hand: 0, big: 0 },
  cross: { shape: 'straight', hand: 1, big: 0 },
  jab_right: { shape: 'straight', hand: 1, big: 0 },
  hook_left: { shape: 'hook', hand: 0, big: 0 },
  hook_right: { shape: 'hook', hand: 1, big: 0.1, donor: 'cross', over: 0.6 },
  hook_heavy: { shape: 'hook', hand: 0, big: 0.8, donor: 'hook_left', over: 0.7 },
  body: { shape: 'body', hand: 0, big: 0.1, donor: 'hook_left', over: 0.8 },
  body_right: { shape: 'body', hand: 1, big: 0.1, donor: 'cross', over: 0.9 },
  uppercut: { shape: 'uppercut', hand: 1, big: 0.3, donor: 'cross', over: 0.9 },
  overhand: { shape: 'overhand', hand: 1, big: 0.4, donor: 'cross', over: 0.85 },
  haymaker: { shape: 'overhand', hand: 1, big: 1, donor: 'cross', over: 1 },
  enemy_jab: { shape: 'straight', hand: 1, big: 1 },
  enemy_hook: { shape: 'hook', hand: 1, big: 1 },
  enemy_hook_left: { shape: 'hook', hand: 0, big: 1, donor: 'hook_left', over: 0.8 },
  enemy_body: { shape: 'body', hand: 0, big: 1, donor: 'hook_left', over: 1 },
  enemy_uppercut: { shape: 'uppercut', hand: 1, big: 1, donor: 'enemy_jab', over: 1 },
  enemy_counter: { shape: 'straight', hand: 1, big: 0.45, donor: 'enemy_jab', over: 0.5, ownArm: true },
  counter_cross: { shape: 'straight', hand: 1, big: 0.45, donor: 'enemy_jab', over: 0.5, ownArm: true },
  counter_hook: { shape: 'hook', hand: 0, big: 0.5, donor: 'hook_left', over: 0.6 },
  enemy_haymaker: { shape: 'overhand', hand: 1, big: 1.2, donor: 'enemy_jab', over: 0.9 },
  enemy_shove: { shape: 'shove', hand: 1, big: 1 },
};

export interface Beat { W: number; I: number; D: number; slow: boolean }

export function phases(b: Beat, t: number, lead = 0) {
  const whip = b.I - b.W, tt = t + lead * whip;
  const load = b.slow ? 0.82 * out3(t / Math.min(b.W, Math.max(0.16, b.W * 0.45))) + 0.18 * clamp(t / b.W) : out2(t / b.W);
  const go = clamp((tt - b.W) / whip);
  const tail = b.D - b.I;
  const thru = out2((t - b.I) / Math.min(0.1 + lead * 0.1, tail * 0.3));
  const home = ease(b.I + tail * (0.12 + lead * 0.35), b.D, t);
  return { load, go, thru, home };
}

export function donorTime(k: Take, b: Beat, t: number) {
  const kw = k.windup > 0.005 ? k.windup : k.impact * 0.3;
  if (t >= b.I) return k.impact + clamp((t - b.I) / (b.D - b.I)) * (k.dur - k.impact);
  if (t >= b.W) return kw + ((t - b.W) / (b.I - b.W)) * (k.impact - kw);
  const u = t / b.W;
  return kw * (b.slow ? 0.75 * out2(u / 0.65) + 0.25 * u : u);
}

const T = torso(), A = new Vector3(), B = new Vector3(), C = new Vector3(), F = new Vector3(), E = new Vector3(), P = new Vector3(), G = new Vector3();
const put = (o: Vector3, k: number, p: V) => o.set(k * p[0], p[1], p[2]);

export function drawBlow(r: Rig, spec: BlowSpec, b: Beat, t: number, home: Take, donor: Take | undefined, vary: number) {
  const S = SHAPES[spec.shape], s = spec.hand, k = sx(s), L = S.load, K = S.land;
  const big = spec.big, amp = donor ? spec.over ?? 0.6 : 1;
  if (donor) donor.pose(r, donorTime(donor, b, t) / donor.dur); else home.pose(r, 0);
  hold(r);

  const hp = phases(b, t, 0.3), cp = phases(b, t, 0.15), fp = phases(b, t, 0);
  const coil = 0.6 + 0.7 * big;
  const curve = (p: ReturnType<typeof phases>, l: number, h: number, a = 0) => {
    const from = l * p.load, whip = p.go * p.go * (1.6 - 0.6 * p.go);
    return mix(from, h + a * p.thru, whip) * (1 - p.home);
  };
  const turnAmp = (donor ? amp * 0.3 : 1) * (s ? 1 : spec.shape === 'jab' ? 1 : 0.7);
  const live = (1 - cp.home) * (cp.go > 0 ? 1 : cp.load);
  const wob = (vary - 0.5) * 0.2;
  const tw = (p: ReturnType<typeof phases>) => k * curve(p, L.turn * coil, (K.turn + wob) * turnAmp, S.after.turn) * (donor ? mix(amp, 1, p.go) : 1);
  const share = S.hips ?? 0.62;
  T.hip = tw(hp) * share; T.chest = tw(cp);
  if (S.both) { T.chest = -yawOf(r, 2) * 0.8 * live; T.hip = -yawOf(r, HIPS) * 0.5 * live; }
  const lv = (i: number) => curve(hp, L.at[i] * (i === 1 ? 0.8 + 0.5 * big : coil), K.at[i] * (donor && i !== 1 && spec.shape !== 'uppercut' ? 0.5 : 1), i === 1 ? S.after.rise ?? 0 : 0) * amp;
  T.x = k * lv(0); T.y = lv(1); T.z = clamp(lv(2), -0.09, 0.07);
  T.lean = curve(cp, L.lean * coil, (K.lean + wob * 0.3) * (donor ? 0.6 : 1), S.after.lean ?? 0) * amp;
  T.tilt = k * curve(cp, L.tilt * coil, K.tilt * (donor ? 0.6 : 1)) * amp;
  if (spec === BLOWS.enemy_counter || spec === BLOWS.counter_cross) {
    const slip = ease(0, b.W, t) * (1 - ease(b.I, b.D, t));
    T.x -= 0.05 * slip; T.y -= 0.03 * slip; T.tilt -= 0.12 * slip;
  }
  carry(r, T);
  steady(r, donor ? 0.7 : 0.92, 0.06 * live);

  const drive = curve(hp, 0, 1);
  for (let f = 0; f < 2; f++) {
    const piv = f === s && !S.both ? 1 : 0;
    plant(r, f, 0, 0, 0, piv * clamp(T.hip * (donor ? 0.4 : 0.6), -0.5, 0.5), piv * drive * (donor ? 0.12 : 0.3), T.hip * 0.6);
  }

  for (let a = 0; a < 2; a++) {
    const ka = sx(a);
    if (a !== s && !S.both) {
      const g = live * (donor ? 0.35 : 0.85);
      if (g > 0.01) {
        G.set(r.at[HEAD].x + ka * 0.1, r.at[HEAD].y - 0.17, r.at[HEAD].z - 0.17).sub(r.at[hand(a)]).multiplyScalar(g);
        nudge(r, a, G.x, G.y, G.z);
      }
      continue;
    }
    const ext = curve(fp, 0, 1);
    shrug(r, a, 0.1 * ext + 0.06 * fp.load * (1 - fp.go) * big, (donor ? 0.08 : 0.25) * ext);
    if (donor && spec.ownArm) {
      const c = fp.load * (1 - fp.go) * (0.3 + big);
      nudge(r, a, ka * 0.06 * c, 0.02 * c, 0.06 * c);
      continue;
    }
    put(A, ka, L.fist); A.x += ka * 0.1 * big; A.z += (spec.shape === 'uppercut' ? 0.04 : 0.12) * big; A.y += (spec.shape === 'overhand' ? 0.06 : spec.shape === 'hook' ? 0.04 : spec.shape === 'uppercut' ? 0 : -0.04) * big;
    put(C, ka, K.fist);
    if (S.via) { put(B, ka, S.via); B.x += ka * 0.06 * big; } else B.lerpVectors(A, C, 0.5);
    B.y += wob * 0.2;
    const u = in2(fp.go) * 0.3 + fp.go * 0.7;
    const cx = 2 * B.x - (A.x + C.x) / 2, cy = 2 * B.y - (A.y + C.y) / 2, cz = 2 * B.z - (A.z + C.z) / 2, m = 1 - u;
    F.set(m * m * A.x + 2 * m * u * cx + u * u * C.x, m * m * A.y + 2 * m * u * cy + u * u * C.y, m * m * A.z + 2 * m * u * cz + u * u * C.z);
    F.x += ka * S.after.fist[0] * fp.thru; F.y += S.after.fist[1] * fp.thru; F.z += S.after.fist[2] * fp.thru;
    put(E, ka, L.elbow).lerp(put(G, ka, K.elbow), u);
    put(P, ka, L.palm).lerp(put(G, ka, K.palm), u);
    const len = r.len(hand(a), fing(a));
    G.subVectors(F, r.at[upper(a)]).normalize();
    if (spec.shape === 'uppercut') G.lerp(B.set(0, 1, -0.3), 0.6 * u).normalize();
    else if (S.via && spec.shape !== 'overhand') G.lerp(B.set(-ka, 0, -0.6), 0.45).normalize();
    F.addScaledVector(G, -len);
    F.lerp(r.at[hand(a)], fp.home);
    const wgt = (b.slow ? ease(0, Math.min(0.2, b.W * 0.6), t) : ease(0, b.W + (b.I - b.W) * 0.3, t)) * (1 - ease(0.35, 1, fp.home));
    reachArm(r, a, wgt, F, E, P);
  }
  r.fk();
}

export function driveBlow(r: Rig, k: Take, b: Beat, t: number, vary: number, swing: number, warn = b.slow ? 1 : 0.25) {
  const s = k.hand, side = sx(s);
  k.pose(r, donorTime(k, b, t) / k.dur);
  hold(r);
  const hp = phases(b, t, 0.3), cp = phases(b, t, 0.12);
  const wob = vary - 0.5;
  const c = (p: ReturnType<typeof phases>, l: number, h: number) => mix(l * p.load, h * (1 + 0.4 * p.thru), out2(p.go)) * (1 - p.home);
  T.hip = side * c(hp, -0.14 * warn, 0.08) + side * 0.14 * Math.sin(Math.PI * cp.go);
  T.chest = side * c(cp, -0.18 * warn, 0.03 + 0.06 * wob);
  T.x = side * c(hp, 0.03 * warn, 0);
  T.y = c(hp, -0.035 * warn, -0.01 - 0.012 * vary);
  T.z = c(hp, 0.04 * warn, -0.02);
  T.lean = c(cp, -0.05 * warn, 0.02);
  T.tilt = side * c(cp, 0.07 * warn * (0.5 + swing), -0.04 * wob);
  carry(r, T);
  steady(r, 0.85, 0.04 * cp.load * (1 - cp.home));
  for (let f = 0; f < 2; f++) plant(r, f, 0, 0, 0, 0, 0, T.hip * 0.8);
  const coil = cp.load * (1 - cp.go) * warn;
  shrug(r, s, 0.12 * coil + 0.05 * cp.go * (1 - cp.home), 0.12 * out2(cp.go) * (1 - cp.home));
  nudge(r, s, side * (0.05 + 0.05 * swing) * coil, 0.03 * coil, (0.1 - 0.04 * swing) * coil);
  r.fk();
}
