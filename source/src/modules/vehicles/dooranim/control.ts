import { Vector3, type Object3D } from 'three';
import type { P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Car } from '../vehicle.ts';
import type { DoorGrip, DoorUse, SeatRef, VehicleDoor, VehicleDoors } from './api.ts';
import { rearOf } from '../entry-rear/doors.ts';
import { leadHands } from '../entry-hands/grip.ts';
import { layoutFor, seatIndex, standing, type DoorPlan, type Layout } from './layout.ts';

export const HOLD = 8, FAST = 6;
const ENTER = [0.04, 0.2, 0.66, 1], LEAVE = [0.2, 0.42, 0.86, 1.1], PLAIN = [0, 0.25, 0.7, 1];
const HURRIED = [0, 0.2, 0.75, 1];
const LEAST = 0.14;

export interface DoorHost { start(d: CarDoors): void; sound(v: Car, shut: boolean, id?: string): void;   room?(v: Car, d: DoorPlan): number }

const v3 = (p: P3) => new Vector3(p[0], p[1], p[2]);
const smooth = (k: number) => k * k * (3 - 2 * k);
const unit = (k: number) => Math.min(1, Math.max(0, k));

let keeper: DoorHost = { start() {}, sound() {} };
export const keepDoors = (host: DoorHost) => { keeper = host; };
export const doorsOf = (v: Car) => new CarDoors(v, keeper);

interface Grip { t: number; age: number; len: number; keys: number[]; over: boolean; body?: Object3D; progress?: () => number; quiet: boolean }

function keysFor(o: DoorUse, len: number): number[] {
  if (o.keys) return [...o.keys];
  const base = !o.clip ? PLAIN : o.entering === false ? LEAVE : ENTER, hurry = o.clip ? unit((1.3 - len) / 0.6) : 0;
  const k = base.map((b, i) => b + (HURRIED[i] - b) * (i < 2 || base === ENTER ? hurry : hurry * 0.5)), least = Math.min(0.3, LEAST / len);
  k[1] = Math.max(k[1], k[0] + least); k[3] = Math.max(k[3], k[2] + least * 1.3);
  return k;
}

class Leaf implements VehicleDoor {
  readonly id: string; readonly side: 'left' | 'right'; readonly row: number; readonly motion: 'swing' | 'slide';
  readonly seats; readonly seat: Vector3; readonly hinge: Vector3; readonly center: Vector3; readonly handle: Vector3; readonly outside: Vector3; readonly length: number;
  readonly plan: DoorPlan;
  open = 0; k = 0; want = 0; hold = 0; rate = 3.5; quiet = false; room = 1;
  grips: Grip[] = [];
  constructor(p: DoorPlan) {
    this.plan = p; this.id = p.id; this.side = p.side < 0 ? 'left' : 'right'; this.row = p.row; this.motion = p.slide ? 'slide' : 'swing';
    this.seats = p.seats; this.seat = v3(p.seat); this.length = p.z1 - p.z0;
    const x = p.side * p.x, mid = (p.z0 + p.z1) / 2, y = p.seat[1];
    this.hinge = new Vector3(p.hx, y + 0.2, p.hz);
    this.center = new Vector3(x, y, mid);
    this.handle = new Vector3(x, (p.cut?.belt ?? y + 0.48) - 0.12, p.slide ? p.z0 + 0.15 : p.z1 - 0.18);
    const [ox, oz] = standing(p);
    this.outside = new Vector3(ox, 0, oz);
    if (p.handle) this.handle.fromArray(p.handle);
  }
}

const attached = (o: Object3D) => { let q = o; while (q.parent) q = q.parent; return (q as { isScene?: boolean }).isScene === true; };

export class CarDoors implements VehicleDoors {
  private v: Car; private host: DoorHost;
  private model!: Model; private layout!: Layout; leaves: Leaf[] = [];
  active = false;
  flung = 0;

  constructor(v: Car, host: DoorHost) { this.v = v; this.host = host; this.sync(); }

  private sync() {
    if (this.model === this.v.model) return;
    const was = this.leaves;
    this.model = this.v.model; this.layout = layoutFor(this.model, this.v.kind);
    this.leaves = this.layout.doors.map((d) => {
      const l = new Leaf(d), o = was.find((q) => q.id === d.id);
      if (o) { l.k = o.k; l.open = o.open; l.want = o.want; l.hold = o.hold; l.rate = o.rate; l.quiet = o.quiet; l.grips = o.grips; l.room = o.room; }
      return l;
    });
  }
  get list(): readonly VehicleDoor[] { this.sync(); return this.leaves; }
  get busy() { return this.active; }
  get rear() { return rearOf(this.v); }

  private find(seat: SeatRef): Leaf | null {
    this.sync();
    if (!this.leaves.length) return null;
    if (seat && typeof seat === 'object') {
      if (!('world' in seat)) return this.at(seatIndex(this.layout, this.model, seat));
      const w = seat.world as { x?: number; z?: number; 0?: number; 1?: number }, dx = (w.x ?? w[0]!) - this.v.position.x, dz = (w.z ?? w[1]!) - this.v.position.z;
      const c = Math.cos(this.v.yaw), s = Math.sin(this.v.yaw);
      return this.at(seatIndex(this.layout, this.model, { x: dx * c - dz * s, z: dx * s + dz * c }));
    }
    return this.at(seatIndex(this.layout, this.model, seat));
  }
  private at(i: number) { return this.leaves[i] ?? null; }
  of(seat: SeatRef) { return this.find(seat); }
  near(x: number, z: number) { return this.find({ x, z }); }

  private usable() { return this.v.alive && Math.abs(this.v.speed || 0) < FAST; }
  private wake() { if (!this.active) { this.active = true; this.host.start(this); } }

  set(seat: SeatRef, open: number) {
    const d = this.find(seat);
    if (!d) return;
    const k = Number.isFinite(open) ? unit(open) : 0;
    if (k > 0 && !this.usable()) return;
    d.want = k; d.hold = HOLD; d.rate = 4; d.quiet = false;
    if (k > 0) this.wake();
  }

  fling(door: VehicleDoor, seconds: number) {
    const d = this.leaves.find((l) => l === door);
    if (!d) return;
    this.flung = seconds + 0.5; d.want = 1; d.hold = seconds; d.rate = 7; d.quiet = true; d.k = Math.max(d.k, 0.5);
    this.wake();
  }

  use(seat: SeatRef, o: DoorUse = {}): DoorGrip | null {
    const d = this.find(seat);
    if (!d || !this.usable()) return null;
    const len = Math.min(6, Math.max(0.5, o.seconds || 0.8)), t = o.skipped ?? 0;
    const g: Grip = { t, age: 0, len, keys: keysFor(o, len), over: false, body: o.body, progress: o.progress, quiet: o.sound === false };
    if (o.body) leadHands(this.v, d, g, o);
    d.grips.push(g); d.quiet = g.quiet;
    if (g.keys[0] <= t / len && !g.progress && !d.k) { d.k = 0.001; if (!g.quiet) this.host.sound(this.v, false, d.id); }
    this.wake();
    return { door: d, release: () => { g.over = true; } };
  }

  close() { for (const d of this.leaves) { d.want = 0; for (const g of d.grips) g.over = true; } }
  shut() {
    for (const d of this.leaves) { d.want = d.k = d.open = 0; d.grips.length = 0; }
    this.active = false; this.flung = 0;
    this.publish();
  }

  private publish() { if (this.v.doorOpen) { this.v.doorOpen.left = this.front('left'); this.v.doorOpen.right = this.front('right'); } }

  step(dt: number) {
    if (!this.v.alive) { this.shut(); return false; }
    this.sync();
    if (this.flung > 0 && ((this.flung -= dt) <= 0 || this.v.driver !== 'none')) { this.flung = 0; this.close(); }
    if (Math.abs(this.v.speed) >= FAST && !this.flung) this.close();
    const most = (this.layout.own ? 0.5 : 1) / LEAST;
    let any = false;
    for (const d of this.leaves) {
      if (d.want > 0 && (d.hold -= dt) < 0) d.want = 0;
      let goal = d.want, rate = Math.min(most, d.rate), live = d.want > 0;
      for (let i = d.grips.length - 1; i >= 0; i--) {
        const g = d.grips[i], [a, b, c, e] = g.keys;
        g.age += dt;
        const u = g.over ? NaN : g.progress ? g.progress() : (g.t += dt) / g.len;
        if (!(u <= 2) || g.age > 12 || (g.body && u < c && g.age > 0.05 && !attached(g.body))) {
          g.over = true; d.grips.splice(i, 1); d.rate = 4; rate = Math.max(rate, 4); continue;
        }
        if (u >= e) { d.grips.splice(i, 1); d.rate = Math.max(4, 1 / (g.len * (e - c))); rate = most; continue; }
        live = true;
        if (g.progress && u >= 1) { g.progress = undefined; g.t = u * g.len; }
        d.quiet = g.quiet; rate = most;
        goal = Math.max(goal, u < a ? 0 : u < b ? Math.max(0.001, (u - a) / (b - a)) : u < c ? 1 : 1 - (u - c) / (e - c));
      }
      if (goal !== d.k) {
        const was = d.k, by = dt * rate;
        d.k = goal > was ? Math.min(goal, was + by) : Math.max(goal, was - by);
        if (!d.open) d.room = this.host.room?.(this.v, d.plan) ?? 1;
        d.open = smooth(d.k) * d.room;
        if (!d.quiet && ((!was && d.k) || (was && !d.k))) this.host.sound(this.v, !d.k, d.id);
      }
      any ||= live || d.k > 0;
    }
    this.publish();
    return (this.active = any);
  }

  front(side: 'left' | 'right') { let k = 0; for (const d of this.leaves) if (d.side === side && !d.row) k = Math.max(k, d.open); return k; }
}
