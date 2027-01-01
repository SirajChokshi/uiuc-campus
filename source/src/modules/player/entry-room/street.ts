import type { RAPIER, RayHit, V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Prop } from '../../propphys/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ground } from '../melee/footing.ts';

const GROUND = 1, STATIC = 2, CARS = 8, PROPS = 32, SOLID = STATIC | CARS | PROPS;
const DOWN = { x: 0, y: -1, z: 0 };
const CARS_OK = /^(sedan|hatchback|suv|pickup|sports|taxi|police)$/;
const LOOSE = /^(bin|cone|chair|box|crate|board|bags|table|barrier)$/;
const HEAVIEST = 35;
const SEATS = /bench|seat|planter|ledge/;

export type Met = 'hood' | 'door' | 'wall' | 'bench' | 'curb' | 'bin';
export interface Thing {
  kind: Met;
  gap: number;
  top: number;
  nx: number; nz: number;
  car?: Vehicle;
  prop?: Prop;
}

type Cast = (o: V3, d: V3, len: number, mask: number) => Pick<RayHit, 'dist' | 'point' | 'normal'> & { collider?: RAPIER.Collider; tag?: RayHit['tag'] } | null;

export class Street {
  private ctx: Ctx;
  private G: Ground;
  private cast: Cast | null;
  private o = { x: 0, y: 0, z: 0 }; private d = { x: 0, y: 0, z: 0 };
  constructor(ctx: Ctx, G: Ground) {
    this.ctx = ctx; this.G = G;
    const ph = ctx.physics;
    this.cast = ph?.raycast ? (o, d, len, mask) => ph.raycast(o, d, len, mask) : null;
  }
  get live() { return !!this.cast; }

  private ray(x: number, y: number, z: number, dx: number, dz: number, len: number, mask = SOLID) {
    const o = this.o, d = this.d;
    o.x = x; o.y = y; o.z = z; d.x = dx; d.z = dz;
    return this.cast!(o, d, len, mask);
  }
  private below(x: number, y: number, z: number, len: number, mask: number) {
    const o = this.o; o.x = x; o.y = y; o.z = z;
    return this.cast!(o, DOWN, len, mask);
  }

  ahead(p: V3, dx: number, dz: number, len: number, curbs = true): Thing | null {
    if (!this.cast || !(len > 0) || !(Math.abs(Math.hypot(dx, dz) - 1) < 0.01)) return null;
    let hit = this.ray(p.x, p.y + 0.7, p.z, dx, dz, len), up = 0.7;
    if (!hit) { hit = this.ray(p.x, p.y + 0.35, p.z, dx, dz, len); up = 0.35; }
    if (!hit) return this.loose(p, dx, dz, len) ?? (curbs ? this.curb(p, dx, dz, len) : null);
    const gap = hit.dist, hx = hit.point.x, hz = hit.point.z, tag = hit.tag;
    let nx = -hit.normal.x, nz = -hit.normal.z;
    const n = Math.hypot(nx, nz);
    if (n < 0.5) { nx = dx; nz = dz; } else { nx /= n; nz /= n; if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; } }

    const car = tag?.kind === 'vehicle' ? (tag.ref as Vehicle | undefined) : undefined;
    if (car?.position) return this.car(car, p, dx, dz, gap, hx, hz, nx, nz);

    const prop = this.loose(p, dx, dz, gap + 0.3);
    if (prop) return prop;

    const tall = this.ray(p.x, p.y + 1.5, p.z, dx, dz, gap + 0.35, STATIC | PROPS);
    if (tall) {
      if (nx * dx + nz * dz < 0.6) return null;
      const wide = (s: number) => !!this.ray(p.x - nz * s, p.y + 1.2, p.z + nx * s, dx, dz, gap + 0.45, STATIC | PROPS);
      if (!wide(0.3) || !wide(-0.3)) return null;
      return { kind: 'wall', gap, top: 2.5, nx, nz };
    }
    const over = this.below(hx + dx * 0.15, p.y + 1.6, hz + dz * 0.15, 1.6, STATIC | PROPS);
    let top = Math.max(up, over ? over.point.y - p.y : 0);
    const seat = SEATS.test(tag?.kind ?? '');
    if (seat) top = Math.min(top, 0.5);
    if (top > 1.15) return null;
    return { kind: 'bench', gap, top, nx: dx, nz: dz };
  }

  private car(car: Vehicle, p: V3, dx: number, dz: number, gap: number, hx: number, hz: number, nx: number, nz: number): Thing | null {
    if (!CARS_OK.test(car.kind) || car.driver !== 'none' || Math.abs(car.speed) > 1) return null;
    const fx = -Math.sin(car.yaw ?? 0), fz = -Math.cos(car.yaw ?? 0), half = (car.size?.z ?? 0) / 2;
    const along = (hx - car.position.x) * fx + (hz - car.position.z) * fz;
    if (half > 0) {
      const across = (hx - car.position.x) * -fz + (hz - car.position.z) * fx, wide = (car.size?.x ?? 1.8) / 2;
      const ends = Math.abs(along) / half > Math.abs(across) / wide;
      [nx, nz] = ends ? [-fx * Math.sign(along), -fz * Math.sign(along)] : [fz * Math.sign(across), -fx * Math.sign(across)];
    }
    if (nx * dx + nz * dz < 0.5) return null;
    const over = this.below(hx + nx * 0.35, p.y + 2.5, hz + nz * 0.35, 2.5, CARS);
    const top = over ? over.point.y - p.y : 0.9;
    const end = half > 0 && Math.abs(along) > half * 0.55;
    return top < 1.2 || (end && top < 1.35 && top < (car.size?.y ?? 0) - 0.3) ? { kind: 'hood', gap, top, nx, nz, car } : { kind: 'door', gap, top, nx, nz, car };
  }

  loose(p: V3, dx: number, dz: number, len: number): Thing | null {
    const S = this.ctx.services.propphys;
    if (!S?.active) return null;
    const A = this.ctx.services.activities;
    const goal = A?.active ? A.objective?.target : undefined;
    let best: Thing | null = null;
    for (const q of S.near(p.x + dx * len * 0.5, p.z + dz * len * 0.5, len * 0.5 + 1.2)) {
      const P = q.profile;
      if (q.down || P.fixing !== 'loose' || P.mass > HEAVIEST || !LOOSE.test(P.family) || Math.abs(q.home.y - p.y) > 0.6) continue;
      if (goal && Math.hypot(goal[0] - q.home.x, goal[1] - q.home.z) < 15) continue;
      const r = Math.min(0.6, Math.max(q.size.x, q.size.z) / 2), ox = q.home.x - p.x, oz = q.home.z - p.z;
      const along = ox * dx + oz * dz, side = Math.abs(oz * dx - ox * dz);
      if (along < 0 || side > r + 0.2) continue;
      const gap = Math.max(0, along - Math.min(q.size.x, q.size.z) / 2);
      if (gap > len || (best && gap > best.gap)) continue;
      const l = Math.hypot(ox, oz) || 1;
      best = { kind: 'bin', gap, top: q.size.y, nx: ox / l, nz: oz / l, prop: q };
    }
    return best;
  }

  private curb(p: V3, dx: number, dz: number, len: number): Thing | null {
    const G = this.G;
    if (!G.floorAt) return null;
    const at = (s: number, y: number) => G.floorAt!(p.x + dx * s, y + 0.4, p.z + dz * s, 0.8, GROUND | STATIC)?.y;
    let y = at(0, p.y);
    if (y === undefined || Math.abs(y - p.y) > 0.3) return null;
    const end = at(len, y), mid = at(len / 2, y);
    if ((end === undefined || Math.abs(end - y) < 0.08) && (mid === undefined || Math.abs(mid - y) < 0.08)) return null;
    let prev = y;
    for (let s = 0.2; s <= len + 0.01; s += 0.2) {
      const f = at(s, y);
      if (f === undefined) return null;
      const rise = f - prev;
      if (Math.abs(rise) > 0.35) return null;
      if (Math.abs(rise) >= 0.09) return { kind: 'curb', gap: Math.max(0.1, s - 0.2), top: rise, nx: dx, nz: dz };
      prev = y; y = f;
    }
    return null;
  }
}

export function tipAt(q: Prop) {
  const B = q.profile.bands;
  if (!B?.length) return 4.5;
  const b = B.find((b) => b.outcome === 'tip' || b.outcome === 'topple') ?? B.find((b) => b.outcome === 'shove');
  if (!b || b.speed > 4) return 0;
  const next = B[B.indexOf(b) + 1];
  return Math.min(b.speed * 1.15 + (b.outcome === 'shove' ? 2 : 0.2), next ? next.speed * 0.9 : 5);
}
