import { fareSeat } from '../peaceful-cabby/booked.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { PlayerService } from '../../player/api.ts';
import { Climb, pathLength, roundCar, rounded, type P2, type P3 } from '../../player/interact/climb.ts';
import type { CabinSeat, DoorGrip, Vehicle } from '../../vehicles/api.ts';
import { bodyFor, heroOf } from '../../vehicles/occupant.ts';
import { keepSeats } from './hooks.ts';
import { pavedAround, toEdge, type Paved } from './kerb.ts';

type Walker = PlayerService & {
  body?: { free(x: number, y: number, z: number): boolean; floorAt(x: number, top: number, z: number, depth: number): { y: number } | null; clearLine(a: V3, b: V3, mask?: number): boolean };
  sidestep?(p: V3): void;
  mount?: unknown;
};

const CALM = 1.1;
const TROT = 4.5;
const FARTHEST = 16;
const CUT = 1.2;
const WALLS = GROUP.static | GROUP.vehicle | GROUP.prop;
const ASHORE = 7, ONTO = 0.9, STROLL = 1.6;

export const toLocal = (v: Vehicle, p: { x: number; z: number }): P2 => {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw), dx = p.x - v.position.x, dz = p.z - v.position.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
};
export const toWorld = (v: Vehicle, p: P2, y = 0, out: V3 = { x: 0, y: 0, z: 0 }): V3 => {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  out.x = v.position.x + p.x * c + p.z * s; out.y = v.position.y + y; out.z = v.position.z - p.x * s + p.z * c;
  return out;
};

interface Way { seat: CabinSeat; at: P3; door: P3; mirror: boolean; clip: number; ground: number; stand: V3; path: P2[] }

export class Passenger {
  private ctx: Ctx;
  readonly v: Vehicle;
  private seat: CabinSeat | null;
  private sitter: Character | null = null;
  private climb: Climb | null = null;
  private grip: DoorGrip | null = null;
  private shown = '';
  private slow = 1;
  private trot = 1;
  private out: V3 | null = null;
  private ashore: V3 | null = null;
  private free: () => void;

  constructor(ctx: Ctx, v: Vehicle) {
    this.ctx = ctx; this.v = v;
    this.free = keepSeats(v.cabin, this);
    this.seat = fareSeat(v.cabin, v.cabin?.claim(this, 'fare', { from: ctx.services.player.position }) ?? null, this);
  }

  private get P(): Walker { return this.ctx.services.player; }
  get climbing() { return !!this.climb; }

  private take(side: number) {
    const cabin = this.v.cabin;
    if (!cabin) return null;
    cabin.release(this);
    return (this.seat = fareSeat(cabin, cabin.claim(this, 'fare', { from: toWorld(this.v, { x: side * 3, z: 0 }) }), this));
  }

  private way(seat: CabinSeat | null, anim: Anim, from?: V3): Way | null {
    const C = this.ctx.services.characters, B = this.P.body, v = this.v, clip = C?.clipInfo?.(anim);
    if (!seat || !B || !clip?.door || Math.abs(clip.door.x) < 0.4 || seat.yaw || Math.abs(seat.at.x) < 0.2) return null;
    if (seat.door.own === false || seat.door.x * seat.at.x < 0) return null;
    const at = { x: seat.at.x, y: seat.at.y - (C.seatOffset?.('drive')?.y ?? 0.47), z: seat.at.z };
    const mirror = at.x * clip.door.x < 0, door = { x: mirror ? -clip.door.x : clip.door.x, y: 0, z: clip.door.z };
    const by = { x: at.x + door.x, z: at.z + door.z }, w = toWorld(v, by);
    const f = B.floorAt(w.x, v.position.y + 0.8, w.z, 1.6);
    if (!f || Math.abs(f.y - v.position.y) > 0.6 || !B.free(w.x, f.y, w.z)) return null;
    const ground = f.y - v.position.y, stand = { x: w.x, y: f.y, z: w.z };
    let path: P2[] = [by, by];
    if (from) {
      const up = (p: P2) => toWorld(v, p, ground + 1), clear = (r: P2[]) => r.every((p, i) => !i || B.clearLine(up(r[i - 1]), up(p), WALLS));
      const route = roundCar(toLocal(v, from), by, v.size.x / 2, v.size.z / 2).find(clear);
      if (!route || pathLength(route) > FARTHEST) return null;
      const bend = rounded(route);
      path = route.length > 2 && clear(bend) ? bend : route;
    }
    return { seat, at, door, mirror, clip: clip.duration, ground, stand, path };
  }

  private choose(anim: Anim, side: number, from?: V3) {
    const first = this.take(side), a = this.way(first, anim, from);
    if (a) return a;
    const other = this.take(-side), b = other && other.index !== first?.index ? this.way(other, anim, from) : null;
    if (!b) this.take(side);
    return b;
  }

  board() {
    const P = this.P, from = { x: P.position.x, y: P.position.y, z: P.position.z }, yaw = P.yaw;
    P.attach(this.v, 'ride');
    const w = this.choose('car_enter', toLocal(this.v, from).x < 0 ? -1 : 1, from);
    if (!w) { this.v.doors?.use(this.seat?.at ?? 'driver', { entering: true, seconds: 0.8 }); this.sit(); return; }
    const s = new Climb({ entering: true, seat: w.at, door: w.door, path: w.path, clip: w.clip, ground: w.ground, yaw: wrapAngle(yaw - this.v.yaw) });
    const len = pathLength(w.path), left = -s.progress;
    this.trot = left > 0 ? Math.min(1, (TROT * left) / Math.max(len, 0.1)) : 1;
    this.start(s, w);
  }

  leave(side: 1 | -1 = 1, kerb?: XZ) {
    this.drop();
    const v = this.v, paved = pavedAround(this.ctx, v.position.x, v.position.z);
    const w = this.choose('car_exit', side);
    if (!w) {
      this.v.doors?.use(this.seat?.at ?? 'driver', { entering: false, seconds: 0.8 });
      const at = this.beside(side);
      this.ashore = at && this.footing(paved, at, side, kerb);
      this.step(at);
      return;
    }
    const out = w.stand, way = toLocal(v, out).x < 0 ? -1 : 1;
    this.ashore = this.footing(paved, out, way, way === side ? kerb : undefined);
    const ch = this.P.character;
    const s = new Climb({ entering: false, seat: w.at, door: w.door, path: w.path, clip: w.clip, ground: w.ground });
    this.out = w.stand; this.trot = 1;
    ch.play('drive'); ch.update(CUT); ch.play('car_exit');
    this.start(s, w);
    this.shown = 'door';
  }

  private ground(x: number, z: number): V3 | null {
    const B = this.P.body, y = this.v.position.y, f = B?.floorAt(x, y + 0.8, z, 1.6);
    return B && f && Math.abs(f.y - y) < 0.6 && B.free(x, f.y, z) ? { x, y: f.y, z } : null;
  }

  private beside(side: number): V3 | null {
    const v = this.v, z = this.seat?.at.z ?? 0.5;
    for (const dz of [0, -1, 1]) {
      const q = toWorld(v, { x: side * (v.size.x / 2 + 0.6), z: z + dz }), at = this.ground(q.x, q.z);
      if (at) return at;
    }
    return null;
  }

  private footing(paved: Paved, at: V3, side: number, kerb?: XZ): V3 | null {
    const B = this.P.body;
    if (!B || !paved(at.x, at.z)) return null;
    const rx = Math.cos(this.v.yaw) * side, rz = -Math.sin(this.v.yaw) * side, fx = rz * side, fz = -rx * side;
    const edge = toEdge(paved, at.x, at.z, rx, rz, ASHORE);
    const tries: XZ[] = [];
    if (edge <= ASHORE) for (const along of [0, 1.5, -1.5, 3, -3]) for (const more of [ONTO, ONTO + 0.8]) {
      const d = Math.max(edge + more, 1.6);
      tries.push([at.x + rx * d + fx * along, at.z + rz * d + fz * along]);
    }
    if (kerb && Math.hypot(kerb[0] - at.x, kerb[1] - at.z) <= ASHORE) tries.push(kerb);
    const up = (q: V3) => ({ x: q.x, y: q.y + 1, z: q.z });
    for (const [x, z] of tries) {
      if (paved(x, z) || Math.hypot(x - at.x, z - at.z) < 1.5) continue;
      const q = this.ground(x, z);
      if (q && B.clearLine(up(at), up(q), WALLS) && !this.ctx.geo.buildingAt?.(x, z)) return q;
    }
    return null;
  }

  private start(s: Climb, w: Way) {
    const ch = this.P.character;
    this.climb = s; this.shown = '';
    this.slow = Math.min(1, s.length / CALM);
    this.v.cabin!.sit(ch.object, w.seat, { keep: true, mirror: w.mirror });
    this.grip = this.v.doors?.use(w.seat.at, { entering: s.entering, seconds: s.whole / this.slow, clip: true, sound: true,
      progress: () => (this.climb !== s ? 1 : s.entering && s.progress > -0.15 ? Math.max(s.progress, 0.05) : s.progress) }) ?? null;
    this.pose(s);
  }

  private pose(s: Climb) {
    const ch = this.P.character, o = ch.object, a = s.at;
    toWorld(this.v, a, a.y, o.position);
    o.rotation.set(0, this.v.yaw + a.yaw, 0);
    o.visible = true;
    ch.steer?.(null);
    if (s.anim === 'walk') { const pace = Math.max(1.2, s.pace * this.trot); ch.play(pace > 2.4 ? 'run' : 'walk', pace); }
    else if (s.anim !== this.shown) ch.play(s.anim === 'door' ? (s.entering ? 'car_enter' : 'car_exit') : 'idle');
    this.shown = s.anim;
  }

  update(dt: number) {
    const s = this.climb;
    if (s) {
      const I = this.ctx.input, hurry = !s.entering && (Math.abs(I.axis('back', 'forward')) > 0.1 || Math.abs(I.axis('left', 'right')) > 0.1);
      const k = s.phase === 'walk' ? this.trot : s.phase === 'clip' ? this.slow * (hurry ? 1.8 : 1) : 1;
      if (s.update(dt * k)) { this.pose(s); this.P.character.update(s.step); return true; }
      this.climb = null; this.grip = null;
      if (!s.entering) { this.step(this.out); return false; }
      this.sit();
    }
    const b = this.sitter;
    if (b) {
      const now = this.v.cabin?.claim(this);
      if (now && now !== this.seat) { this.seat = now; this.v.cabin!.sit(b.object, now, { who: this }); }
      b.update(dt);
      b.object.visible = this.ctx.camera.position.distanceTo(this.v.position) > 1.6;
    }
    return this.P.vehicle === this.v;
  }

  private sit() {
    const C = this.ctx.services.characters, cabin = this.v.cabin;
    this.P.character.object.visible = false;
    if (!C || !cabin || !this.seat) return;
    this.sitter = bodyFor(C, heroOf(C, this.ctx.config.seed, this.P.character, false));
    this.sitter.object.userData.actor = true;
    cabin.sit(this.sitter.object, this.seat, { who: this });
    this.sitter.play('drive', 0); this.sitter.update(CUT);
  }

  private drop() { this.sitter?.object.removeFromParent(); this.sitter?.dispose(); this.sitter = null; }

  step(at: V3 | null = null) {
    const P = this.P, ch = P.character, ashore = this.ashore;
    this.ashore = null;
    if (this.climb) { this.grip?.release(); ch.play('idle'); ch.update(CUT); }
    this.climb = null; this.grip = null;
    this.end();
    if (P.vehicle !== this.v) return;
    P.attach(null);
    if (at && P.sidestep) {
      if ('mount' in P) P.mount = null;
      P.sidestep(at);
      ch.object.position.set(at.x, at.y, at.z); ch.object.rotation.set(0, this.v.yaw, 0);
      if (ashore && P.arrive) {
        P.sidestep(ashore);
        const walked = P.arrive({ x: at.x, z: at.z }, STROLL);
        if (Math.abs(walked - Math.hypot(ashore.x - at.x, ashore.z - at.z)) > 0.4) P.sidestep(at);
        ch.object.position.set(P.position.x, P.position.y, P.position.z);
      }
    }
  }

  end() {
    this.drop();
    if (this.climb) { this.grip?.release(); this.climb = null; this.grip = null; this.P.character.play('idle'); this.P.character.update(CUT); }
    this.v.cabin?.release(this);
    this.free();
  }
}
