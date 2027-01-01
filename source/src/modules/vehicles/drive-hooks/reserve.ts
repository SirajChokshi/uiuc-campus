import { Frustum, Matrix4, Sphere } from 'three';
import type { Ctx } from '../../../core/types.ts';
import type { VehicleKind } from '../api.ts';
import type { Release, WorldArea } from './api.ts';
import { Area, hold } from './area.ts';

interface Spot { x: number; z: number; yaw: number; kind: VehicleKind }
interface Parked { position: { x: number; y: number; z: number }; yaw: number; kind: VehicleKind; owner: string; driver: string; used?: boolean; chassis?: unknown }

export interface Lot<C extends Parked> {
  parked: () => Iterable<C>;
  kept: (v: C) => boolean;
  remove: (v: C) => void;
  restream: () => void;
  seen: (x: number, y: number, z: number) => boolean;
  ground: (x: number, z: number) => number;
  radius: number;
}

const LAG = 15;
const lots = new WeakMap<object, Reserves<Parked>>();

export function covers(a: Area, x: number, z: number, yaw: number, kind: VehicleKind) {
  const small = kind === 'bike' || kind === 'scooter', long = kind === 'bus' || kind === 'truck';
  const hw = small ? 0.35 : long ? 1.3 : 1, hl = small ? 0.9 : long ? 6 : 2.4;
  if (!a.has(x, z, hl)) return false;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), n = long ? 4 : 2;
  for (let i = 0; i <= n; i++) {
    const t = (hl - hw) * ((2 * i) / n - 1);
    if (a.has(x + fx * t, z + fz * t, hw)) return true;
  }
  return false;
}

export class Reserves<C extends Parked> {
  private lot: Lot<C>;
  private areas: Area[] = [];
  private freed: Area[] = [];
  private waiting: Spot[] = [];
  private owed: Spot[] = [];
  private at: { x: number; z: number } | null = null;

  constructor(fleet: object, lot: Lot<C>) { this.lot = lot; lots.set(fleet, this as unknown as Reserves<Parked>); }

  get idle() { return !this.areas.length && !this.freed.length; }

  reserve(area: WorldArea): Release {
    const a = new Area(area);
    const off = hold(this.areas, a, () => { this.freed.push(a); this.lot.restream(); });
    this.sweep();
    return off;
  }

  bars(s: Spot) {
    for (const a of this.areas) if (covers(a, s.x, s.z, s.yaw, s.kind)) return true;
    for (const a of this.freed) if (covers(a, s.x, s.z, s.yaw, s.kind) && this.lot.seen(s.x, this.lot.ground(s.x, s.z), s.z)) { this.waiting.push(s); return true; }
    return false;
  }

  private sweep() {
    if (!this.areas.length) return;
    for (const v of [...this.lot.parked()]) {
      if (v.owner !== 'vehicles' || v.driver !== 'none' || v.used || v.chassis) continue;
      const { x, y, z } = v.position;
      if (this.areas.some((a) => covers(a, x, z, v.yaw, v.kind)) && !this.lot.kept(v) && !this.lot.seen(x, y, z)) this.lot.remove(v);
    }
  }

  tick() {
    if (this.idle) return;
    this.sweep();
    if (this.waiting.some((s) => !this.lot.seen(s.x, this.lot.ground(s.x, s.z), s.z))) this.lot.restream();
  }

  begin() { this.waiting = []; this.owed = []; }
  owe(s: Spot) { this.owed.push(s); }
  done(x: number, z: number) {
    this.at = { x, z };
    if (this.freed.length && !this.waiting.length) this.freed = [];
  }

  ready(x: number, z: number, r = 30) {
    const at = this.at;
    if (!at || Math.hypot(x - at.x, z - at.z) + r > this.lot.radius + LAG) return false;
    return !this.owed.some((s) => Math.hypot(s.x - x, s.z - z) <= r);
  }
}

export const reserved = (fleet: object, s: Spot) => { const R = lots.get(fleet); return !!R && !R.idle && R.bars(s); };

export function sight(ctx: Ctx, far: number) {
  const view = new Frustum(), m = new Matrix4(), ball = new Sphere();
  return (x: number, y: number, z: number) => {
    const c = ctx.camera, d = Math.hypot(x - c.position.x, z - c.position.z);
    if (d > far + 40) return false;
    if (d < 8) return true;
    view.setFromProjectionMatrix(m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
    ball.center.set(x, y + 1, z); ball.radius = 5 + d * 0.05;
    return view.intersectsSphere(ball);
  };
}
