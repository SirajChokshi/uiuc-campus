import { Vector3, type Object3D } from 'three/webgpu';
import { Stage, W, bump, clamp, ease, facing, mix, rigs, step, swing, torso, turned } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { HIPS, foot, sx, type Rig } from '../../characters/rig.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Doorway, Tread } from './bussteps.ts';

export interface Footholds { at: Tread[]; w: Doorway }

export function footholds(w: Doorway, low: number): Footholds {
  const t = w.treads, first = t[0], last = t[t.length - 1], at: Tread[] = [];
  at.push({ x: first.x + 0.62, y: low }, { x: first.x + 0.3, y: low });
  for (let i = 0; i < t.length; i++) at.push({ x: t[i].x - (i === t.length - 1 ? 0.12 : 0.07), y: Math.max(low, t[i].y) });
  at.push({ x: last.x - 0.42, y: last.y }, { x: last.x - 0.72, y: last.y });
  return { at, w };
}

export function along(f: Footholds, x: number) {
  const a = f.at;
  if (x >= a[0].x) return (a[0].x - x) / 0.32;
  for (let i = 1; i < a.length; i++) if (x >= a[i].x) return i - 1 + (a[i - 1].x - x) / (a[i - 1].x - a[i].x);
  return a.length - 1 + (a[a.length - 1].x - x) / 0.3;
}

export const onSteps = (f: Footholds, x: number) => { const u = along(f, x); return bump(0.6, 1.4, f.at.length - 2.2, f.at.length - 1.4, u); };

export function carried(f: Footholds, x: number) {
  const a = f.at, u = clamp(along(f, x), 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(u));
  return mix(a[i].y, a[i + 1].y, u - i);
}

export function footAt(f: Footholds, s: number, u: number, out: { x: number; y: number }) {
  const a = f.at, k = (u - s) / 2, n = Math.floor(k), r = k - n;
  const i = clamp(2 * n + s, s, a.length - 1 - ((a.length - 1 - s) % 2)), j = clamp(i + 2, s, a.length - 1);
  const from = a[i], to = a[2 * n + s < 0 ? i : j], m = clamp((r - 0.3) / 0.55);
  const up = to.y - from.y;
  const h = ease(0.15, 0.9, m), l = ease(0, 0.6, m);
  out.x = mix(from.x, to.x, h);
  out.y = from.y + up * l + (i === j || from === to ? 0 : Math.sin(Math.PI * m) * 0.07);
  return out;
}

type Bodied = Vehicle & { rider?: { object: Object3D } | null; riderMine?: boolean };

interface Climb {
  v: Bodied; body: Object3D; f: Footholds; x: number; up: boolean;
  driver: boolean;
  dt: number; fade: number; span: number; into: Object3D | null; rising: boolean; seen: boolean; over: boolean; clock: () => number; at: number;
}
let now: Climb | null = null;
let R: Rig, K: Rig;
const S = new Stage(), p = new Vector3(), o = new Vector3(), hold = { x: 0, y: 0 };

export function climb(v: Vehicle, body: Object3D, f: Footholds, up: boolean, driver: boolean, rising: boolean, clock: () => number) {
  now = { v, body, f, x: 9, up, driver, dt: 0, fade: 0, span: 0.3, into: null, rising, seen: false, over: false, clock, at: 0 };
}
export function climbTo(x: number, dt: number) { if (now && !now.over) { now.x = x; now.dt += dt; } }
export function climbed(seated: boolean) {
  const c = now;
  if (!c) return;
  const r = seated && c.seen && c.v.riderMine ? c.v.rider?.object : null;
  if (!r) { now = null; return; }
  c.over = true; c.into = r; c.at = c.clock(); c.span = 0.35;
}

function legs(c: Climb, r: Rig) {
  const w = onSteps(c.f, c.x);
  if (w <= 0.01) return false;
  const u = along(c.f, c.x), yaw = facing(r), ank = r.rest[foot(0)].y, steep = clamp((c.f.w.floor - c.f.at[0].y - 0.3) / 0.8);
  r.root.y -= w * (0.05 + 0.07 * steep);
  torso(r, w * (c.up ? 0.12 + 0.16 * steep : 0.04));
  r.fk();
  plant(c, r);
  for (let s = 0; s < 2; s++) swing(r, s, w * 0.6, c.up ? 0.35 : 0.15, 0.18, 0.7, 0.15, 0.4);
  r.fk();
  return true;
}

function plant(c: Climb, r: Rig) {
  const w = onSteps(c.f, c.x), u = along(c.f, c.x), yaw = facing(r), ank = r.rest[foot(0)].y, z = r.at[HIPS].z * S.s;
  for (let s = 0; s < 2; s++) {
    footAt(c.f, s, u, hold);
    turned(o, sx(s) * 0.11, 0, 0, yaw);
    S.v(p, hold.x, hold.y, z).add(o);
    p.y += ank;
    step(r, s, w, p, yaw);
  }
}

export function busPose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, out: Float32Array, row: number, turn: number) {
  const c = now;
  if (!c) return fitted;
  if (c.over && !(c.clock() - c.at <= c.span && c.clock() >= c.at)) { now = null; return fitted; }
  if (body !== (c.over ? c.into : c.body)) return fitted;
  if (!R) [R, K] = rigs(joints, 2);
  const size = a.size > 0 ? a.size : 1;
  S.set(c.v.object, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
  if (c.over) {
    c.fade = (c.clock() - c.at) / c.span;
    S.take(R.read(out, row)).blend(K, 1 - ease(0, 1, c.fade));
    S.put(R).write(out, row * W);
    return true;
  }
  if (c.rising) {
    c.rising = false;
    const seat = c.f.w.seat;
    S.take(K.read(out, row));
    const h = K.at[HIPS];
    K.root.x += S.u(seat.x) - h.x; K.root.y += S.u(seat.y + 0.1) - h.y; K.root.z += S.u(seat.z) - h.z;
    K.fk();
    const yaw = facing(K);
    for (let s = 0; s < 2; s++) {
      turned(o, sx(s) * 0.13, 0, -0.4, yaw);
      p.copy(h).add(o); p.y = S.u(c.f.w.floor) + K.rest[foot(s)].y;
      step(K, s, 1, p, yaw);
    }
    K.fk();
    c.into = body; c.fade = 0; c.span = 0.35;
  }
  const fading = c.into === body && (c.fade += c.dt / c.span) < 1;
  c.dt = 0;
  if (!fading) c.into = null;
  if (!c.driver && onSteps(c.f, c.x) <= 0.01) return fitted;
  S.take(R.read(out, row));
  const posed = legs(c, R);
  if (fading) {
    R.blend(K, 1 - ease(0, 1, c.fade));
    if (posed) { R.fk(); plant(c, R); R.fk(); }
  }
  else if (c.driver) { K.copy(R); c.seen = true; }
  if (!posed && !fading) return fitted;
  S.put(R).write(out, row * W);
  return true;
}
