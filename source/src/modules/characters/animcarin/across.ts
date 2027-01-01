import { keptWay } from '../../vehicles/carin/state.ts';
import { dropSlide, startSlide, type Climbing, type Slide } from '../../vehicles/entry-slide/slide.ts';
import type * as THREE from 'three/webgpu';
import type { Cabin, Vehicle } from '../../vehicles/api.ts';
import { coverMayWalk } from '../../vehicles/peaceful-cover/wheel.ts';

type P3 = { x: number; y: number; z: number };
type P2 = { x: number; z: number };

const FROM = 1, TO = 0.5;

const carried = new WeakMap<object, number>();

export const carriedAcross = (body: object) => carried.get(body) ?? 0;
export const stopAcross = (body: object) => { carried.delete(body); dropSlide(body); };

export interface WayOut {
  seat: P3;
  door: P3;
  follow?(at: P3, seated: number): void;
  slide?: Slide;
}

export function wayOut(cabin: Cabin | undefined, body: THREE.Object3D, seat: P3, door: P3, end: P2): WayOut {
  const d = cabin?.seats[0], side = Math.sign(door.x);
  if (!cabin || !d || d.yaw || Math.sign(end.x) !== -side || seat.x * side < 0.2) return { seat, door };
  const other = cabin.seats.find((s) => s.index > 0 && !s.rear && !s.yaw && s.at.x * side < -0.2 && Math.abs(s.at.z - d.at.z) < 0.4);
  if (other && (other.door?.own === false || other.side === (side < 0 ? 'left' : 'right'))) return { seat, door };
  const free = other && cabin.pick('companion');
  if (other && (!free || free.index > other.index)) return { seat, door };
  const by = other ? other.at.x - d.at.x : -2 * d.at.x;
  cabin.sit(body, d, { keep: true, mirror: side < 0 });
  return {
    seat: { x: seat.x + by, y: seat.y, z: seat.z },
    door: { x: -door.x, y: door.y, z: door.z },
    follow(at, seated) {
      const t = Math.min(1, Math.max(0, (FROM - seated) / (FROM - TO))), k = t * t * (3 - 2 * t);
      if (seated > 0) at.x -= by * (1 - k);
      carried.set(body, by * k);
    },
  };
}

export function wayIn(v: Vehicle, body: THREE.Object3D, seat: P3, door: P3): WayOut | null {
  if (!coverMayWalk(v)) return null;
  if (v.doors?.busy && !keptWay(v)?.across) return null;
  const w = wayOut(v.cabin, body, seat, door, { x: -door.x, z: 0 });
  if (!w.follow) return null;
  const by = w.seat.x - seat.x;
  carried.set(body, by);
  const d = v.cabin!.seats[0].at, slide = startSlide(v, body, d, by);
  w.slide = slide;
  w.follow = (at) => {
    const k = 1 - slide.k;
    at.x -= by * (1 - k);
    carried.set(body, by * k);
  };
  return w;
}

export const stepWay = (way: WayOut | null, s: Climbing, dt: number) => (way?.slide ? way.slide.step(s, dt) : s.update(dt));
