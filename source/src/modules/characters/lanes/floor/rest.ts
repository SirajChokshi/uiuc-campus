
import { Quaternion, Vector3 } from 'three/webgpu';
import type { Contact, Ground } from '../../live.ts';
import type { Animator } from '../../motion.ts';
import { NB, Rig, foot, shin, thigh, toe } from '../../rig.ts';

const seats = new Map<string, boolean>();
export function onSeat(anim: string) {
  let on = seats.get(anim);
  if (on === undefined) seats.set(anim, (on = anim === 'sit' || (anim.startsWith('sit_') && !anim.startsWith('sit_ground') && !anim.startsWith('sit_floor') && anim !== 'sit_down')));
  return on;
}

const MOST = 0.12;
const RESTS = 0.005, BLADES = 0.05;
const FOLLOW = 0.15;
const AHEAD = 0.5;
const TELEPORT = 0.5;
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

const sits = (a: Animator) => (onSeat(a.cur.clip.name) || a.cur.clip.name === 'sit_down' || a.cur.clip.name === 'stand_up') && !a.clock && !a.cur.clip.door;
const rides = new Map<string, boolean>();
function riding(c: Animator['cur'] | null | undefined) {
  if (!c) return false;
  if (c.clip.door) return true;
  const n = c.clip.name;
  let on = rides.get(n);
  if (on === undefined) rides.set(n, (on = n.startsWith('drive') || n.startsWith('car_') || n.startsWith('ride')));
  return on;
}
const drivers = new WeakMap<Animator, boolean>();

export const board = (a: Animator) => { drivers.set(a, false); };
export const boardOn = (was: Animator, next: Animator) => {
  const d = drivers.get(was), k = kept.get(was), s = spots.get(was);
  if (d !== undefined) drivers.set(next, d);
  if (k) kept.set(next, k);
  if (s) spots.set(next, { ...s });
};
export function aboard(a: Animator) {
  const drove = drivers.get(a);
  if (riding(a.cur) || riding(a.leaving) || a.alighting) { if (drove === false) drivers.set(a, true); return true; }
  if (drove === undefined) return false;
  if (!a.moving && (!drove || sits(a))) return true;
  drivers.delete(a);
  return false;
}
export const watchAboard = (a: Animator) => { if (drivers.has(a)) aboard(a); };
const OUT = 0.25;
export type RestGround = (x: number, y: number, z: number, out: Contact, lawn: { on: boolean }) => boolean;
interface Kept { x: number; y: number; z: number; age: number; floor: [number, number]; rest: [number, number]; to: [number, number]; hold: [number, number]; found: [boolean, boolean]; feet: [number, number, number, number]; readAt: [number, number, number, number]; oy: number; known: boolean; moving: boolean; w: number; d: [number, number]; on: boolean; time: number; clip: unknown; at: number; pivot: number; again: number }
interface Spot { x: number; y: number; z: number; yaw: number; away: boolean; mirrored: boolean }
const kept = new WeakMap<object, Kept>(), spots = new WeakMap<Animator, Spot>();
const probe: Contact = { y: 0, nx: 0, ny: 1, nz: 0 }, lawn = { on: false };
const v = new Vector3(), q = new Quaternion(), lows = [0, 0];
let under: RestGround | null = null;

export const restGround = (g: RestGround | null) => { under = g; };
const fresh = (a: Animator, x: number, y: number, z: number, on: boolean): Kept => ({ x, y, z, age: 0, floor: [0, 0], rest: [RESTS, RESTS], to: [0, 0], hold: [RESTS, RESTS], found: [false, false], feet: [NaN, NaN, NaN, NaN], readAt: [NaN, NaN, NaN, NaN], oy: y, known: false, moving: false, w: on ? 1 : 0, d: [0, 0], on, time: a.time, clip: a.cur, at: 0, pivot: a.pivot, again: 1 });
export const rests = (a: Animator) => sits(a) || kept.has(a) || spots.has(a);
export function restAt(a: Animator, x: number, y: number, z: number, yaw: number, away = false, mirrored = false) {
  let s = spots.get(a);
  if (!s) {
    if (!away && !sits(a) && !kept.has(a)) return;
    spots.set(a, (s = { x, y, z, yaw, away, mirrored }));
  }
  s.x = x; s.y = y; s.z = z; s.yaw = yaw; s.away = away; s.mirrored = mirrored;
  if (!away) return;
  const k = kept.get(a);
  if (k) { k.w = 0; k.on = false; }
}

function sole(r: Rig, s: number) {
  const f = foot(s), t = toe(s), a = r.rest[f], b = r.rest[t];
  const heel = r.carry(f, a.x, 0, a.z + 0.05, v).y;
  return Math.min(heel, r.carry(t, b.x, 0, b.z, v).y, r.carry(t, b.x, 0, b.z - 0.05, v).y);
}

const dir = new Vector3(), side = new Vector3(), knee = new Vector3(), end = new Vector3(), toes = new Vector3(), u = new Vector3();

let covered = false;
function floorAt(r: Rig, s: number, S: number, x: number, y: number, z: number, cs: number, sn: number, ground: RestGround | Ground, mirrored: boolean, rest: [number, number]) {
  let top = NaN, on = false;
  covered = false;
  for (let i = 0; i < 2; i++) {
    const p = r.at[i ? toe(s) : foot(s)], px = mirrored ? -p.x : p.x, wx = x + (px * cs + p.z * sn) * S, wz = z + (p.z * cs - px * sn) * S;
    lawn.on = false;
    if (!ground(wx, y, wz, probe, lawn)) { covered = true; continue; }
    const d = probe.y - y;
    if (d >= MOST) covered = true;
    if (Math.abs(d) >= MOST || d <= top) continue;
    top = d; on = lawn.on;
  }
  rest[s] = on ? BLADES : RESTS;
  return top;
}

function floorAhead(r: Rig, s: number, S: number, x: number, y: number, z: number, cs: number, sn: number, ground: RestGround | Ground, mirrored: boolean, rest: [number, number]) {
  const p = r.at[toe(s)], px = mirrored ? -p.x : p.x, wx = x + (px * cs + p.z * sn) * S, wz = z + (p.z * cs - px * sn) * S;
  for (let a = 0.1; a <= AHEAD + 1e-6; a += 0.1) {
    lawn.on = false;
    if (!ground(wx - sn * a, y, wz - cs * a, probe, lawn)) continue;
    const d = probe.y - y;
    if (d >= MOST) continue;
    if (d <= -MOST) break;
    rest[s] = lawn.on ? BLADES : RESTS;
    return d;
  }
  return NaN;
}

function shifted(r: Rig, S: number, x: number, z: number, cs: number, sn: number, mirrored: boolean, at: readonly number[]) {
  let most = 0;
  for (let s = 0; s < 2; s++) {
    const p = r.at[foot(s)], px = mirrored ? -p.x : p.x;
    most = Math.max(most, Math.abs(x + (px * cs + p.z * sn) * S - at[s * 2]) + Math.abs(z + (p.z * cs - px * sn) * S - at[s * 2 + 1]));
  }
  return most;
}

function note(r: Rig, S: number, x: number, z: number, cs: number, sn: number, mirrored: boolean, at: number[]) {
  for (let s = 0; s < 2; s++) {
    const p = r.at[foot(s)], px = mirrored ? -p.x : p.x;
    at[s * 2] = x + (px * cs + p.z * sn) * S; at[s * 2 + 1] = z + (p.z * cs - px * sn) * S;
  }
}

const toward = (v: number, to: number, d: number) => (Math.abs(to - v) <= d ? to : v + Math.sign(to - v) * d);
const settled = (k: Kept) => k.floor[0] === k.to[0] && k.floor[1] === k.to[1] && k.rest[0] === k.hold[0] && k.rest[1] === k.hold[1];
const spare = (d: number, gap: number, rest: number) => (d < 0 ? Math.max(d, Math.min(0, rest - gap)) : d);

function lift(r: Rig, s: number, d: number) {
  if (Math.abs(d) < 0.0005) return;
  const a = thigh(s), b = shin(s), c = foot(s), t = toe(s), o = r.at[a];
  const l1 = o.distanceTo(r.at[b]), l2 = r.at[b].distanceTo(r.at[c]);
  v.subVectors(r.at[c], o).normalize();
  side.subVectors(r.at[b], o); side.addScaledVector(v, -side.dot(v)); side.z -= 0.02;
  dir.subVectors(r.at[c], o); dir.y += d;
  const far = Math.min(Math.max(dir.length(), 0.1), Math.max(l1 + l2 - 0.001, o.distanceTo(r.at[c])));
  dir.normalize(); side.addScaledVector(dir, -side.dot(dir)).normalize();
  const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
  knee.copy(o).addScaledVector(dir, along).addScaledVector(side, h);
  end.copy(o).addScaledVector(dir, far);
  toes.subVectors(r.at[t], r.at[c]);
  r.world[a].premultiply(q.setFromUnitVectors(u.subVectors(r.at[b], o).normalize(), v.subVectors(knee, o).normalize()));
  r.world[b].premultiply(q.setFromUnitVectors(u.subVectors(r.at[c], r.at[b]).normalize(), v.subVectors(end, knee).normalize()));
  r.at[b].copy(knee); r.at[c].copy(end); r.at[t].addVectors(end, toes);
  if (r === shared) return;
  r.local[a].copy(r.world[0]).invert().multiply(r.world[a]);
  r.local[b].copy(r.world[a]).invert().multiply(r.world[b]);
  r.local[c].copy(r.world[b]).invert().multiply(r.world[c]);
}

export function restFeet(r: Rig, a: Animator, dt: number, x: number, y: number, z: number, yaw: number, ground: RestGround | Ground | null, who: object = a, mirrored = false) {
  let k = kept.get(who);
  const gone = aboard(a) || !!spots.get(a)?.away, on = !gone && sits(a);
  if (!on && k && k.w <= 0) return;
  if (gone && k) { k.w = 0; k.on = false; return; }
  if (!k) kept.set(who, (k = fresh(a, NaN, NaN, NaN, on)));
  const now = performance.now(), idle = now - k.at;
  if (idle > 1000) k.known = false;
  k.time = a.time; k.clip = a.cur; k.at = now;
  const S = a.size, up = a.pivot * (1 - S), cs = Math.cos(yaw), sn = Math.sin(yaw);
  const away = shifted(r, S, x, z, cs, sn, mirrored, k.feet);
  if (!on) {
    if (gone || k.w <= 0 || away > 1) { k.w = 0; k.on = false; return; }
    k.on = false;
    note(r, S, x, z, cs, sn, mirrored, k.feet);
    k.w = k.pivot > 0 ? Math.min(k.w, Math.max(0, a.pivot / k.pivot)) : Math.max(0, k.w - dt / OUT);
    for (let s = 0; s < 2; s++) {
      const d = k.d[s] * k.w;
      lift(r, s, d < 0 ? spare(d, (sole(r, s) * S + up - k.floor[s]) / S, k.rest[s] / S) : d);
    }
    return;
  }
  const name = a.cur.clip.name;
  const sinking = name === 'sit_down' || (name !== 'stand_up' && !!a.leaving && a.mix < 1 && !onSeat(a.leaving.clip.name)), moving = sinking || name === 'stand_up';
  const was = k.known && k.w > 0 && away <= TELEPORT && Math.abs(y - k.oy) < 0.2;
  if (was && y !== k.oy) for (let s = 0; s < 2; s++) if (k.found[s]) { k.floor[s] -= y - k.oy; k.to[s] -= y - k.oy; }
  k.oy = y;
  note(r, S, x, z, cs, sn, mirrored, k.feet);
  const stayed = shifted(r, S, x, z, cs, sn, mirrored, k.readAt) + Math.abs(y - k.y) < 0.03;
  if (!was || !k.on || moving !== k.moving || !(stayed && (k.age += dt) < k.again)) {
    const l = k.to[0], h = k.to[1];
    if (away > TELEPORT || (away !== away && !sinking)) k.w = 1;
    else if (!was && sinking) k.w = 0;
    k.x = x; k.y = y; k.z = z; k.age = 0; k.known = true; k.moving = moving;
    note(r, S, x, z, cs, sn, mirrored, k.readAt);
    for (let s = 0; s < 2; s++) {
      const hold = k.hold[s];
      k.hold[s] = RESTS;
      let d = ground ? floorAt(r, s, S, x, y, z, cs, sn, ground, mirrored, k.hold) : NaN;
      if (ground && moving && d !== d && covered) {
        if (was && k.found[s]) { d = k.to[s]; k.hold[s] = hold; }
        else d = floorAhead(r, s, S, x, y, z, cs, sn, ground, mirrored, k.hold);
      }
      k.found[s] = d === d;
      k.to[s] = k.found[s] ? d : 0;
      if (!was) { k.floor[s] = k.to[s]; k.rest[s] = k.hold[s]; }
    }
    k.again = stayed && Math.abs(l - k.to[0]) + Math.abs(h - k.to[1]) < 0.002 ? Math.min(AGAIN, k.again * 2) : 1;
  }
  k.on = true; k.pivot = a.pivot;
  if (was && !settled(k)) {
    const step = FOLLOW * (dt > 0 ? Math.min(dt, 0.1) : Math.min(0.1, Math.max(0, idle / 1000)));
    for (let s = 0; s < 2; s++) { k.floor[s] = toward(k.floor[s], k.to[s], step); k.rest[s] = toward(k.rest[s], k.hold[s], step); }
  }
  k.w = Math.min(1, k.w + dt * 5);
  lows[0] = sole(r, 0); lows[1] = sole(r, 1);
  const low = Math.min(lows[0], lows[1]);
  for (let s = 0; s < 2; s++) {
    const gap = (lows[s] * S + up - k.floor[s]) / S;
    const move = (k.floor[s] - up) / S - low * ease(0.06, 0.02, Math.abs(low));
    const d = spare(Math.max(move, -gap), gap, k.rest[s] / S) * k.w;
    k.d[s] = d;
    lift(r, s, d);
  }
}

export function restLive(r: Rig, a: Animator, dt: number, x: number, y: number, z: number, yaw: number, ground: Ground | null, mirrored = false) {
  restFeet(r, a, dt, x, y, z, yaw, under ?? ground, a, mirrored);
}

let shared: Rig | null = null;
interface Legs { from: Float32Array; to: Float32Array; size: number; pivot: number; l: number; r: number; w: number }
const rows = new WeakMap<Animator, Legs>();
const LEGS = 16 * 8, ROW = NB * 8;
const AGAIN = 8;
const SAME = 0.002;

function readBone(r: Rig, poses: Float32Array, o: number, i: number) {
  const k = o + i * 8;
  r.world[i].set(poses[k], poses[k + 1], poses[k + 2], poses[k + 3]);
  r.at[i].copy(r.rest[i]).applyQuaternion(r.world[i]);
  r.at[i].x += poses[k + 4]; r.at[i].y += poses[k + 5]; r.at[i].z += poses[k + 6];
}

export function restRow(poses: Float32Array, row: number, a: Animator, away = false) {
  if (!shared) return;
  const on = sits(a);
  let h = kept.get(a);
  if (!on && (!h || h.w <= 0)) return;
  const at = spots.get(a);
  if (aboard(a) || away || at?.away) { if (h) { h.w = 0; h.on = false; } return; }
  const o = row * ROW, x = at?.x ?? 0, y = at?.y ?? 0, z = at?.z ?? 0, yaw = at?.yaw ?? 0;
  const now = performance.now();
  if (on && !h && a.cur.clip.name === 'sit_down') kept.set(a, (h = { ...fresh(a, x, y, z, false), age: 1, at: now }));
  const unseen = !!h && now - h.at > 1000;
  if (unseen) h!.w = on ? 1 : 0;
  if (!on && h!.w <= 0) return;
  const dt = !h || unseen ? 0 : h.clip === a.cur && a.time >= h.time ? Math.min(0.1, a.time - h.time) : 0;
  const still = on && h?.on && h.w === 1 && Math.abs(x - h.x) + Math.abs(y - h.y) + Math.abs(z - h.z) < 0.03 && h.age + dt < h.again;
  let k = rows.get(a);
  if (!k) rows.set(a, (k = { from: new Float32Array(ROW - LEGS), to: new Float32Array(ROW - LEGS), size: 0, pivot: 0, l: 0, r: 0, w: 0 }));
  if (still && k.size === a.size && k.pivot === a.pivot && k.l === h!.floor[0] && k.r === h!.floor[1] && k.w === 1 && h!.d[0] >= 0 && h!.d[1] >= 0 && settled(h!) && y === h!.oy && !h!.moving && onSeat(a.cur.clip.name) && (!a.leaving || onSeat(a.leaving.clip.name))) {
    let same = true;
    for (let i = 0; same && i < k.from.length; i++) same = Math.abs(k.from[i] - poses[o + LEGS + i]) < SAME;
    if (same) {
      for (let i = 0; i < k.to.length; i++) poses[o + LEGS + i] += k.to[i];
      h!.age += dt; h!.time = a.time; h!.clip = a.cur; h!.at = now;
      return;
    }
  }
  const r = shared;
  readBone(r, poses, o, 0);
  for (let i = 16; i < NB; i++) readBone(r, poses, o, i);
  k.from.set(poses.subarray(o + LEGS, o + ROW));
  k.size = a.size; k.pivot = a.pivot;
  restFeet(r, a, dt, x, y, z, yaw, at ? under : null, a, at?.mirrored);
  h = kept.get(a)!;
  k.l = h.floor[0]; k.r = h.floor[1]; k.w = on ? h.w : 0;
  for (let i = 16, t = o + LEGS; i < NB; i++, t += 8) {
    const w = r.world[i];
    v.copy(r.rest[i]).applyQuaternion(w).negate().add(r.at[i]);
    poses[t] = w.x; poses[t + 1] = w.y; poses[t + 2] = w.z; poses[t + 3] = w.w;
    poses[t + 4] = v.x; poses[t + 5] = v.y; poses[t + 6] = v.z;
  }
  for (let i = 0; i < k.to.length; i++) k.to[i] = poses[o + LEGS + i] - k.from[i];
}

export function restOn(joints: ArrayLike<number>) { shared = new Rig(joints); }
