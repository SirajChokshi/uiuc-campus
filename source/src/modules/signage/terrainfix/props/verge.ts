
import type { Area, Bounds, Building, Entrance, Prop, Road, XZ } from '../../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, yawForward, yawFromDir, type Geo, type RoadHit } from '../../../../core/geo.ts';
import { streetKey, type Frontage } from '../../layout.ts';
import type { Obstacle } from '../../trucks.ts';
import { clamp } from '../../util.ts';

export interface Surroundings {
  geo: Geo;
  areas: readonly Area[];
  props?: readonly Prop[];
  ground(x: number, z: number): number;
  surface(x: number, z: number): string;
  roadway?(x: number, z: number): boolean;
  obstacles(x: number, z: number, r: number): Obstacle[];
  barred?(x: number, z: number, ux: number, uz: number, hu: number, hv: number): boolean;
  entrances?(b: Building): Entrance[];
}

export interface Verge { u: number; d: number; yaw: number; x: number; z: number; hu: number; hv: number; pylon: boolean }

export const BED = { monument: [2.2, 1.0], pylon: [1.5, 0.9] } as const;
const SOFT = /grass|lawn|mulch|dirt|soil/;
const AVOID = /water|pitch|track|construction|wood|sand/;
const RANK: Record<string, number> = { primary: 16, secondary: 12, tertiary: 8, residential: 0 };
const street = (r: Road) => r.kind in RANK && !r.tunnel && !r.bridge;
const REACH = 40;

const point = (f: Frontage, u: number, d: number): XZ => [f.ox + f.tx * u + f.nx * d, f.oz + f.tz * u + f.nz * d];
const inside = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;

interface Seg { ax: number; az: number; dx: number; dz: number; len: number; pad: number; street: boolean; drive: boolean }
const gap = (s: Seg, x: number, z: number) => {
  const t = clamp((x - s.ax) * s.dx + (z - s.az) * s.dz, 0, s.len);
  return Math.hypot(x - s.ax - s.dx * t, z - s.az - s.dz * t);
};
const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax) > 0;
const crosses = (s: Seg, ax: number, az: number, x: number, z: number) => {
  const bx = s.ax + s.dx * s.len, bz = s.az + s.dz * s.len;
  return side(s.ax, s.az, bx, bz, ax, az) !== side(s.ax, s.az, bx, bz, x, z) && side(ax, az, x, z, s.ax, s.az) !== side(ax, az, x, z, bx, bz);
};

export function isPylon(f: Frontage) {
  const m = f.ctl?.mount, type = String(f.detail.type ?? '');
  return m ? m === 'pylon' : type === 'pylon' || (type !== 'monument' && [...(f.style.extras ?? [])].some((e) => /pylon/.test(e)));
}

export class Verges {
  private S: Surroundings;
  private fronts: readonly Frontage[];
  private done = new Map<Frontage, Verge | null | undefined>();
  private lots: { a: Area; b: Bounds }[];
  private taken: XZ[] = [];

  constructor(S: Surroundings, fronts: readonly Frontage[]) {
    this.S = S; this.fronts = fronts;
    this.lots = S.areas.filter((a) => a.polygon?.[0]?.length && (a.kind === 'parking' || AVOID.test(a.kind)) && !/underground|multi/.test(a.tags?.parking ?? '')).map((a) => ({ a, b: boundsOf(a.polygon[0]) }));
  }

  astray(x: number, z: number) {
    const s = this.S.surface(x, z) ?? '';
    if (/asphalt/.test(s) || this.S.roadway?.(x, z)) return true;
    return !SOFT.test(s) && this.lots.some(({ a, b }) => a.kind === 'parking' && inside(b, x, z) && inPolygon(a.polygon, x, z));
  }

  of(f: Frontage): Verge | null | undefined {
    if (this.done.has(f)) return this.done.get(f);
    let v: Verge | null | undefined;
    if (f.post && f.building && !f.replacedPost && !f.ctl?.postAt && f.ctl?.postYaw === undefined) {
      const pylon = isPylon(f), [u, d] = f.post;
      const ends = pylon ? [point(f, u, d)] : [point(f, u, d), point(f, u - 1.2, d), point(f, u + 1.2, d)];
      if (this.astray(...ends[0]) || ends.filter((p) => this.astray(...p)).length > 1) {
        v = this.find(f, f.building, ends[0], pylon) ?? null;
        if (v) this.taken.push([v.x, v.z]);
      }
    }
    this.done.set(f, v);
    return v;
  }

  private find(f: Frontage, host: Building, [x0, z0]: XZ, pylon: boolean): Verge | undefined {
    const S = this.S, geo = S.geo, [hu, hv] = pylon ? BED.pylon : BED.monument;
    const [fx, fz] = point(f, f.width / 2, 1), R = REACH + 10;
    const hidden = (ax: number, az: number, bx: number, bz: number, own: boolean) => {
      const l = Math.hypot(bx - ax, bz - az);
      for (let t = 2; t < l - 1; t += 2) { const b = geo.buildingAt(ax + ((bx - ax) * t) / l, az + ((bz - az) * t) / l); if (b && !(own && b.id === host.id)) return true; }
      return false;
    };
    const named = streetKey(typeof f.business.address === 'string' ? f.business.address : undefined);
    const worth = (h: RoadHit) => h.dist - RANK[h.road.kind] - (named && streetKey(h.road.name) === named ? 25 : 0) - 15 * (((h.x - fx) * f.nx + (h.z - fz) * f.nz) / (h.dist || 1));
    const road = geo.roadsNear(fx, fz, 90, street).sort((a, b) => worth(a) - worth(b)).slice(0, 6).find((h) => !hidden(fx, fz, h.x, h.z, true));

    const segs: Seg[] = [];
    for (const { road: r } of geo.roadsNear(x0, z0, R + 20, (q) => !q.tunnel && !q.bridge)) {
      const drive = isDrivable(r), hw = (r.width || (drive ? 6 : 2)) / 2;
      const pad = hw + (street(r) ? 1.2 : drive ? 0.8 : r.kind === 'rail' ? 4 : r.tags?.footway === 'crossing' ? 2.5 : 0.2);
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1], len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) continue;
        const s = { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, pad, street: street(r), drive };
        if (gap(s, x0, z0) < R + 30) segs.push(s);
      }
    }
    const streets = segs.filter((s) => s.street), lanes = segs.filter((s) => s.drive && !s.street);
    const lots = this.lots.filter(({ b }) => inside(b, x0, z0, R));
    const blds = geo.buildingsNear(x0, z0, R).filter((b) => b.polygon?.[0]?.length).map((b) => ({ b, bb: boundsOf(b.polygon[0]) }));
    const doors = blds.flatMap(({ b }) => { try { return (S.entrances?.(b) ?? b.entrances ?? []).filter((e) => Array.isArray(e?.at)); } catch { return []; } });
    const obs = [...S.obstacles(x0, z0, R)];
    for (const p of S.props ?? []) {
      if (!Array.isArray(p?.points) || /crossing|crosswalk/.test(p.kind)) continue;
      for (let i = 0; i + 1 < p.points.length; i++) {
        const [ax, az] = p.points[i], [bx, bz] = p.points[i + 1];
        if (Math.max(ax, bx) < x0 - R || Math.min(ax, bx) > x0 + R || Math.max(az, bz) < z0 - R || Math.min(az, bz) > z0 + R) continue;
        const n = Math.min(200, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8)) || 1;
        for (let k = 0; k <= n; k++) obs.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n, r: 0.4 });
      }
    }
    const others: XZ[] = [...this.taken];
    for (const o of this.fronts) if (o !== f && Math.abs(o.ox - x0) < R + 40 && Math.abs(o.oz - z0) < R + 40) {
      if (o.post && !this.done.has(o)) others.push(point(o, ...o.post));
      else if (o.mode === 'kiosk' || o.stand) others.push(point(o, o.width / 2, 0));
      if (o.ctl?.patio) obs.push({ x: o.ctl.patio.at[0], z: o.ctl.patio.at[1], r: Math.hypot(o.ctl.patio.w, o.ctl.patio.d) / 2 });
    }

    const ax = road ? road.dx : f.tx, az = road ? road.dz : f.tz;
    const spots: { x: number; z: number; cost: number }[] = [];
    const step = 1.5, n = Math.floor(REACH / step);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const a = i * step, b = j * step, far = Math.hypot(a, b);
      if (far > REACH) continue;
      const x = x0 + ax * a - az * b, z = z0 + az * a + ax * b;
      let cost = far * 0.6;
      const out = (x - fx) * f.nx + (z - fz) * f.nz;
      if (out < 0) cost += 6 - out;
      if (road) {
        const off = Math.abs((x - road.x) * -road.dz + (z - road.z) * road.dx) - (road.road.width || 8) / 2;
        cost += Math.max(0, off - 8) * 0.8;
      }
      let lane = 30;
      for (const s of lanes) lane = Math.min(lane, gap(s, x, z));
      cost += Math.max(0, lane - 8) * 0.3;
      spots.push({ x, z, cost });
    }
    spots.sort((p, q) => p.cost - q.cost);

    const soft = (x: number, z: number) => SOFT.test(S.surface(x, z) ?? '');
    let tried = 0;
    for (const { x, z } of spots) {
      if (!soft(x, z)) continue;
      if (++tried > 800) break;
      let nx = f.nx, nz = f.nz;
      const h = road && geo.nearestRoad(x, z, 100, (r) => r === road.road || (!!road.road.name && r.name === road.road.name && street(r)));
      if (h && h.dist > 0.1) {
        const k = Math.sign((h.x - x) * -h.dz + (h.z - z) * h.dx) || 1;
        nx = -h.dz * k; nz = h.dx * k;
      }
      const tx = nz, tz = -nx;
      const at = (u: number, v: number): XZ => [x + tx * u + nx * v, z + tz * u + nz * v];
      if (others.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 6)) continue;
      if (obs.some((o) => { const ex = o.x - x, ez = o.z - z; return Math.hypot(Math.max(0, Math.abs(ex * tx + ez * tz) - hu), Math.max(0, Math.abs(ex * nx + ez * nz) - hv)) < o.r; })) continue;
      if (doors.some((e) => {
        const [ox, oz] = yawForward(e.yaw ?? 0), ex = x - e.at[0], ez = z - e.at[1], o = ex * ox + ez * oz;
        return o > -1 && o < 12 && Math.abs(ex * oz - ez * ox) < hu + 1.2;
      })) continue;
      const rim = [at(0, 0), at(-hu, -hv), at(hu, -hv), at(hu, hv), at(-hu, hv), at(-hu, 0), at(hu, 0), at(0, hv), at(0, -hv)];
      const near = segs.filter((s) => gap(s, x, z) < s.pad + hu + 1);
      if (near.some((s) => rim.some(([px, pz]) => gap(s, px, pz) < s.pad))) continue;
      if (streets.some((s) => crosses(s, fx, fz, x, z))) continue;
      if (lots.some(({ a, b }) => AVOID.test(a.kind) && inside(b, x, z) && inPolygon(a.polygon, x, z))) continue;
      if (blds.some(({ b, bb }) => inside(bb, x, z, 5) && [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]].some(([u, v]) => inPolygon(b.polygon, ...at(u * (hu + 1.2), v * (hv + 1.5)))))) continue;
      if (!rim.every(([px, pz]) => soft(px, pz)) || ![[-1, 0], [1, 0], [0, 1], [0, -1]].every(([u, v]) => soft(...at(u * (hu + 0.3), v * (hv + 0.3))))) continue;
      const ys = rim.map(([px, pz]) => S.ground(px, pz));
      if (Math.max(...ys) - Math.min(...ys) > 0.35) continue;
      if (S.barred?.(x, z, tx, tz, hu, hv) || hidden(fx, fz, x, z, false)) continue;
      return { u: (x - f.ox) * f.tx + (z - f.oz) * f.tz, d: (x - f.ox) * f.nx + (z - f.oz) * f.nz, yaw: yawFromDir(nx, nz), x, z, hu, hv, pylon };
    }
    return undefined;
  }
}
