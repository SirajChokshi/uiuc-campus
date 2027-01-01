import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked, Clip } from '../../anims.ts';
import { V, addBend, arm, bump, sin } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, foot, hand, shin, sx, thigh, upper } from '../../rig.ts';

export type Seated = Clip & { postures?: Clip[]; from?: string; shared?: boolean };
type Hung = Baked & { postures?: Baked[] };

const copyOf = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
const posed = (r: Rig, c: Clip, t: number) => { const o = copyOf(r); c.pose(o, t); return o.fk(); };

const hold = (t: number, a: number, b: number, c: number, d: number) => bump(a, b, c, d, t);

function lap(r: Rig, s: number, k: number, up: number, out = 0, fwd = 0) {
  const p = r.at[thigh(s)].clone().lerp(r.at[shin(s)], k);
  p.x += sx(s) * out; p.y += up; p.z -= fwd;
  return p;
}

interface Stance {
  hips: number; spine: number; chest: number;
  turn?: number; tilt?: number;
  slide?: number; sink?: number;
  feet: [[number, number], [number, number]];
  pitch?: [number, number];
  splay?: number;
  hands: (r: Rig, s: number, t: number) => { at: Vector3; elbow: Vector3; palm: Vector3; point: Vector3; grip: number };
  hunch?: number;
  look?: number;
}

const onLap = (k: number, up = 0.085, out = 0.01): Stance['hands'] => (r, s) => ({
  at: lap(r, s, k, up, out), elbow: V(sx(s) * 0.7, -0.4, 0.8), palm: V(-sx(s) * 0.25, -1, 0), point: V(-sx(s) * 0.25, -0.25, -1), grip: 0.25,
});

const STANCES: Stance[] = [
  {
    hips: 0.14, spine: 0.2, chest: 0.16, slide: -0.02, feet: [[0.03, 0.02], [0.02, -0.04]], splay: 0.16, hunch: 0.12, look: -0.4,
    hands: (r, s, t) => {
      const k = r.at[shin(s)];
      return { at: V(sx(s) * 0.07, k.y + 0.08 + 0.01 * sin(t, 2, s * 0.3), k.z - 0.03), elbow: V(sx(s) * 0.8, -0.5, 0.3), palm: V(-sx(s), -0.4, 0.2), point: V(-sx(s) * 0.6, -0.7, -0.5), grip: 0.35 };
    },
  },
  {
    hips: -0.22, spine: 0.06, chest: 0.12, slide: -0.05, sink: 0.01, feet: [[0.02, -0.16], [0.0, -0.12]], pitch: [0.3, 0.2], splay: 0.12, hunch: 0.06, look: 0.12,
    hands: (r, s) => s === 1 ? onLap(0.8, 0.09, 0.02)(r, s, 0) : ({ at: lap(r, s, 0.4, 0.09, -0.05), elbow: V(sx(s) * 0.6, -0.5, 0.7), palm: V(-sx(s) * 0.6, -0.8, 0.1), point: V(-sx(s) * 0.7, -0.1, -0.7), grip: 0.3 }),
  },
  {
    hips: 0.02, spine: 0.06, chest: 0.08, turn: 0.22, tilt: -0.08, feet: [[0.0, 0.06], [0.05, -0.08]], pitch: [-0.25, 0], splay: 0.1, hunch: 0.05, look: -0.1,
    hands: (r, s) => s === 0
      ? { at: lap(r, 0, 0.35, 0.08, 0.06), elbow: V(-0.6, -0.3, 0.8), palm: V(0.5, -1, 0), point: V(0.1, -0.3, -1), grip: 0.25 }
      : onLap(0.72, 0.09, 0.0)(r, s, 0),
  },
  {
    hips: -0.06, spine: 0.08, chest: 0.1, turn: -0.14, tilt: 0.05, feet: [[0.03, -0.06], [-0.02, 0.04]], splay: 0.14, hunch: 0.08, look: -0.08,
    hands: (r, s) => ({ at: lap(r, s, 0.5, s ? 0.12 : 0.09, -0.08), elbow: V(sx(s) * 0.8, -0.3, 0.6), palm: V(-sx(s) * 0.4, -1, 0), point: V(-sx(s) * 0.8, -0.15, -0.5), grip: 0.3 }),
  },
];

const q = new Quaternion(), Y = V(0, 1, 0);

function moveFoot(r: Rig, s: number, to: Vector3, pitch: number, splay: number) {
  const was = r.world[foot(s)].clone();
  const yaw = -sx(s) * (0.06 + splay * 0.4);
  r.leg(s, to.x, to.y, to.z, pitch, yaw, splay);
  if (!pitch) r.turnTo(foot(s), was.slerp(q.setFromAxisAngle(Y, yaw), 0.5));
}

function stance(base: Clip, rig: Rig, S: Stance, i: number): Clip {
  const dur = 12 + i * 1.3, reps = Math.max(1, Math.round(dur / base.dur));
  const B = posed(rig, base, 0), ankle = rig.rest[foot(0)].y;
  const feet = [0, 1].map((s) => {
    const f = B.at[foot(s)].clone(), p = S.pitch?.[s] ?? 0;
    f.x += sx(s) * S.feet[s][0]; f.z += S.feet[s][1];
    if (p > 0) f.y = ankle + 0.01;
    if (p < 0) { f.y = ankle + 0.13 * Math.sin(-p); f.z -= 0.13 * (1 - Math.cos(p)); }
    return f;
  });
  const ph = i * 0.23;
  return {
    ...base, dur, frames: 48, planted: false,
    pose(r, t) {
      base.pose(r, (t * reps) % 1);
      const w = hold(t, 0.12 + ph * 0.3, 0.24 + ph * 0.3, 0.55, 0.68), breath = sin(t, Math.round(dur / 4));
      const g1 = hold(t, 0.05, 0.12, 0.3, 0.38), g2 = hold(t, 0.6, 0.67, 0.82, 0.9);
      const dir = i % 2 ? -1 : 1;
      r.root.z += (S.slide ?? 0) - 0.015 * w; r.root.y -= S.sink ?? 0; r.root.x += 0.012 * w * dir;
      addBend(r, HIPS, S.hips + 0.04 * w, (S.turn ?? 0) * 0.4, (S.tilt ?? 0) * 0.4 + 0.03 * w * dir);
      addBend(r, SPINE, S.spine + 0.05 * w, (S.turn ?? 0) * 0.3 + 0.06 * w * dir, (S.tilt ?? 0) * 0.3 - 0.04 * w * dir);
      addBend(r, CHEST, S.chest + 0.015 * breath + 0.03 * w, (S.turn ?? 0) * 0.3 + 0.08 * (g1 - g2) * dir, (S.tilt ?? 0) * 0.3);
      const down = (S.look ?? 0) - 0.1 * w + 0.06 * g2;
      const turn = (0.45 * g1 - 0.35 * g2) * dir - (S.turn ?? 0) * 0.5;
      addBend(r, NECK, down * 0.4, turn * 0.4); addBend(r, HEAD, down * 0.6, turn * 0.6, 0.04 * g1 * dir);
      for (const s of [0, 1]) {
        const c = upper(s) - 1;
        r.local[c].multiply(q.setFromAxisAngle(Y, sx(s) * (S.hunch ?? 0)));
      }
      r.fk();
      for (const s of [0, 1]) moveFoot(r, s, feet[s], S.pitch?.[s] ?? 0, S.splay ?? 0.15);
      r.fk();
      for (const s of [0, 1]) {
        const h = S.hands(r, s, t);
        if (s === i % 2) { h.at.z -= 0.04 * w; h.at.y += 0.01 * w; }
        arm(r, s, 1, h.at, h.elbow, h.palm, h.point, h.grip);
      }
      r.fk();
    },
  };
}

export function liven(base: Clip, k: number, i: number): Clip {
  const dur = base.dur * 2;
  const dir = i % 2 ? -1 : 1;
  return {
    ...base, dur, frames: 48,
    pose(r, t) {
      base.pose(r, (t * 2) % 1); r.fk();
      const hands = [0, 1].map((s) => ({ p: r.at[hand(s)].clone(), q: r.world[hand(s)].clone() }));
      const feet = [0, 1].map((s) => ({ p: r.at[foot(s)].clone(), q: r.world[foot(s)].clone() }));
      const w = hold(t, 0.1, 0.22, 0.5, 0.62), g = hold(t, 0.3, 0.37, 0.52, 0.6) - hold(t, 0.7, 0.77, 0.88, 0.96);
      addBend(r, HIPS, 0.05 * w * k, 0.04 * w * dir * k);
      addBend(r, SPINE, 0.07 * w * k, 0.05 * g * dir * k);
      addBend(r, CHEST, 0.05 * w * k + 0.012 * sin(t, Math.round(dur / 4)), 0.06 * g * dir * k);
      addBend(r, NECK, -0.06 * w * k, 0.18 * g * dir * k); addBend(r, HEAD, -0.08 * w * k, 0.28 * g * dir * k);
      r.fk();
      for (const s of [0, 1]) {
        r.reach(thigh(s), feet[s].p, 0.02); r.turnTo(foot(s), feet[s].q);
        const h = hands[s].p;
        if (s === i % 2 && h.y > 0.2) h.z -= 0.03 * w * k;
        r.reach(upper(s), h, 0); r.turnTo(hand(s), hands[s].q);
      }
      r.fk();
    },
  };
}

export function seatPostures(base: Clip, rig: Rig): Clip[] {
  return [liven(base, 1, 0), ...STANCES.map((S, i) => stance(base, rig, S, i))];
}

function handsInLap(base: Clip): Clip {
  return {
    ...base, pose(r, t) {
      base.pose(r, t);
      r.fk(); r.root.y -= Math.max(0, Math.min(0.06, Math.min(r.at[foot(0)].y, r.at[foot(1)].y) - 0.05)); r.fk();
      const feet = [0, 1].map((s) => ({ p: r.at[foot(s)].clone(), q: r.world[foot(s)].clone() }));
      addBend(r, HIPS, -0.06); addBend(r, SPINE, -0.08); addBend(r, CHEST, -0.06);
      addBend(r, NECK, 0.06); addBend(r, HEAD, 0.08);
      r.fk();
      for (const s of [0, 1]) { r.reach(thigh(s), feet[s].p, 0.02); r.turnTo(foot(s), feet[s].q); }
      r.fk();
      const h = r.at[HIPS];
      for (const s of [0, 1]) {
        const at = V(h.x + sx(s) * 0.08, h.y + 0.08 + s * 0.025, h.z - 0.22 - s * 0.02);
        arm(r, s, 1, at, V(sx(s) * 0.6, -0.6, 0.6), V(-sx(s) * 0.3, -1, 0), V(-sx(s) * 0.6, -0.3, -0.8), 0.3);
      }
      r.fk();
    },
  };
}

function lounging(base: Clip, k: number, i: number, free: boolean): Clip {
  const dur = 8 + i * 0.9, reps = Math.max(1, Math.round(dur / base.dur)), dir = i % 2 ? -1 : 1;
  return {
    ...base, dur, frames: 72,
    pose(r, t) {
      base.pose(r, (t * reps) % 1); r.fk();
      const hands = [0, 1].map((s) => ({ p: r.at[hand(s)].clone(), q: r.world[hand(s)].clone() }));
      const feet = [0, 1].map((s) => ({ p: r.at[foot(s)].clone(), q: r.world[foot(s)].clone() }));
      const w = hold(t, 0.04, 0.14, 0.26, 0.36), v = hold(t, 0.4, 0.5, 0.62, 0.72), x = hold(t, 0.74, 0.82, 0.88, 0.97);
      const g = hold(t, 0.06, 0.13, 0.24, 0.32) - hold(t, 0.38, 0.45, 0.56, 0.64) + 0.7 * hold(t, 0.7, 0.77, 0.86, 0.95);
      const lean = 0.14 * w - 0.08 * v + 0.08 * x;
      addBend(r, HIPS, lean * 0.5 * k, 0.08 * w * dir * k);
      addBend(r, SPINE, lean * 0.7 * k, 0.12 * g * dir * Math.max(k, 0.5));
      addBend(r, CHEST, lean * 0.4 * k + 0.02 * sin(t, 3), 0.14 * g * dir * Math.max(k, 0.5));
      const down = 0.18 * v - 0.08 * w + 0.1 * x;
      addBend(r, NECK, down * 0.4, 0.12 * g * dir); addBend(r, HEAD, down * 0.6, 0.22 * g * dir);
      r.fk();
      for (const s of [0, 1]) {
        const f = feet[s].p;
        if (free && s === i % 2) { f.z -= 0.08 * v; f.y += 0.03 * bump(0.4, 0.45, 0.45, 0.5, t) + 0.03 * bump(0.62, 0.67, 0.67, 0.72, t); }
        if (free && s !== i % 2) { f.x += sx(s) * 0.05 * x; }
        r.reach(thigh(s), f, 0.02); r.turnTo(foot(s), feet[s].q);
        const h = hands[s].p;
        if (h.y > 0.2) {
          const m = s === (i + 1) % 2 ? w + 0.6 * x : v;
          h.y += 0.1 * m; h.z -= 0.06 * m; h.x -= sx(s) * 0.05 * m;
        }
        r.reach(upper(s), h, 0); r.turnTo(hand(s), hands[s].q);
      }
      r.fk();
    },
  };
}

export function groundPostures(list: Clip[], rig: Rig): Clip[] {
  return list.map((c, i) => {
    const B = posed(rig, c, 0), props = [0, 1].filter((s) => B.at[hand(s)].y < 0.2).length;
    const crossed = B.at[foot(0)].x > B.at[foot(1)].x;
    return lounging(crossed ? handsInLap(c) : c, [1, 0.6, 0.35][props], i, !crossed);
  });
}

export function withPostures(clips: Clip[]): { clips: Clip[]; copies: Clip[] } {
  const copies = (clips as Seated[]).flatMap((c) => c.postures ?? []) as Seated[];
  if (!copies.length) return { clips, copies };
  const from = new Set(copies.map((c) => c.from));
  return { clips: [...clips.filter((c) => !from.has(c.name)), ...copies], copies };
}
export function hangPostures(table: readonly Baked[], clips: Map<string, Baked>, copies: readonly Clip[]) {
  if (!copies.length) return clips;
  const mine = new Set(copies), by = new Map(table.map((b) => [b.clip, b]));
  for (const c of copies as Seated[]) if (c.from) clips.set(c.from, by.get(c)!);
  for (const b of table) {
    const own = (b.clip as Seated).postures;
    if (!own || mine.has(b.clip)) continue;
    (b as Hung).postures = own.map((c) => by.get(c)!).filter(Boolean);
    clips.set(b.clip.name, b);
  }
  return clips;
}
export function postureOf(b: Baked, seed: number): Baked {
  const p = (b as Hung).postures;
  return p?.length ? p[Math.floor(((seed * 1.618 + 0.07) % 1) * p.length) % p.length] : b;
}

export const shared = (b: Baked | undefined) => !!(b?.clip as Seated | undefined)?.shared;

export function resettle(own: Baked | undefined, cur: Baked, seed: number, time: number, dt: number): Baked | null {
  const p = (own as Hung | undefined)?.postures;
  if (!p || p.length < 2) return null;
  const every = 24 + ((seed * 13.7) % 1) * 20, k = Math.floor(time / every);
  if (k < 1 || Math.floor((time - dt) / every) === k) return null;
  const i = p.indexOf(cur);
  return i < 0 ? null : p[(i + 1 + (k % (p.length - 1))) % p.length];
}
