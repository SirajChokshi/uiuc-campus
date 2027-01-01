import type { XZ } from '../../../core/data.ts';
import { SpatialHash } from '../../../core/geo.ts';
import { GROUP, groups, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PlantSpot } from '../../nature/api.ts';
import type { WorldService } from '../../world/api.ts';

export interface Chassis { bike: boolean; halfW: number; halfL: number }
export const BODY: Record<'car' | 'bike' | 'foot', Chassis> = {
  car: { bike: false, halfW: 1, halfL: 2.35 },
  bike: { bike: true, halfW: 0.4, halfL: 0.95 },
  foot: { bike: true, halfW: 0.35, halfL: 0.5 },
};
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const LOW = 0.4, HIGH = 1.8;
const BAND = HIGH - LOW;
const SOLID = GROUP.static | GROUP.prop;
const FLAT = /crossing|marking|manhole|drain|paint|decal/;

export const lane = (ch: Chassis) => ch.halfW + (ch.bike ? 0.2 : 0.25);
export const span = (ch: Chassis) => ch.halfW * 2;

export interface Open {
  blocked(x: number, z: number, yaw: number, halfW: number, halfL: number, y?: number): boolean;
}

export interface Foot { ax: number; az: number; bx: number; bz: number; r: number }

const segGap = (x: number, z: number, f: Foot) => {
  const dx = f.bx - f.ax, dz = f.bz - f.az, l = dx * dx + dz * dz, u = l ? clamp(((x - f.ax) * dx + (z - f.az) * dz) / l, 0, 1) : 0;
  return Math.hypot(f.ax + dx * u - x, f.az + dz * u - z) - f.r;
};

export class Feet {
  private hash = new SpatialHash<Foot>(16);
  private seen = new Set<number>();
  add(f: Foot) {
    const key = Math.round(f.ax * 8) * 1e5 + Math.round(f.az * 8) + (Math.round(f.r * 8) % 64 + 64 * (Math.round(f.bx - f.ax + (f.bz - f.az) * 3) & 15)) / 1024;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.hash.insert(f, { minX: Math.min(f.ax, f.bx) - f.r, maxX: Math.max(f.ax, f.bx) + f.r, minZ: Math.min(f.az, f.bz) - f.r, maxZ: Math.max(f.az, f.bz) + f.r });
  }
  near(x: number, z: number, r: number) { return this.hash.query(x, z, r).some((f) => segGap(x, z, f) < r); }
}

const MEMORY = new WeakMap<object, Feet>();
function memory(ctx: Ctx): Feet {
  let m = MEMORY.get(ctx);
  if (m) return m;
  MEMORY.set(ctx, (m = new Feet()));
  for (const p of ctx.data.props ?? []) {
    const tags = p.tags ?? {}, hedge = /hedge/.test(p.kind) || tags.barrier === 'hedge';
    if (!hedge && !/^(shrub|bush)$/.test(p.kind) && tags.natural !== 'shrub') continue;
    if (p.points?.length) for (let i = 1; i < p.points.length; i++) m.add({ ax: p.points[i - 1][0], az: p.points[i - 1][1], bx: p.points[i][0], bz: p.points[i][1], r: 0.7 });
    else if (p.at && hedge) m.add({ ax: p.at[0], az: p.at[1], bx: p.at[0], bz: p.at[1], r: clamp((p.radius || (p.height || 1.1) * 0.65), 0.3, 2.5) });
  }
  return m;
}

const turn = (yaw: number) => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const LEVEL = { x: 0, y: 0, z: 0, w: 1 };

export class Scenery implements Open {
  private ctx: Ctx;
  private ph: Physics;
  private mask: number;
  private flags: RAPIER.QueryFilterFlags;
  private boxes = new Map<number, RAPIER.Cuboid>();
  private discs = new Map<number, RAPIER.Cylinder>();
  private learned = new Set<number>();
  private beds = new Set<string>();
  level = NaN;

  constructor(ctx: Ctx, learn = true) {
    this.ctx = ctx; this.ph = ctx.physics;
    if (learn) memory(ctx);
    this.mask = groups(GROUP.all, SOLID);
    this.flags = this.ph.R.QueryFilterFlags.EXCLUDE_SENSORS | this.ph.R.QueryFilterFlags.EXCLUDE_DYNAMIC;
  }

  get feet(): Feet { return memory(this.ctx); }

  ground(x: number, z: number, y = this.level) {
    const g = this.ctx.services.world?.groundY(x, z, Number.isFinite(y) ? y : undefined);
    return g !== undefined && Number.isFinite(g) ? g : this.ctx.geo.height(x, z);
  }

  private box(hw: number, hl: number) {
    const a = Math.ceil(hw * 10 - 0.01), b = Math.ceil(hl * 10 - 0.01), k = a * 1000 + b;
    let s = this.boxes.get(k);
    if (!s) this.boxes.set(k, (s = new this.ph.R.Cuboid(a / 10, BAND / 2, b / 10)));
    return s;
  }

  hit(x: number, z: number, yaw: number, halfW: number, halfL: number, y = this.ground(x, z)) {
    return this.ph.world.intersectionWithShape({ x, y: y + LOW + BAND / 2, z }, turn(yaw), this.box(halfW, halfL), this.flags, this.mask);
  }

  blocked(x: number, z: number, yaw: number, halfW: number, halfL: number, y?: number): boolean {
    const ux = Math.cos(yaw), uz = -Math.sin(yaw), piece = 3;
    const n = Math.ceil(Math.max(halfW, halfL) / piece);
    if (n > 1) {
      const wide = halfW > halfL, half = (wide ? halfW : halfL) / n, dx = wide ? ux : uz, dz = wide ? uz : -ux;
      for (let i = 0; i < n; i++) {
        const o = (2 * i + 1 - n) * half;
        if (this.piece(x + dx * o, z + dz * o, yaw, wide ? half : halfW, wide ? halfL : half, y)) return true;
      }
      return false;
    }
    return this.piece(x, z, yaw, halfW, halfL, y);
  }

  private piece(x: number, z: number, yaw: number, halfW: number, halfL: number, y?: number) {
    if (this.hit(x, z, yaw, halfW, halfL, this.ground(x, z, y))) return true;
    const S = this.ctx.services, rx = Math.cos(yaw), rz = -Math.sin(yaw), reach = Math.hypot(halfW, halfL);
    const inside = (px: number, pz: number, r: number) => {
      const dx = px - x, dz = pz - z;
      const ex = Math.max(0, Math.abs(dx * rx + dz * rz) - halfW), ez = Math.max(0, Math.abs(dz * rx - dx * rz) - halfL);
      return ex * ex + ez * ez < r * r;
    };
    for (const t of S.nature?.treesNear(x, z, reach + 1) ?? []) if (inside(t.x, t.z, trunkOf(t))) return true;
    for (const p of S.world?.polesNear?.(x, z, reach + 0.5) ?? []) if (inside(p.x, p.z, 0.3)) return true;
    return false;
  }

  screened(ex: number, ez: number, f: Frame) {
    const N = this.ctx.services.nature, dx = f.x - ex, dz = f.z - ez, far = Math.hypot(dx, dz);
    if (!N || far < 1 || far > 250) return false;
    const ux = dx / far, uz = dz / far, rx = Math.cos(f.yaw), rz = -Math.sin(f.yaw), half = f.width / 2;
    const lands = (x: number, z: number) => {
      const wx = x - ex, wz = z - ez, den = wx * rz - wz * rx;
      if (Math.abs(den) < 1e-6) return Infinity;
      return (dx * wz - dz * wx) / den / half;
    };
    for (const t of N.treesNear((ex + f.x) / 2, (ez + f.z) / 2, far / 2 + half)) {
      const ahead = (t.x - ex) * ux + (t.z - ez) * uz;
      if (ahead < 3 || ahead > far - 1) continue;
      const u = Math.abs(lands(t.x, t.z)), v = Math.abs(lands(t.x - uz, t.z + ux) - lands(t.x, t.z));
      if (u < 0.75 || u - v * Math.min(3, (t.radius || 2) * 0.7) < 0.2) return true;
    }
    return false;
  }

  across(a: XZ, b: XZ, halfW: number, y?: number) {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(l / 4)), yaw = Math.atan2(-dx, -dz);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      if (this.blocked(a[0] + dx * u, a[1] + dz * u, yaw, halfW, Math.max(0.2, l / n / 2 + 0.1), y)) return true;
    }
    return false;
  }

  crowded(x: number, z: number, r: number) {
    const k = Math.ceil(r * 4);
    let d = this.discs.get(k);
    if (!d) this.discs.set(k, (d = new this.ph.R.Cylinder(BAND / 2, k / 4)));
    if (this.feet.near(x, z, r)) return true;
    return !!this.ph.world.intersectionWithShape({ x, y: this.ground(x, z) + LOW + BAND / 2, z }, LEVEL, d, this.flags, this.mask);
  }

  *learnBeds(x: number, z: number, r: number): Generator<void> {
    const N = this.ctx.services.nature;
    if (!N?.bedsOf) return;
    for (const b of this.ctx.geo.buildingsNear(x, z, r)) {
      if (this.beds.has(b.id)) continue;
      this.beds.add(b.id);
      for (const p of N.bedsOf(b) as readonly (PlantSpot & { kind?: string; hidden?: boolean })[]) {
        if (p.hidden || p.sy < 0.5 || (p.kind ? p.kind !== 'hedge' : p.sz < p.sx * 1.5)) continue;
        this.feet.add(footOf(p.x, p.z, Math.cos(p.yaw), -Math.sin(p.yaw), p.sx * 0.43, p.sz / 2));
      }
      yield;
    }
  }

  gather(x: number, z: number, r: number, y: number): Foot[] {
    const out: Foot[] = [], R = this.ph.R;
    this.ph.world.intersectionsWithShape({ x, y, z }, LEVEL, new R.Cuboid(r, 12, r), (c) => {
      if (c.parent()) return true;
      const kind = this.ph.tagOf(c)?.kind ?? '';
      const type = c.shapeType();
      if (type !== R.ShapeType.Cylinder && type !== R.ShapeType.Cuboid && type !== R.ShapeType.Ball && type !== R.ShapeType.Capsule) return true;
      const t = c.translation(), g = this.ground(t.x, t.z, y), q = c.rotation();
      let hh: number, f: Foot;
      if (type === R.ShapeType.Cuboid) {
        const e = c.halfExtents()!;
        if (Math.abs(q.x) + Math.abs(q.z) > 0.15 || Math.max(e.x, e.z) > 30 || Math.min(e.x, e.z) > 4) return true;
        hh = e.y; f = footOf(t.x, t.z, 1 - 2 * q.y * q.y, -2 * q.y * q.w, e.x, e.z);
      } else {
        const rad = c.radius();
        if (rad > 4) return true;
        hh = type === R.ShapeType.Ball ? rad : c.halfHeight();
        f = { ax: t.x, az: t.z, bx: t.x, bz: t.z, r: rad };
      }
      if (t.y + hh < g + LOW || t.y - hh > g + HIGH) return true;
      out.push(f);
      if (kind !== 'tree' && !this.learned.has(c.handle)) { this.learned.add(c.handle); this.feet.add(f); }
      return true;
    }, this.flags, this.mask);
    return out;
  }
}

export const trunkOf = (t: { trunk: number }) => Math.max(0.3, t.trunk || 0.3);
export const solidProp = (q: ReturnType<NonNullable<WorldService['propsNear']>>[number]) => !FLAT.test(q.kind) && (q.height === undefined || q.height >= 0.5);

function footOf(x: number, z: number, ux: number, uz: number, ex: number, ez: number): Foot {
  const long = ex >= ez, L = long ? ex : ez, W = Math.max(0.1, long ? ez : ex), dx = long ? ux : -uz, dz = long ? uz : ux, h = Math.max(0, L - W * 0.7);
  return { ax: x - dx * h, az: z - dz * h, bx: x + dx * h, bz: z + dz * h, r: W };
}

export interface Frame { x: number; z: number; yaw: number; width: number }
export const post = (width: number) => (width > 7.5 ? 0.9 : 0.45);
export const frameClear = (o: Open, f: Frame, depth: number, y?: number) => !o.blocked(f.x, f.z, f.yaw, f.width / 2 + post(f.width) / 2 + 0.15, depth, y);

function room(o: Open, x: number, z: number, yaw: number, side: number, most: number, depth: number, y?: number) {
  const rx = Math.cos(yaw) * side, rz = -Math.sin(yaw) * side;
  if (!o.blocked(x + (rx * most) / 2, z + (rz * most) / 2, yaw, most / 2, depth, y)) return most;
  let lo = 0, hi = most;
  while (hi - lo > 0.2) {
    const m = (lo + hi) / 2;
    if (o.blocked(x + (rx * m) / 2, z + (rz * m) / 2, yaw, m / 2, depth, y)) hi = m; else lo = m;
  }
  return lo;
}

export function fitFrame(o: Open, x: number, z: number, yaw: number, want: number, least: number, ch: Chassis, y?: number): Frame | null {
  const need = lane(ch), depth = ch.halfL, reach = want + 1;
  const left = room(o, x, z, yaw, -1, reach, depth, y) - 0.15, right = room(o, x, z, yaw, 1, reach, depth, y) - 0.15;
  for (let w = want; w >= least - 1e-6; w = w > least && w - 0.5 < least ? least : w - 0.5) {
    const p = post(w) / 2, half = w / 2;
    const lo = Math.max(need - half + p, -left + p + half), hi = Math.min(half - need - p, right - p - half);
    if (lo > hi) continue;
    const c = clamp(0, lo, hi);
    const f = { x: x + Math.cos(yaw) * c, z: z - Math.sin(yaw) * c, yaw, width: w };
    if (frameClear(o, f, depth, y)) return f;
  }
  return null;
}

export const leastGate = (ch: Chassis) => (ch.bike ? 3 : 5);
