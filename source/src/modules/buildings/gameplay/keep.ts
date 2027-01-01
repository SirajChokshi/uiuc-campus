import type { Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable, yawForward } from '../../../core/geo.ts';
import { edgeAB, pt2, type MeshBuf } from '../mesh.ts';
import type { City, Door, Model } from '../model.ts';
import { distToRing, segDist, type Edge } from '../poly.ts';

const cities = new WeakMap<Model, City>();
export const remember = (city: City, m: Model) => { cities.set(m, city); };

export const BODY = 1.75;

export const local = (e: Edge, [x, z]: XZ): [number, number] => { const dx = x - e.a[0], dz = z - e.a[1]; return [dx * e.tx + dz * e.tz, dx * e.nx + dz * e.nz]; };
export const face = (o: Door): Edge => (o.seat ? edgeAB(pt2(o.wall.e, 0, o.seat), pt2(o.wall.e, o.wall.e.len, o.seat)) : o.wall.e);
const drivable = (r: Road) => isDrivable(r) && !r.bridge && !r.tunnel && r.tags?.indoor !== 'yes' && !(Number(r.layer ?? 0) > 0);
const walkway = (r: Road) => !isDrivable(r) && r.kind !== 'rail' && !r.tunnel && !r.bridge;

function inApproach(o: Door, p: XZ, r: number) {
  const [s, d] = local(face(o), p), reach = 3 + Math.max(0, -(o.seat ?? 0)) + (o.kind === 'porch' || o.kind === 'portico' ? o.depth : 0) + o.rise * 2;
  return d > -0.5 - r && d < reach + r && Math.abs(s - o.s) < Math.max(0.45, Math.min(o.w, 3) / 2) + 0.15 + r;
}

export const upright = (b: MeshBuf, p: XZ, q: XZ, y0: number, y1: number) =>
  b.faceTo([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], q[1] - p[1], 0, p[0] - q[0]);

export class Keep {
  readonly m: Model; private city?: City; private others?: [XZ, XZ][];
  constructor(m: Model) { this.m = m; this.city = cities.get(m); }

  mass(o: Door) { return this.m.masses[o.mass]; }

  ground(x: number, z: number) { return this.city ? this.city.groundY(x, z) : this.m.base; }

  free(p: XZ, r: number, skip?: Door) {
    for (const o of this.m.doors ?? []) if (o !== skip && o.kind !== 'garage' && inApproach(o, p, r)) return false;
    return this.outside(p, r);
  }

  outside(p: XZ, r: number) {
    if (!this.city) return true;
    this.others ??= this.city.near(this.m.c[0], this.m.c[1], Math.hypot(this.m.box.maxX - this.m.c[0], this.m.box.maxZ - this.m.c[1]) + 6).filter((o) => o !== this.m && o.b.name)
      .flatMap((o) => this.city!.entrances(o.b).map((e): [XZ, XZ] => { const [fx, fz] = yawForward(e.yaw); return [e.at, [e.at[0] + fx * 3, e.at[1] + fz * 3]]; }));
    if (this.others.some(([a, b]) => segDist(p[0], p[1], a, b).d < 0.9 + r)) return false;
    return !this.city.geo.roadsNear(p[0], p[1], 16, drivable).some((h) => h.dist < (h.road.width > 0 ? h.road.width / 2 : 2) + r);
  }

  onWalk([x, z]: XZ, r: number, tx?: number, tz = 0) {
    return !!this.city?.geo.roadsNear(x, z, 6, walkway).some((h) => {
      if (h.dist >= Math.min(0.4, (h.road.width > 0 ? h.road.width : 1.5) / 2) + r) return false;
      if (tx !== undefined && Math.abs(h.dx * tx + h.dz * tz) > 0.7) return false;
      const P = h.road.points;
      return [P[0], P[P.length - 1]].every((q) => Math.hypot(q[0] - h.x, q[1] - h.z) > 3);
    });
  }

  walkable(p: XZ, o: Door) {
    const near = this.city ? this.city.near(p[0], p[1], 2) : [this.m];
    if (!near.includes(this.m)) near.push(this.m);
    return !near.some((m) => m.masses.some((q, i) => {
      if ((m === this.m && i === o.mass) || q.kind === 'porch' || m.arch === 'canopy' || q.y0 > o.ground + o.rise + BODY) return false;
      const B = q.box;
      if (p[0] < B.minX - 0.6 || p[0] > B.maxX + 0.6 || p[1] < B.minZ - 0.6 || p[1] > B.maxZ + 0.6) return false;
      return inPolygon(q.poly, p[0], p[1]) || q.poly.some((r) => distToRing(r, p[0], p[1]) < 0.6);
    }));
  }

  crossed(o: Door) {
    if (!this.city) return false;
    const e = face(o), [x, z] = pt2(e, o.s, o.depth / 2), half = o.span / 2 + 1;
    return this.city.geo.roadsNear(x, z, half + 3, (r) => !isDrivable(r) && r.kind !== 'rail').some((h) => {
      if (Math.abs(h.dx * e.tx + h.dz * e.tz) < 0.7) return false;
      const a = local(e, h.road.points[0]), b = local(e, h.road.points[h.road.points.length - 1]), [, d] = local(e, [h.x, h.z]);
      return d > 0 && d < o.depth && Math.min(a[0], b[0]) < o.s - half && Math.max(a[0], b[0]) > o.s + half;
    });
  }

  clear(a: XZ, b: XZ, skip?: Door) {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
    for (let i = 0; i <= n; i++) {
      const p: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      if (!this.free(p, 0.1, skip) || this.onWalk(p, 0.1)) return false;
    }
    return true;
  }
}
