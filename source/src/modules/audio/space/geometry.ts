import type { Bounds, Building, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, ringArea, type Geo } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { clamp, smoothstep } from '../dsp.ts';
import { UNDERPASS, coverUnder } from '../nsound/porches.ts';

interface Shell { b: Building; box: Bounds; top: number; open: boolean; index: number }

export const roofY = (b: Building) => (b.baseY || 0) + Math.max(0, b.height || 0) + (b.roof?.shape && b.roof.shape !== 'flat' ? (b.roof.height ?? 0) * 0.5 : 0);

export function nearestOnRing(r: XZ[], x: number, z: number, out: { x: number; z: number; d: number }) {
  let best = Infinity, ax = r[r.length - 1][0], az = r[r.length - 1][1];
  for (let i = 0; i < r.length; i++) {
    const bx = r[i][0], bz = r[i][1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = ax + dx * t, pz = az + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < best) { best = d; out.x = px; out.z = pz; }
    ax = bx; az = bz;
  }
  out.d = Math.sqrt(best);
  return out;
}
const tmp = { x: 0, z: 0, d: 0 };

export interface Wall { dist: number; dx: number; dz: number;   height: number }

export interface Enclosure {
  closed: number;
  canyon: number;
  cover: number;
  clearance: number;
  bowl: number;
  walls: Wall[];
}
export const openAir = (): Enclosure => ({ closed: 0, canyon: 0, cover: 0, clearance: 4, bowl: 0, walls: [] });

const isSpan = (r: Road) => !!r.bridge || !!r.tunnel;
export type Ground = (x: number, z: number, nearY?: number) => number;
export type Probe = (from: V3, dir: V3, max: number) => number;

export class Acoustics {
  private geo: Geo;
  private shells = new Map<Building, Shell>();
  private seen = new Uint32Array(1);
  private gen = 0;
  private hits: number[] = [];
  private self: Building | null = null;

  constructor(geo: Geo) { this.geo = geo; this.seen = new Uint32Array(Math.max(16, geo.buildings.size)); }

  private shell(b: Building): Shell {
    let s = this.shells.get(b);
    if (!s) {
      const area = Math.abs(ringArea(b.polygon[0]));
      s = { b, box: boundsOf(b.polygon[0]), top: roofY(b), open: b.kind === 'canopy' || b.height < 2.2 || area < 25, index: this.shells.size };
      if (s.index >= this.seen.length) { const n = new Uint32Array(s.index * 2 + 16); n.set(this.seen); this.seen = n; }
      this.shells.set(b, s);
    }
    return s;
  }

  private crossings(s: Shell, ax: number, az: number, dx: number, dz: number) {
    const out = this.hits; out.length = 0;
    const box = s.box, bx = ax + dx, bz = az + dz;
    if (Math.max(ax, bx) < box.minX || Math.min(ax, bx) > box.maxX || Math.max(az, bz) < box.minZ || Math.min(az, bz) > box.maxZ) return out;
    for (const r of s.b.polygon) {
      let px = r[r.length - 1][0], pz = r[r.length - 1][1];
      for (let i = 0; i < r.length; i++) {
        const qx = r[i][0], qz = r[i][1], ex = qx - px, ez = qz - pz, den = dx * ez - dz * ex;
        if (den !== 0) {
          const ox = px - ax, oz = pz - az, t = (ox * ez - oz * ex) / den, u = (ox * dz - oz * dx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u < 1) out.push(t);
        }
        px = qx; pz = qz;
      }
    }
    if (out.length > 1) out.sort((m, n) => m - n);
    return out;
  }

  private contains(s: Shell, x: number, z: number) {
    const q = s.box;
    return x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ && inPolygon(s.b.polygon, x, z);
  }

  occlusion(a: V3, b: V3): number {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < 4) return 0;
    const gen = ++this.gen;
    let detour = 0, depth = 0, count = 0;
    const steps = Math.ceil(len / 48);
    for (let k = 0; k <= steps; k++) {
      for (const bld of this.geo.buildingsNear(a.x + (dx * k) / steps, a.z + (dz * k) / steps, 26)) {
        const s = this.shell(bld);
        if (this.seen[s.index] === gen) continue;
        this.seen[s.index] = gen;
        if (s.open || s.top < Math.min(a.y, b.y)) continue;
        const ts = this.crossings(s, a.x, a.z, dx, dz);
        if (ts.length < 2 || this.contains(s, a.x, a.z) || this.contains(s, b.x, b.z)) continue;
        const t0 = ts[0], t1 = ts[ts.length - 1];
        let through = 0;
        for (let i = 0; i + 1 < ts.length; i += 2) through += (ts[i + 1] - ts[i]) * len;
        if (through < 1.5) continue;
        const h0 = s.top - (a.y + (b.y - a.y) * t0), h1 = s.top - (a.y + (b.y - a.y) * t1);
        if (h0 < 0.3 && h1 < 0.3) continue;
        const d = over(t0 * len, (1 - t1) * len, (t1 - t0) * len, h0, h1);
        if (d <= 0.02) continue;
        const around = this.around(s, a, b, len);
        const best = Math.min(d, around);
        detour = Math.max(detour, best) + Math.min(detour, best) * 0.4;
        depth += through; count++;
      }
    }
    if (!count) return 0;
    return clamp(0.28 + Math.log2(1 + detour * 1.5) * 0.2 + Math.min(0.12, depth / 400) + Math.min(0.1, (count - 1) * 0.05));
  }


  private around(s: Shell, a: V3, b: V3, len: number) {
    const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, r = s.b.polygon[0];
    let lo = 0, hi = 0, tlo = 0, thi = 0;
    const step = r.length > 200 ? Math.ceil(r.length / 200) : 1;
    for (let i = 0; i < r.length; i += step) {
      const x = r[i][0] - a.x, z = r[i][1] - a.z, side = x * -uz + z * ux;
      if (side < lo) { lo = side; tlo = x * ux + z * uz; } else if (side > hi) { hi = side; thi = x * ux + z * uz; }
    }
    const via = (t: number, w: number) => Math.hypot(t, w) + Math.hypot(len - t, w) - len;
    return Math.min(via(tlo, lo), via(thi, hi));
  }

  cast(x: number, y: number, z: number, dx: number, dz: number, max: number, cands: readonly Building[]): Wall | null {
    let best = 1, top = 0;
    for (const b of cands) {
      const s = this.shell(b);
      if (s.open || s.top < y + 0.5) continue;
      let t0 = 0, t1 = best;
      const q = s.box, ex = dx * max, ez = dz * max;
      if (Math.abs(ex) < 1e-9) { if (x < q.minX || x > q.maxX) continue; }
      else { let m = (q.minX - x) / ex, n = (q.maxX - x) / ex; if (m > n) [m, n] = [n, m]; t0 = Math.max(t0, m); t1 = Math.min(t1, n); }
      if (Math.abs(ez) < 1e-9) { if (z < q.minZ || z > q.maxZ) continue; }
      else { let m = (q.minZ - z) / ez, n = (q.maxZ - z) / ez; if (m > n) [m, n] = [n, m]; t0 = Math.max(t0, m); t1 = Math.min(t1, n); }
      if (t0 > t1) continue;
      if (b === this.self) continue;
      const ts = this.crossings(s, x, z, ex, ez);
      for (const t of ts) if (t < best && t * max > 0.05) { best = t; top = s.top - y; break; }
    }
    return top ? { dist: best * max, dx, dz, height: top } : null;
  }

  survey(p: V3, rays = 12, reach = 60, ground?: Ground, probe?: Probe): Enclosure {
    const out = openAir(), feet = p.y - 1.6;
    this.self = this.geo.buildingAt(p.x, p.z) ?? null;
    const here = this.self;
    if (here && here.kind !== 'greenhouse') {
      const sky = probe ? probe(p, { x: 0, y: 1, z: 0 }, 14) : Infinity;
      const part = here.parts?.find((q) => q.minHeight > 2 && inPolygon(q.polygon, p.x, p.z));
      let clear = sky < 14 ? sky + 1.6 : part ? here.baseY + part.minHeight - feet : 0;
      const tunnel = this.geo.nearestRoad(p.x, p.z, 6, isSpan);
      if (!clear && (here.kind === 'canopy' || here.openings?.length || tunnel?.road.tunnel) && roofY(here) > p.y) clear = Math.min(5, here.groundFloorHeight ?? here.height);
      if (clear > 1.8 && clear < 14) { out.cover = coverUnder(this.geo, here, p.x, p.z); out.clearance = clear; }
    }
    if (out.cover < 1) {
      for (const h of this.geo.roadsNear(p.x, p.z, 16, isSpan)) {
        const half = Math.max(h.road.width / 2, h.road.kind === 'rail' ? 4 : 1.5), edge = h.dist - half;
        if (edge > 6) continue;
        let clear = 0, k = 1;
        if (h.road.tunnel) {
          if (here || h.road.tags?.tunnel === 'building_passage' || (h.road.layer ?? 0) >= 0) continue;
          clear = 4;
        } else {
          const pts = h.road.points, a = pts[0], z = pts[pts.length - 1];
          const deck = ground ? ground(h.x, h.z, feet + 60) : Math.max(this.geo.height(a[0], a[1]), this.geo.height(z[0], z[1]));
          clear = deck - feet;
          if (h.road.width < 3) k = 0.5;
        }
        if (clear < 2.4 || clear > 20) continue;
        const c = k * (1 - smoothstep(0, 5, edge));
        if (c > out.cover) { out.cover = c; out.clearance = Math.max(2, clear - 0.8); }
      }
    }

    const cands = this.geo.buildingsNear(p.x, p.z, reach);
    const hits: (Wall | null)[] = [];
    let closed = 0, mid = 0, any = 0, sum = 0;
    for (let i = 0; i < rays; i++) {
      const a = ((i + 0.25) / rays) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      let w: Wall | null = cands.length ? this.cast(p.x, p.y, p.z, dx, dz, reach, cands) : null;
      if (probe && out.cover > UNDERPASS) {
        const d = probe(p, { x: dx, y: 0, z: dz }, 12);
        if (d < 12 && (!w || d < w.dist)) w = { dist: Math.max(0.5, d), dx, dz, height: out.clearance };
      }
      hits.push(w);
      if (!w) continue;
      any++; sum += w.dist;
      closed += clamp(Math.atan2(w.height, w.dist) / 0.9);
      if (w.dist > 18 && w.height > 6) mid++;
    }
    this.self = null;
    out.closed = clamp((closed / rays) * 1.6);
    out.bowl = mid / rays > 0.75 && sum / Math.max(1, any) > 28 ? smoothstep(0.75, 1, mid / rays) : 0;

    const facing = (w: Wall | null) => (w ? clamp(1.3 - w.dist / 40) * clamp(0.15 + w.height / Math.max(6, w.dist)) * clamp((w.height - 2.5) / 6) : 0);
    const half = rays >> 1, quarter = rays >> 2;
    for (let i = 0; i < half; i++) {
      const pair = Math.min(facing(hits[i]), facing(hits[i + half]));
      if (pair <= out.canyon) continue;
      const along = (i + quarter) % rays, open = 1 - (facing(hits[along]) + facing(hits[(along + half) % rays])) / 2;
      out.canyon = Math.max(out.canyon, pair * (0.45 + 0.55 * open) * 1.15);
    }
    out.canyon = clamp(out.canyon);

    const score = (w: Wall) => clamp(0.3 + w.height / Math.max(5, w.dist), 0, 1.3) / (1 + w.dist / 18);
    const ranked = hits.filter((w): w is Wall => !!w).sort((m, n) => score(n) - score(m));
    for (const w of ranked) {
      if (out.walls.length >= 3) break;
      if (out.walls.every((o) => o.dx * w.dx + o.dz * w.dz < 0.3)) out.walls.push(w);
    }
    for (const w of out.walls) {
      const b = this.geo.buildingAt(p.x + w.dx * (w.dist + 0.2), p.z + w.dz * (w.dist + 0.2));
      if (!b || b === here) continue;
      nearestOnRing(b.polygon[0], p.x, p.z, tmp);
      if (tmp.d > 0.3 && tmp.d > w.dist * 0.6) { w.dx = (tmp.x - p.x) / tmp.d; w.dz = (tmp.z - p.z) / tmp.d; w.dist = tmp.d; }
    }
    return out;
  }
}

function over(d0: number, d1: number, thick: number, h0: number, h1: number) {
  if (h0 <= 0 && h1 <= 0) return 0;
  if (h0 <= 0) return Math.hypot(d0 + thick, h1) + Math.hypot(d1, h1) - (d0 + thick + d1);
  if (h1 <= 0) return Math.hypot(d0, h0) + Math.hypot(d1 + thick, h0) - (d0 + thick + d1);
  return Math.hypot(d0, h0) + Math.hypot(thick, h1 - h0) + Math.hypot(d1, h1) - (d0 + thick + d1);
}
