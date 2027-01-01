import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Character } from '../../characters/api.ts';
import type { WayOut } from '../../characters/animcarin/across.ts';
import type { Vehicle } from '../api.ts';
import { manned } from '../bugseat/shaken.ts';
import type { WayIn } from '../carin/api.ts';
import type { Model } from '../model.ts';
import { offStep, standTrue } from '../entry-cover/stepoff.ts';
import { frame } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

type P2 = { x: number; z: number };
type P3 = { x: number; y: number; z: number };

export type Small = 'cart' | 'plow';

export function smallOf(m: Model | undefined): Small | null {
  if (!m?.doorNotes) return null;
  if (m.doorNotes.open) return 'cart';
  return m.spec.name === 'Sidewalk plow' ? 'plow' : null;
}
export const smallKind = (v: Vehicle) => (v.kind === 'hatchback' ? smallOf((v as Car).model) : null);

const OFF = 0.34;
const CLEAR = 0.28;

export function otherDoor(v: Vehicle, body: Object3D, seat: P3, door: P3, end?: P2): WayOut | null {
  if (smallKind(v) !== 'plow') return null;
  const cabin = v.cabin, d = cabin?.seats[0], side = -Math.sign(door.x);
  if (!cabin || !d || d.yaw || Math.abs(d.at.x) >= 0.2 || (end && Math.sign(end.x) !== side)) return null;
  if (!v.doorHinged?.[side < 0 ? 'left' : 'right']) return null;
  cabin.sit(body, d, { keep: true, mirror: side > 0 });
  return { seat, door: { x: -door.x, y: door.y, z: door.z } };
}

export function nearSide(v: Vehicle, from: V3): WayIn | null {
  if (!smallKind(v)) return null;
  const car = v as Car, [x, z] = frame(car, from.x, from.z), d = v.cabin?.seats[0];
  if (!d || Math.abs(v.speed) > 1.5 || (!v.unoccupied && manned(car))) return null;
  const far = d.at.x > 0.2 ? -1 : 1, off = x * far - v.size.x / 2;
  return off > -0.1 && off < 1.6 && Math.abs(z) < v.size.z / 2 ? { side: far, across: true } : null;
}

export function standBy(v: Vehicle, seat: P2, d: P2, free: (r: P2) => boolean): P2 | null {
  const kind = smallKind(v);
  if (!kind) return null;
  const side = Math.sign(d.x), x = side * (v.size.x / 2 + OFF);
  let z = seat.z - 0.1;
  if (kind === 'plow') {
    const hinge = (v as Car).model.doorNotes!.hinges[side < 0 ? 'fl' : 'fr']?.at[2] ?? seat.z - 0.75;
    const need = seat.z + 0.4 - hinge + CLEAR, out = Math.abs(x) - v.size.x / 2 + 0.25;
    z = hinge + Math.sqrt(Math.max(0, need * need - out * out));
  }
  const r = { x: x - seat.x - d.x, z: z - seat.z - d.z };
  return free(r) ? r : null;
}

interface Climbing { readonly entering: boolean; readonly seated: number; readonly side: number; readonly outside: P3; readonly seat: P3; readonly phase: string; readonly at: P3 & { yaw: number }; readonly body: P3; hurry: boolean; gain(): number }
export interface Aboard { v: Car; kind: Small; s: Climbing }
let now: Aboard | null = null;

export const smallStep = (v: Vehicle, s: Climbing, dt: number) => (!s.entering && smallKind(v) ? offStep(s, dt) : dt);

export function followSmall(v: Vehicle, s: Climbing, ch: Character) {
  if (now?.s !== s) {
    const kind = smallKind(v);
    now = kind ? { v: v as Car, kind, s } : null;
    if (kind) standTrue(s, () => Math.min(1, Math.max(0, (s.seated - 0.14) / 0.64)));
  }
  if (!now) return;
  if (s.phase === 'clip') Object.assign(s.at, { x: s.seat.x, y: s.seat.y, z: s.seat.z, yaw: 0 });
  else if (s.phase === 'settle') {
    Object.assign(s.at, { x: s.outside.x, y: s.outside.y, z: s.outside.z });
    if (!settled.has(s)) { settled.add(s); ch.play('idle'); ch.update(1.2); }
  }
}
const settled = new WeakSet<object>();
export const smallBackOut = (v: Vehicle) => (now && now.v === v && now.kind === 'plow' && now.s.entering && now.s.phase === 'clip' && now.s.side > 0 ? now.s.side : 0);
export const dropSmall = () => { now = null; };
export const aboard = () => now;
