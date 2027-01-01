import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

const CLOSE = 1.05;
const RINGS = [0.7, 0.85, 1];
const SIDES = 16;
const LEAST = 0.3, PACE = 2.2, LONGEST = 0.5;
const RISE = 0.2;
const OWN = 0.6, TALL = 0.62;
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const TORSO = new RAPIER.Ball(0.22);

const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

function barred(body: Body, from: V3, seat: V3) {
  const d = gap(from, seat);
  for (let t = OWN; t < d - 0.1; t += 0.1) {
    const k = t / d, x = seat.x + (from.x - seat.x) * k, z = seat.z + (from.z - seat.z) * k;
    const f = body.floorAt(x, from.y + 1.5, z, 1.5 - TALL, SOLID);
    if (f) return true;
  }
  return false;
}

function walkable(body: Body, a: V3, b: V3) {
  const d = gap(a, b), dir = { x: (b.x - a.x) / d, y: 0, z: (b.z - a.z) / d };
  for (const h of [0.5, 1.2]) if (body.sweep({ x: a.x, y: a.y + h, z: a.z }, dir, d, TORSO, SOLID | GROUP.ped) < d) return false;
  for (let t = 0.25; t < d; t += 0.25) {
    const f = body.floorAt(a.x + dir.x * t, a.y + 0.4, a.z + dir.z * t, 0.8);
    if (!f || Math.abs(f.y - a.y) > RISE) return false;
  }
  return true;
}

function standFor(body: Body, from: V3, seat: V3, yaw: number): V3 | null {
  const d = gap(from, seat);
  if (d <= CLOSE || d > 3) return null;
  const tries: { x: number; z: number; cost: number }[] = [];
  for (const r of RINGS) for (let i = 0; i < SIDES; i++) {
    const turn = wrapAngle((i / SIDES) * Math.PI * 2), [fx, fz] = yawForward(yaw + turn);
    const x = seat.x + fx * r, z = seat.z + fz * r, walk = Math.hypot(x - from.x, z - from.z);
    if (walk < LEAST || walk > d) continue;
    tries.push({ x, z, cost: walk + (r - RINGS[0]) * 1.5 + Math.abs(turn) * 0.2 });
  }
  tries.sort((a, b) => a.cost - b.cost);
  for (const { x, z } of tries) {
    const f = body.floorAt(x, from.y + 0.4, z, 0.8);
    if (!f || Math.abs(f.y - from.y) > RISE || f.ny < 0.9 || !body.free(x, f.y, z)) continue;
    const p = { x, y: f.y, z };
    if (!barred(body, p, seat) && body.clearLine({ x, y: f.y + 1.3, z }, { x: seat.x, y: f.y + 1.3, z: seat.z }) && walkable(body, from, p)) return p;
  }
  return null;
}

function riseYaw(seat: V3, yaw: number, at: V3) {
  if (gap(seat, at) < 0.25) return yaw;
  const off = wrapAngle(yawFromDir(at.x - seat.x, at.z - seat.z) - yaw);
  return Math.abs(off) < 1.2 ? yaw : wrapAngle(yaw + Math.sign(off) * Math.min(Math.abs(off) * 0.6, 1.6));
}

export interface Sitter {
  readonly body: Body;
  readonly position: V3;
  readonly yaw: number;
  move(p: V3, yaw: number): void;
  stride(pace: number): void;
}

export class SeatWalk {
  private who: Sitter;
  private seat: V3;
  private face: number;
  private from: V3;
  private to: V3;
  private yaw0: number;
  private head: number;
  private secs = 0;
  private t = 0;
  private at: V3;

  constructor(who: Sitter, seat: V3, yaw: number) {
    const p = who.position;
    this.who = who; this.seat = { x: seat.x, y: seat.y, z: seat.z }; this.face = yaw;
    this.from = { x: p.x, y: p.y, z: p.z }; this.at = { ...this.from };
    this.to = standFor(who.body, this.from, this.seat, yaw) ?? this.from;
    this.yaw0 = who.yaw; this.head = yawFromDir(this.to.x - p.x, this.to.z - p.z);
    if (this.to !== this.from) {
      const d = gap(this.from, this.to);
      this.secs = Math.min(LONGEST, Math.max(0.2, d / PACE));
      who.stride(d / this.secs);
    }
  }

  get walking() { return this.t < this.secs; }

  step(dt: number) {
    if (!this.walking) return false;
    const { from: a, to: b, at } = this;
    this.t = Math.min(this.secs, this.t + dt);
    const k = this.t / this.secs;
    at.x = a.x + (b.x - a.x) * k; at.y = a.y + (b.y - a.y) * k; at.z = a.z + (b.z - a.z) * k;
    this.who.move(at, this.yaw0 + wrapAngle(this.head - this.yaw0) * Math.min(1, this.t / 0.18));
    return !this.walking;
  }

  rise() {
    if (this.walking) { this.t = this.secs; return false; }
    const p = this.who.position;
    this.who.move({ x: p.x, y: p.y, z: p.z }, riseYaw(this.seat, this.face, p));
    return true;
  }
}
