
import type { Object3D } from 'three/webgpu';
import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp } from '../camrig/math.ts';
import { BusSide, gap, lengthOf, type Ground, type P2 } from '../ncam/busway.ts';
import { bent, doorwayOf, type Doorway } from './bussteps.ts';
import { coverMayWalk } from '../../vehicles/peaceful-cover/wheel.ts';

export const CREEP = 3.2;
const FARTHEST = 20;
const APPROACH = 1.1;
export const TREAD = 3.4;
const JOG = 4.3, RUN = 8, RUSH = 9.5;
const HURRY = 1.7;
const ELBOW = 0.75;

type Bus = Vehicle & { rider?: { object: Object3D } | null; riderMine?: boolean };

export function offLine(r: readonly P2[], p: P2) {
  let best = Infinity;
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz;
    const t = l > 1e-9 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l, 0, 1) : 0;
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t));
  }
  return best;
}

export class AnySide extends BusSide {
  readonly doorway: Doorway;
  private folded: boolean;
  protected most: number;

  constructor(g: Ground, v: Vehicle, ctx?: Ctx, most = 36) {
    super(g, v);
    const w = (this.doorway = doorwayOf(ctx, v)), me = this as { door: number; floor: number };
    me.door = w.z; me.floor = w.floor;
    this.folded = bent(v); this.most = most;
  }

  override aisle(deep: number): P2[] {
    const w = this.doorway, top = { x: Math.min(0.5, w.top), z: this.door };
    return [top, { x: Math.min(0.12, top.x - 0.1), z: this.door + 0.45 }, { x: 0.08, z: this.door + deep }];
  }

  override way(a: P2, ya: number, b: P2, yb: number): P2[] | null {
    const fits = (r: P2[] | null) => (r && lengthOf(r) <= this.most ? r : null);
    if (a.x >= this.hw - 0.1) return fits(super.way(a, ya, b, yb));
    const ends = a.z > this.hl ? [1] : a.z < -this.hl ? [-1] : this.folded ? [-1] : Math.abs(a.z + this.hl) + (this.door + this.hl) <= Math.abs(this.hl - a.z) + (this.hl - this.door) ? [-1, 1] : [1, -1];
    for (const e of ends) {
      for (const m of [0.8, 0.6, 1.3]) {
        const z = e * (this.hl + m), l = { x: -this.hw - m, z }, r = { x: this.hw + m, z };
        const way = Math.abs(a.z) > this.hl ? [a, r, b] : [a, l, r, b];
        if (lengthOf(way) > this.most) continue;
        if (this.open(way, ya, yb)) return way;
      }
    }
    return fits(super.way(a, ya, b, yb));
  }

  private open(way: P2[], ya: number, yb: number) {
    let y = ya;
    for (let i = 1; i < way.length; i++) {
      const last = i === way.length - 1, q = way[i], n = last ? yb : this.ground(q, y);
      if (n === null || (!last && !this.room(q, n)) || !this.leg(way[i - 1], q, y, n)) return false;
      y = n;
    }
    return true;
  }

  private leg(a: P2, b: P2, ya: number, yb: number) {
    if (!this.clear(a, b, ya, yb)) return false;
    const l = gap(a, b), n = Math.ceil(l / 0.5);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      if (l * t < 0.35 || l * (1 - t) < 0.35) continue;
      if (!this.room({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, ya + (yb - ya) * t)) return false;
    }
    return true;
  }
}

export class DriverSide extends AnySide {
  other: P2 | null = null;

  constructor(g: Ground, v: Vehicle, ctx?: Ctx) { super(g, v, ctx, Math.max(FARTHEST, v.size.z + 8)); }

  override room(p: P2, y: number) { return (!this.other || gap(p, this.other) >= ELBOW) && super.room(p, y); }
  override clear(a: P2, b: P2, ya: number, yb = ya) {
    if (this.other && offLine([a, b], this.other) < Math.min(ELBOW, gap(a, this.other) - 0.01)) return false;
    return super.clear(a, b, ya, yb);
  }

  override aisle(): P2[] {
    const w = this.doorway, seat = w.seat, last = w.treads[w.treads.length - 1];
    const top = { x: Math.min(w.top, last.x - 0.3), z: this.door };
    if (w.cab) return [top, { x: 0.05, z: this.door - w.width / 2 + 0.1 }, { x: -0.05, z: Math.max(seat.z + 0.4, this.door - w.width / 2 - 0.15) }];
    const by = { x: Math.min(top.x - 0.2, seat.x + 0.5), z: clamp(seat.z + 0.05, this.door - 0.2, this.door + 0.25) };
    return [top, by];
  }

  aside(way: readonly P2[]): [number, number][] {
    const line = [...way, ...this.aisle()], out: [number, number][] = [];
    for (const [r, dz] of [[0.65, 1.3], [0.65, -1.3], [0.65, 2.2], [1.5, 1.3], [1.5, -1.3], [0.65, 3]]) {
      const p = { x: this.hw + r, z: this.door + dz };
      if (offLine(line, p) >= ELBOW + 0.25) out.push([p.x, p.z]);
    }
    return out;
  }
}

export interface DriverWay { side: DriverSide; outside: P2[]; inside: P2[]; low: number; end: V3; top: number }

const paceFor = (l: number) => (l < 1.5 ? TREAD : clamp(l / APPROACH, JOG, RUN));

function made(side: DriverSide, out: P2[], low: number, end: V3): DriverWay {
  const outside = side.rounded(out, low);
  return { side, outside, inside: side.aisle(), low, end: { x: end.x, y: end.y, z: end.z }, top: paceFor(lengthOf(outside)) };
}

export function wayIn(g: Ground, v: Vehicle, spot: V3, other?: V3 | null, ctx?: Ctx): DriverWay | null {
  if (!coverMayWalk(v)) return null;
  if (Math.abs(v.speed) > CREEP) return null;
  const side = new DriverSide(g, v, ctx), here = side.local(spot);
  if (side.off(here) < 0.1 || Math.abs(spot.y - side.y) > 1.5) return null;
  if (other) side.other = side.local(other);
  const step = side.step(), out = step && side.way(here, spot.y, step.at, step.y);
  return step && out ? made(side, out, step.y, spot) : null;
}

export function wayOut(g: Ground, v: Vehicle, spot: V3, stands: (p: V3) => boolean, other?: V3 | null, ctx?: Ctx): DriverWay | null {
  if (Math.abs(v.speed) > CREEP) return null;
  const side = new DriverSide(g, v, ctx);
  if (other) side.other = side.local(other);
  const step = side.step();
  if (!step) return null;
  const here = side.local(spot);
  if (here.x > side.hw && gap(here, step.at) < 0.4 && Math.abs(here.z - step.at.z) < 0.15 && Math.abs(spot.y - step.y) < 0.4 && side.clear(here, step.at, spot.y, step.y)) return made(side, [here, step.at], step.y, spot);
  for (const r of [0, 0.3, 0.6]) {
    const at = { x: step.at.x + r, z: step.at.z }, y = side.ground(at, step.y);
    if (y === null || Math.abs(y - step.y) > 0.4 || !side.room(at, y) || !side.clear(at, step.at, y, step.y)) continue;
    const end = side.world(at, y);
    if (stands(end)) return made(side, [at, step.at], step.y, end);
  }
  return null;
}

export function driverPace(top: number, near: number, hurried: boolean) {
  const want = TREAD + (top - TREAD) * near;
  return hurried ? Math.min(RUSH, want * HURRY) : want;
}

export class HeldSeat {
  private hid: Object3D | null = null;
  hide(v: Bus) {
    const r = v.riderMine ? v.rider?.object : null;
    this.hid = r?.visible ? r : null;
    if (this.hid) this.hid.visible = false;
  }
  show() { if (this.hid) this.hid.visible = true; this.hid = null; }
}

export const rounds = (s: BusSide, from: P2) => from.x < s.hw * 0.5;

export function roundView(s: BusSide, q: P2, tail = false) {
  const z = tail ? -q.z : q.z, a = clamp(Math.atan2(q.x, Math.max(0.3, 2.5 - s.hl - z)) * 1.1 + 0.3, -1.1, 1.3);
  return yawFromDir(-Math.sin(a), tail ? -Math.cos(a) : Math.cos(a));
}

export function offBody(s: BusSide, q: P2): P2 {
  const m = 1.1, dx = Math.abs(q.x) - s.hw, dz = Math.abs(q.z) - s.hl;
  const ox = clamp(m - dx, 0, m), oz = clamp(m - dz, 0, m);
  if (!ox || !oz) return q;
  const k = clamp(0.5 + (dz - dx) / 0.8, 0, 1);
  return { x: q.x + (Math.sign(q.x) || 1) * ox * (1 - k), z: q.z + Math.sign(q.z) * oz * k };
}
