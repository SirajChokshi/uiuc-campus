import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Library } from '../../characters/melee/library.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, sx } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import type { Move } from '../melee/rules.ts';
import { bend, bump, carry, clamp, ease, flare, hold, jaw, nudge, out3, plant, steady, torso } from './body.ts';
import { jolt, type Hit } from './reactions.ts';

export const heftOf = (m: Pick<Move, 'force' | 'heavy'>) => (m.heavy ? 0.8 + 0.2 * clamp((m.force - 0.8) / 0.2) : clamp((m.force - 0.35) / 0.5) * 0.6);

export interface Taken {
  heft: number; heavy: boolean; counter: boolean;
  dx: number; dz: number;
  lift: number; low: boolean; across: number;
  fall: '' | 'down' | 'ko';
  yaw: () => number;
  lands: number;
  move?: BrawlMove | null;
  held: number;
}
const taken = new WeakMap<object, Taken>();
export const take = (who: object, t: Taken) => { taken.set(who, t); };
export const takenBy = (who: object) => taken.get(who);
export const forget = (who: object) => { taken.delete(who); };

export function record(m: Move, dx: number, dz: number, yaw: () => number, o: Partial<Taken> = {}): Taken {
  const x = dx - dz * m.across * 1.3, z = dz + dx * m.across * 1.3, n = Math.hypot(x, z) || 1;
  return { heft: heftOf(m), heavy: !!m.heavy, counter: false, dx: x / n, dz: z / n, lift: m.name === 'uppercut' ? 1 : m.name === 'overhand' || m.name === 'haymaker' ? -0.8 : 0, low: m.zone === 'body', across: m.across, fall: '', yaw, lands: 0.4, held: 0, ...o };
}

const rests = new WeakMap<object, Rig>();
function guard(who: object) {
  const lib = (who as { lib?: Library }).lib;
  if (!lib?.get) return null;
  let g = rests.get(lib);
  if (!g) { const k = lib.get('guard'); if (!k) return null; g = new Rig(lib.joints); k.pose(g, 0); rests.set(lib, g); }
  return g;
}

export function behind(f: Frame): Taken | undefined {
  const T0 = taken.get(f.who);
  if (!T0 || T0.fall) return undefined;
  if (T0.move === undefined) T0.move = f.move;
  return T0.move === f.move ? T0 : undefined;
}

export function share(B: Taken | undefined, h: Hit) {
  if (!B || (h.kind !== 'head' && h.kind !== 'body')) return 1;
  return B.heavy ? 1.15 : 0.7 + B.heft * 0.6 + (B.counter ? 0.2 : 0);
}

export function soften(r: Rig, f: Frame, h: Hit) {
  const B = behind(f);
  if (!B || B.heavy || h.kind !== 'head' || h.hard) return;
  const g = guard(f.who);
  if (!g) return;
  const k = clamp(0.55 - B.heft * 0.9 - (B.counter ? 0.2 : 0), 0, 0.55);
  if (k <= 0) return;
  for (let i = HIPS; i <= CHEST; i++) r.local[i].slerp(g.local[i], k);
  for (let i = 6; i < 16; i++) r.local[i].slerp(g.local[i], k * 0.8);
  for (let i = 16; i < 24; i++) r.local[i].slerp(g.local[i], k);
  r.root.lerp(g.root, k);
  r.fk();
}

const T = torso();
const local = (B: Taken) => { const y = B.yaw(), c = Math.cos(y), s = Math.sin(y); return [B.dx * c - B.dz * s, B.dx * s + B.dz * c]; };

export function follow(r: Rig, f: Frame, h: Hit, t: number) {
  const B = behind(f);
  if (!B || f.move?.upper || (h.kind !== 'head' && h.kind !== 'body' && h.kind !== 'break')) return;
  const { x, z, D } = h, I = Math.max(0.06, h.I);
  const w = B.heavy ? 1 : B.heft * 0.8 + (B.counter ? 0.35 : 0);
  const end = 1 - ease(D * 0.75, D, t);
  hold(r);
  T.x = T.y = T.z = T.hip = T.chest = T.lean = T.tilt = 0;
  if (h.kind === 'body') {
    const a = (0.5 + w) * bump(0, I, D * 0.35, D, t);
    T.x = x * 0.05 * a; T.chest = -x * 0.5 * a; T.hip = T.chest * 0.4; T.tilt = -x * 0.2 * a;
    carry(r, T);
    for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, 0, 0, T.hip);
    r.fk(); return;
  }
  if (w < 0.05) {
    const a = jolt(t, I * 0.6, D * 0.5, 0.15);
    bend(r, NECK, -z * 0.12 * a, -x * 0.2 * a, x * 0.1 * a); r.fk(NECK);
    return;
  }
  const snap = jolt(t, I * 0.7, D * 0.6, 0.1) * w * end, mid = jolt(t - 0.02, I * 1.3, D * 0.9, 0.12) * w * end;
  const sag = bump(I, D * 0.35, D * 0.55, D, t) * w;
  const up = Math.max(0, B.lift), dn = Math.max(0, -B.lift);
  T.x = x * 0.06 * mid; T.z = z * 0.06 * mid;
  T.y = 0.04 * up * Math.max(0, snap) - 0.1 * dn * Math.max(0, mid) - 0.05 * sag;
  T.lean = -z * 0.18 * mid - up * 0.12 * mid + dn * 0.25 * sag + 0.1 * sag;
  T.tilt = x * 0.28 * mid;
  T.chest = -x * 0.55 * mid; T.hip = T.chest * 0.5;
  carry(r, T);
  steady(r, 0.3, (-z * 0.2 - up * 0.35 + dn * 0.3) * snap, -x * 0.5 * snap, x * 0.25 * snap);
  for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, 0, 0.3 * up * Math.max(0, snap), T.hip * 0.7);
  const loose = Math.max(0, mid);
  for (let s = 0; s < 2; s++) {
    flare(r, s, 0.18 * loose, 0, 0.3 * loose);
    nudge(r, s, -x * 0.08 * loose, -0.08 * loose - 0.06 * sag, -z * 0.08 * loose);
  }
  r.fk();
}

export function felled(who: object, r: Rig, m: BrawlMove, t: number, dt: number, recorded: boolean) {
  const B = taken.get(who);
  if (!B || !B.fall || recorded || !m.clip.startsWith('knockdown')) return;
  if (B.move === undefined) B.move = m;
  if (B.move !== m) return;
  const ko = B.fall === 'ko', L = B.lands;
  if (t > L + 0.4) return;
  if (t <= 1e-4) B.held += dt;
  const s = t + 0.08 * (1 - Math.exp(-B.held / 0.06));
  const k = ko ? 1 : 0.6;
  const [x, z] = local(B), up = Math.max(0, B.lift), dn = Math.max(0, -B.lift);
  const g = guard(who), keep = 1 - ease(0.02, L * 0.6, t);
  if (g && keep > 0.001) {
    for (let i = 6; i < 16; i++) r.local[i].slerp(g.local[i], keep * 0.85);
    r.fk();
  }
  const whip = out3(s / 0.08) * (1 - ease(L * 0.3, L, t)) * k;
  const give = ko ? bump(0.03, L * 0.5, L * 0.6, L, t) : 0;
  if (whip > 0.001 || give > 0.001) {
    hold(r);
    const side = Math.abs(x) > 0.25 ? Math.sign(x) : B.across ? Math.sign(B.across) : 1;
    T.x = x * 0.05 * whip; T.z = z * 0.06 * whip;
    T.y = 0.05 * up * whip - 0.14 * give - 0.06 * dn * whip;
    T.lean = (B.low ? 0.4 : -z * 0.3 - up * 0.2) * whip + 0.15 * give;
    T.tilt = x * 0.3 * whip;
    T.chest = -side * (0.25 + 0.5 * Math.abs(x)) * whip; T.hip = T.chest * 0.4;
    carry(r, T);
    steady(r, 0.2, (B.low ? 0.3 : -z * 0.35 - up * 0.4 + dn * 0.3) * whip + 0.3 * give, -side * 0.5 * whip, x * 0.3 * whip);
    jaw(r, 0.35 * whip);
    for (let i = 0; i < 2; i++) plant(r, i, 0, 0, 0, 0, 0.35 * up * whip);
    for (let i = 0; i < 2; i++) {
      flare(r, i, 0.3 * whip, 0, 0.5 * whip);
      nudge(r, i, sx(i) * 0.08 * give, -0.2 * give, -z * 0.1 * whip);
    }
    r.fk();
  }
  if (ko && t > L) {
    const u = (t - L) / 0.3;
    if (u < 1) {
      const b = Math.sin(Math.PI * u) * (1 - u);
      r.root.y += 0.07 * b; r.fk();
      bend(r, SPINE, 0.12 * b); bend(r, HEAD, 0.2 * b);
      r.fk();
    }
  }
}
