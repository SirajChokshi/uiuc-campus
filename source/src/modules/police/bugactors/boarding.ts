import type { XZ } from '../../../core/data.ts';
import type { Anim, Character, CharactersService } from '../../characters/api.ts';
import type { CabinSeat, Vehicle } from '../../vehicles/api.ts';
import { clamp, dist } from '../nav.ts';

export interface Cruiser { v: Vehicle; crew: number; mode: string; age: number; idle: number; d: { x: number; z: number; speed: number; hl: number } }
export interface Crewman { position: { x: number; y: number; z: number }; yaw: number; state: string; ch: Character; car: Cruiser | null; path: unknown; repath: number; speed: number; age: number; anim: string; stuck: number; anchor: XZ; anchorT: number; timer: number }
export interface Depot {
  chars(): CharactersService | undefined;
  eye(): { x: number; z: number };
  free(x: number, z: number): boolean;
  ground(x: number, z: number, y: number): number;
  anim(c: Crewman, a: Anim, speed?: number): void;
  seat(c: Crewman): void;
  sound(name: 'car_door' | 'car_door_open', v: Vehicle): void;
}

interface Door { seat: CabinSeat; x: number; y: number; z: number; dx: number; dz: number; flip: boolean; seconds: number }
interface Move { car: Cruiser; door: Door; way: XZ[]; t: number; len: number; rate: number; tell: ((t: number) => void) | null; walked: number; ox: number; oz: number }

export const IN = 0.9;
const SEEN = 40, CUT = 1.2;
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function toWorld(v: Pick<Vehicle, 'yaw' | 'position'>, x: number, z: number): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return [v.position.x + x * c + z * s, v.position.z - x * s + z * c];
}
export function toLocal(v: Pick<Vehicle, 'yaw' | 'position'>, x: number, z: number): XZ {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = x - v.position.x, dz = z - v.position.z;
  return [dx * c - dz * s, dx * s + dz * c];
}

export function roundBody(a: XZ, b: XZ, hw: number, hl: number): XZ[] {
  const W = hw + 0.45, L = hl + 0.45;
  const cuts = (p: XZ, q: XZ) => {
    for (let i = 1; i < 12; i++) { const x = p[0] + ((q[0] - p[0]) * i) / 12, z = p[1] + ((q[1] - p[1]) * i) / 12; if (Math.abs(x) < hw + 0.2 && Math.abs(z) < hl + 0.2) return true; }
    return false;
  };
  if (!cuts(a, b)) return [b];
  const sa = Math.sign(a[0]) || 1, sb = Math.sign(b[0]) || 1;
  let best: XZ[] = [b], bl = Infinity;
  for (const e of [-1, 1]) {
    const pts: XZ[] = [];
    if (Math.abs(a[1]) < hl) pts.push([sa * W, e * L]);
    if (Math.sign(a[0]) !== sb || Math.abs(a[1]) >= hl) pts.push([sb * W, e * L]);
    pts.push(b);
    let l = 0, p = a;
    for (const q of pts) { l += dist(p[0], p[1], q[0], q[1]); p = q; }
    if (l < bl) { bl = l; best = pts; }
  }
  return best;
}

export class Boarding {
  private D: Depot;
  private moves = new Map<Crewman, Move>();
  private shun = new WeakMap<Crewman, Cruiser>();
  readonly tally = { in: 0 };
  constructor(D: Depot) { this.D = D; }

  private door(v: Vehicle, index: number): Door | null {
    const C = this.D.chars(), cabin = v.cabin, info = C?.clipInfo?.('car_enter'), off = C?.seatOffset?.('drive');
    if (!cabin || !info?.door || !off || !(info.duration > 0) || v.size.z >= 7 || Math.abs(v.speed) > 3) return null;
    const e = this.D.eye();
    if (dist(e.x, e.z, v.position.x, v.position.z) > SEEN) return null;
    const q = v.object.quaternion;
    if (1 - 2 * (q.x * q.x + q.z * q.z) < 0.9) return null;
    const seat = cabin.seats[index];
    if (!seat || seat.yaw || Math.abs(seat.at.x) < 0.2 || (seat.door as { own?: boolean }).own === false || Math.abs(seat.door.z - seat.at.z) > 0.6) return null;
    const x = seat.at.x - off.x, y = seat.at.y - off.y, z = seat.at.z - off.z;
    if (y > 0.5 || y < -0.25) return null;
    const flip = Math.sign(info.door.x) !== Math.sign(x), dx = x + (flip ? -info.door.x : info.door.x), dz = z + info.door.z;
    const [wx, wz] = toWorld(v, dx, dz);
    if (!this.D.free(wx, wz)) return null;
    return { seat, x, y, z, dx, dz, flip, seconds: info.duration };
  }

  private begin(c: Crewman, m: Move) {
    const v = m.car.v, ch = c.ch, d = m.door;
    m.len = Math.min(d.seconds, IN); m.rate = d.seconds / m.len; m.t = 0;
    v.cabin!.sit(ch.object, d.seat, { keep: true, mirror: d.flip });
    ch.oneShot?.(null);
    ch.play('car_enter', 0); ch.update(CUT);
    m.tell = v.cabin!.board(d.seat, false, m.len, { body: ch.object });
    this.D.sound('car_door_open', v);
    c.anim = ''; c.speed = 0;
    this.pose(c, m);
  }

  private swing(m: Move, k: number) {
    const v = m.car.v as Vehicle & { doors?: unknown };
    if (typeof v.doors === 'object' || !v.doorOpen || m.door.seat.rear) return;
    (v.doorOpen as Record<string, number>)[m.door.seat.side] = k;
    if (m.door.seat.side === 'left' && v.driverDoor !== undefined) v.driverDoor = k;
  }

  private pose(c: Crewman, m: Move) {
    const b = c.ch.object, v = m.car.v, d = m.door, u = clamp(m.t / m.len, 0, 1);
    const [x, z] = toWorld(v, d.x, d.z), low = v.position.y + d.y, keep = 1 - ease(u / 0.3);
    b.position.set(x + m.ox * keep, c.position.y + (low - c.position.y) * ease((u - 0.3) / 0.35), z + m.oz * keep);
    b.rotation.set(0, v.yaw, 0);
    this.swing(m, ease(Math.min(m.t, m.len + 0.1 - m.t) / 0.22));
  }

  private stop(c: Crewman, m: Move) {
    this.moves.delete(c);
    if (!m.tell) return;
    m.tell(m.len); this.swing(m, 0);
    const o = c.position;
    c.ch.play('idle', 0); c.ch.update(CUT);
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.set(0, c.yaw, 0);
    c.anim = '';
  }

  private come(c: Crewman) {
    const car = c.car, o = c.position;
    if (c.state !== 'return' || !car || this.shun.get(c) === car || dist(o.x, o.z, car.d.x, car.d.z) > car.d.hl + 2.5) return null;
    let index = car.crew;
    for (const m of this.moves.values()) if (m.car === car) index++;
    const v = car.v, door = this.door(v, index);
    if (!door || Math.abs(o.y - v.position.y) > 0.8) return null;
    const way = roundBody(toLocal(v, o.x, o.z), [door.dx, door.dz], v.size.x / 2, v.size.z / 2);
    if (way.some((p) => !this.D.free(...toWorld(v, p[0], p[1])))) { this.shun.set(c, car); return null; }
    const m: Move = { car, door, way, t: 0, len: 0, rate: 1, tell: null, walked: 0, ox: 0, oz: 0 };
    this.moves.set(c, m);
    return m;
  }

  move(c: Crewman, dt: number) {
    const m = (this.moves.size ? this.moves.get(c) : undefined) ?? this.come(c);
    if (!m) {
      const car = c.car;
      if (car && !car.crew && c.state === 'return' && car.mode === 'patrol' && car.age < 20) car.v.unoccupied = true;
      return false;
    }
    const car = m.car, v = car.v, o = c.position, ch = c.ch;
    const gone = c.car !== car || !v.object.parent || Math.abs(v.speed) > 4 || c.state === 'down' || c.state !== 'return';
    if (gone) { this.stop(c, m); return false; }
    c.age += dt; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0;
    car.idle = Math.min(car.idle, 6);
    if (car.mode !== 'parked') car.age = Math.min(car.age, 18);
    if (!car.crew) v.unoccupied = true;
    if (m.tell) {
      m.t += dt;
      if (m.t < m.len) { m.tell(m.t); this.pose(c, m); ch.update(dt * m.rate); return true; }
      m.tell(m.len); this.swing(m, 0); this.moves.delete(c); this.tally.in++;
      this.D.sound('car_door', v);
      this.D.seat(c);
      if (car.crew) v.unoccupied = false;
      return true;
    }
    if ((m.walked += dt) > 4) { this.shun.set(c, car); this.moves.delete(c); c.path = null; c.repath = 0; return false; }
    c.timer -= dt; c.path = null;
    const [tx, tz] = toWorld(v, m.way[0][0], m.way[0][1]), l = dist(o.x, o.z, tx, tz), last = m.way.length === 1;
    if (l > 0.08) {
      c.speed = Math.min(4.5, Math.max(c.speed, 2) + dt * 10, last ? 1.5 + l * 3 : 9);
      const s = Math.min(l, c.speed * dt);
      o.x += ((tx - o.x) / l) * s; o.z += ((tz - o.z) / l) * s; o.y = this.D.ground(o.x, o.z, o.y);
      c.yaw += clamp(wrap(Math.atan2(-(tx - o.x), -(tz - o.z)) - c.yaw), -10 * dt, 10 * dt);
      this.D.anim(c, c.speed > 2.6 ? 'run' : 'walk', c.speed);
    } else if (!last) m.way.shift();
    else {
      const a = wrap(v.yaw - c.yaw);
      c.speed = 0;
      if (Math.abs(a) < 0.5) { m.ox = o.x - tx; m.oz = o.z - tz; c.yaw = v.yaw; this.begin(c, m); return true; }
      c.yaw += clamp(a, -12 * dt, 12 * dt);
      this.D.anim(c, 'idle');
    }
    ch.object.position.set(o.x, o.y, o.z); ch.object.rotation.y = c.yaw; ch.update(dt);
    return true;
  }

  drop(c: Crewman) { const m = this.moves.get(c); if (m) { this.moves.delete(c); if (m.tell) { m.tell(m.len); this.swing(m, 0); } } }
}
