import type { Area, Bounds, Road, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, SpatialHash, yawForward, type Geo } from '../../core/geo.ts';
import { clamp } from './util.ts';

export const TRUCK = { length: 6.8, width: 2.4,   hatch: 3.0,   pad: 0.12 };

export interface Obstacle { x: number; z: number; r: number }
export interface Site { surface?(x: number, z: number): string; obstacles?: Obstacle[] }

 
export interface TruckSpot { x: number; z: number; nx: number; nz: number; kind: 'lot' | 'plaza' | 'open' }

type Use = 'drive' | 'cycle' | 'walk' | 'cross';
interface Seg { r: Road; ax: number; az: number; dx: number; dz: number; len: number; hw: number; use: Use }

const tagOf = (r: Road, k: string) => r.tags?.[k] ?? '';
const WALK = /footway|path|steps|pedestrian/;
function useOf(r: Road): Use {
  if (WALK.test(r.kind)) return /crossing|island/.test(tagOf(r, 'footway')) ? 'cross' : 'walk';
  if (isDrivable(r)) return 'drive';
  return 'cycle';
}

const SOFT: Record<string, number> = { parking: 12, plaza: 0 };
const AVOID = /water|pitch|track|garden|wood|construction/;
const HARD = /asphalt|concrete|paver|gravel|sidewalk/;

export class TruckSites {
  private geo: Geo;
  private ground: (x: number, z: number) => number;
  private areas = new SpatialHash<{ a: Area; b: Bounds }>(128);
  taken: TruckSpot[] = [];

  constructor(geo: Geo, ground: (x: number, z: number) => number, areas: Area[]) {
    this.geo = geo; this.ground = ground;
    for (const a of areas) if ((Object.hasOwn(SOFT, a.kind) || AVOID.test(a.kind)) && a.polygon?.[0]?.length >= 3 && !/underground|multi/.test(a.tags?.parking ?? '')) {
      const b = boundsOf(a.polygon[0]);
      this.areas.insert({ a, b }, b);
    }
  }

  find([x0, z0]: XZ, yaw: number | undefined, site: Site, named: (r: Road) => boolean): TruckSpot {
    const R = 36, g = this.geo;
    const roads = g.roadsNear(x0, z0, R + 14, (r) => !r.tunnel && !r.bridge).map((h) => h.road);
    const grid = new SpatialHash<Seg>(12), segs: Seg[] = [];
    for (const r of roads) {
      const hw = (r.width || 2) / 2, use = useOf(r);
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01 || Math.abs((ax + bx) / 2 - x0) > R + 20 + len || Math.abs((az + bz) / 2 - z0) > R + 20 + len) continue;
        const s: Seg = { r, ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, hw, use };
        segs.push(s);
        const m = hw + 4;
        grid.insert(s, { minX: Math.min(ax, bx) - m, maxX: Math.max(ax, bx) + m, minZ: Math.min(az, bz) - m, maxZ: Math.max(az, bz) + m });
      }
    }
    const gap = (x: number, z: number, use: Use) => {
      let best = Infinity;
      for (const s of grid.query(x, z)) {
        if (s.use !== use) continue;
        const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.len);
        best = Math.min(best, Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t) - s.hw);
      }
      return best;
    };
    const obs = new SpatialHash<Obstacle>(8);
    for (const o of site.obstacles ?? []) if (Math.hypot(o.x - x0, o.z - z0) < R + 12) obs.insert(o, { minX: o.x - o.r - 4, maxX: o.x + o.r + 4, minZ: o.z - o.r - 4, maxZ: o.z + o.r + 4 });
    const areas = this.areas.query(x0, z0, R + 8);
    const areaAt = (x: number, z: number) => {
      let k = '';
      for (const { a, b } of areas) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(a.polygon, x, z)) { if (AVOID.test(a.kind) && a.kind !== 'construction') return a.kind; k = a.kind === 'construction' && Object.hasOwn(SOFT, k) ? k : a.kind; }
      return k;
    };
    const blds = g.buildingsNear(x0, z0, R + 8).map((b) => ({ b, bb: boundsOf(b.polygon[0]) })).filter((q) => q.b.polygon?.[0]?.length);
    const indoors = (x: number, z: number) => blds.some(({ b, bb }) => x >= bb.minX && x <= bb.maxX && z >= bb.minZ && z <= bb.maxZ && inPolygon(b.polygon, x, z));
    const doors: XZ[] = blds.flatMap((q) => (q.b.entrances ?? []).filter((e) => e?.at && Math.hypot(e.at[0] - x0, e.at[1] - z0) < R + 8).map((e) => e.at));
    const home = areaAt(x0, z0);
    const base = (wx: number, wz: number) => Math.hypot(wx - x0, wz - z0);

    interface Cand { x: number; z: number; tx: number; tz: number; cost: number }
    const cands: Cand[] = [];
    const near = segs.filter((s) => s.use === 'drive').map((s) => { const t = clamp((x0 - s.ax) * s.dx + (z0 - s.az) * s.dz, 0, s.len); return { s, d: base(s.ax + s.dx * t, s.az + s.dz * t) - s.hw }; }).sort((a, b) => a.d - b.d);
    const street = near.find((n) => n.s.r.kind !== 'service' && named(n.s.r) && n.d < 18) ?? near.find((n) => n.s.r.kind !== 'service' && n.d < 14);
    const same = (r: Road) => !!street && (r === street.s.r || (!!r.name && r.name === street.s.r.name));
    const sideOf = street ? Math.sign((x0 - street.s.ax) * -street.s.dz + (z0 - street.s.az) * street.s.dx) || 1 : 1;

    const axis = street?.s ?? near[0]?.s;
    const f0: XZ = yaw !== undefined ? yawForward(yaw) : [0, 1];
    const [ax, az] = axis ? [axis.dx, axis.dz] : [f0[1], -f0[0]];
    const [sx, sz] = street ? [-street.s.dz * sideOf, street.s.dx * sideOf] : [0, 0];
    for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
      const x = x0 + (ax * i - az * j) * 3, z = z0 + (az * i + ax * j) * 3;
      if (base(x, z) > R || gap(x, z, 'drive') < TRUCK.width / 2 + 0.4 || gap(x, z, 'cycle') < 1.5 || indoors(x, z)) continue;
      const k = areaAt(x, z);
      if (AVOID.test(k) && k !== 'construction') continue;
      let c = base(x, z) + (k === 'parking' && home === 'parking' ? -10 : Object.hasOwn(SOFT, k) ? SOFT[k] : k === 'construction' ? 30 : site.surface && gap(x, z, 'walk') > 1 && HARD.test(site.surface(x, z) ?? '') ? 6 : 18);
      if (street && (x - street.s.ax) * sx + (z - street.s.az) * sz < 0) c += 14;
      cands.push({ x, z, tx: ax, tz: az, cost: c }, { x, z, tx: -az, tz: ax, cost: c + 2 });
    }
    cands.sort((a, b) => a.cost - b.cost);

    const L = TRUCK.length / 2, W = TRUCK.width / 2;
    let best: TruckSpot | undefined, bc = Infinity;
    for (const c of cands) {
      if (c.cost - 4 > bc) break;
      const { x, z, tx, tz } = c, P = (u: number, d: number): XZ => [x + tx * u - tz * d, z + tz * u + tx * d];
      if (this.taken.some((o) => { const dx = o.x - x, dz = o.z - z, u = dx * tx + dz * tz, d = dz * tx - dx * tz; return Math.abs(o.nx * tx + o.nz * tz) < 0.3 ? Math.abs(u) < 9 && Math.abs(d) < 4.5 : Math.hypot(dx, dz) < 8; })) continue;
      if (obs.query(x, z).some((o) => { const dx = o.x - x, dz = o.z - z; return Math.hypot(Math.max(0, Math.abs(dx * tx + dz * tz) - L), Math.max(0, Math.abs(dz * tx - dx * tz) - W)) < o.r + 0.3; })) continue;
      if (doors.some((e) => Math.hypot(e[0] - x, e[1] - z) < 6)) continue;
      let cost = c.cost, ok = true;
      const k = areaAt(x, z), kind: TruckSpot['kind'] = k === 'parking' ? 'lot' : k === 'plaza' ? 'plaza' : 'open';
      body: for (const u of [-L - 0.6, 0, L + 0.6]) for (const d of [-W - 0.3, W + 0.3]) {
        const [px, pz] = P(u, d), q = areaAt(px, pz);
        if (gap(px, pz, 'drive') < 0.3 || gap(px, pz, 'cycle') < 0.4 || gap(px, pz, 'cross') < 2 || indoors(px, pz) || (AVOID.test(q) && q !== 'construction' && q !== k)) { ok = false; break body; }
        if (kind !== 'open' && q !== k) { ok = false; break body; }
        if (k !== 'plaza' && (gap(px, pz, 'walk') < 0.2 || gap(...P(u, 0), 'walk') < 0.2 || gap(...P(0, d), 'walk') < 0.2)) { ok = false; break body; }
        if (kind === 'open' && site.surface) { const s = site.surface(px, pz) ?? ''; if (/water/.test(s)) { ok = false; break body; } if (/sidewalk/.test(s)) cost += 8; }
      }
      if (!ok) continue;
      if (!ok) continue;
      const hs = [-L, L].flatMap((u) => [-W, W].map((d) => this.ground(...P(u, d)))), tilt = Math.max(...hs) - Math.min(...hs);
      if (tilt > 0.6) continue;
      cost += tilt * 20;

      for (const sd of [-1, 1]) {
        const nx = -tz * sd, nz = tx * sd;
        const Q = (u: number, d: number): XZ => [x + tx * u + nx * d, z + tz * u + nz * d];
        if ([-1.8, 0, 1.8].some((u) => [W + 0.8, W + 1.8].some((d) => { const [qx, qz] = Q(u, d); return indoors(qx, qz) || gap(qx, qz, 'drive') < 0 || gap(qx, qz, 'cycle') < 0 || obs.query(qx, qz).some((o) => Math.hypot(o.x - qx, o.z - qz) < o.r + 0.6) || Math.abs(this.ground(qx, qz) - hs[0]) > 0.6; }))) continue;
        let s = cost;
        s += 1.5 * (1 - (nx * f0[0] + nz * f0[1]));
        const toward: Use = kind === 'lot' ? 'drive' : 'walk', front = gap(...Q(0, W + 3), toward), back = gap(...Q(0, -W - 3), toward);
        if (front < back) s -= 4;
        if (kind === 'open') s += Math.min(8, Math.max(0, front - 1)) * 0.6;
        if (s < bc) { bc = s; best = { x, z, nx, nz, kind }; }
      }
    }
    const spot = best ?? { x: x0, z: z0, nx: f0[0], nz: f0[1], kind: 'open' };
    this.taken.push(spot);
    return spot;
  }
}
