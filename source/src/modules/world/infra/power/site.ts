import type { Bounds, Building, XZ } from '../../../../core/data.ts';
import type { Edge } from '../../graph.ts';
import { RAIL_H, ROAD_Y } from '../../layout.ts';
import type { Item } from '../../props.ts';
import { Grid, area, bbox, chunkId, clamp, inRing, lerp, segX } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';
import type { Body } from '../types.ts';
import { droop } from './geom.ts';

export interface House { b: Building; ring: XZ[]; box: Bounds;   eave: number; top: number; size: number }

const GUESS: Record<string, number> = { house: 4.5, utility: 3.2, canopy: 3.5, residential: 12, academic: 14, dorm: 14 };

export class Grounds {
  p: InfraPlan;
  private list: House[] | null = null;
  private trees: Grid<XZ> | null = null;
  private index: Grid<House> | null = null;
  private lost: Set<Item> | null = null;
  private fill: { b: Body & { type: 'mesh' }; m?: { pos: number[]; idx: number[] } }[];

  constructor(p: InfraPlan) {
    this.p = p;
    this.fill = p.bodies.flatMap((b) => (b.type === 'mesh' && b.walk ? [{ b }] : []));
  }
  get all() { if (!this.list) this.survey(); return this.list!; }
  private get houses() { if (!this.index) this.survey(); return this.index!; }
  private survey() {
    const p = this.p, roofs = p.input.roofs, M = p.M, all: House[] = (this.list = []), houses = (this.index = new Grid<House>(32));
    M.input.buildings.forEach((b, i) => {
      const ring = b.polygon?.[0];
      if (!ring || ring.length < 3) return;
      const box = bbox(ring);
      let eave = roofs?.[i * 2], top = roofs?.[i * 2 + 1];
      if (eave === undefined || top === undefined) { eave = (b.baseY ?? M.t.at(ring[0][0], ring[0][1])) + (b.height ?? GUESS[b.kind] ?? 8); top = eave + 1.5; }
      const h = { b, ring, box, eave, top, size: Math.abs(area(ring)) };
      all.push(h); houses.addB(h, box, 3);
    });
  }

  gone(it: Item | undefined) {
    if (!it) return false;
    if (!this.lost) this.lost = this.p.input.lost ? new Set(this.p.input.lost.map((i) => this.p.M.F.items[i])) : new Set();
    return this.lost.has(it);
  }

  footing(x: number, z: number, g = this.p.ground(x, z)) {
    let top = g;
    for (const f of this.fill) {
      if (Math.abs(f.b.x - x) > 30 || Math.abs(f.b.z - z) > 30) continue;
      const { pos: q, idx } = (f.m ??= f.b.make());
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = q[b] - q[a], uz = q[b + 2] - q[a + 2], vx = q[c] - q[a], vz = q[c + 2] - q[a + 2];
        const den = ux * vz - uz * vx, dx = x - q[a], dz = z - q[a + 2];
        if (Math.abs(den) < 1e-9) continue;
        const u = (dx * vz - dz * vx) / den, v = (ux * dz - uz * dx) / den;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const y = q[a + 1] + u * (q[b + 1] - q[a + 1]) + v * (q[c + 1] - q[a + 1]);
        if (y > top && y < g + 3) top = y;
      }
    }
    return top;
  }

  housesNear(x: number, z: number, r: number) { return this.houses.near(x, z, r); }
  houseAt(x: number, z: number): House | undefined {
    for (const h of this.houses.at(x, z)) if (x >= h.box.minX && x <= h.box.maxX && z >= h.box.minZ && z <= h.box.maxZ && inRing(h.ring, x, z)) return h;
    return undefined;
  }
  inHouse(x: number, z: number, pad = 0) {
    if (!pad) return !!this.houseAt(x, z);
    for (const h of this.houses.at(x, z)) {
      if (x < h.box.minX - pad || x > h.box.maxX + pad || z < h.box.minZ - pad || z > h.box.maxZ + pad) continue;
      if (inRing(h.ring, x, z) || near(h.ring, x, z).d < pad) return true;
    }
    return false;
  }
  crossed(a: XZ, b: XZ, skip?: House): { h: House; t: number }[] {
    const out: { h: House; t: number }[] = [];
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    for (const h of this.houses.box(x0, z0, x1, z1)) {
      if (h === skip || h.box.maxX < x0 || h.box.minX > x1 || h.box.maxZ < z0 || h.box.minZ > z1) continue;
      let t = inRing(h.ring, a[0], a[1]) ? 0 : 2;
      for (let i = 0, j = h.ring.length - 1; i < h.ring.length; j = i++) { const c = segX(a, b, h.ring[j], h.ring[i]); if (c && c[0] < t) t = c[0]; }
      if (t <= 1) out.push({ h, t });
    }
    return out;
  }

  onWay(x: number, z: number, pad: number, rail = 2.5) {
    const L = this.p.M.L;
    for (const c of L.cover.at(x, z)) {
      const e = c.st.e;
      if (e.cls === 'drive' || e.hidden) continue;
      const d = e.line.probe(c.k, x, z).d;
      if (e.cls === 'rail' ? d < Math.max(e.hw, rail) + pad : d < e.hw + pad) return true;
    }
    return false;
  }
  crowded(x: number, z: number, r: number) {
    for (const it of this.p.M.F.byChunk.get(chunkId(x, z)) ?? []) if (Math.abs(it.x - x) < r && Math.abs(it.z - z) < r && !this.p.took.cleared.has(it) && !this.p.took.hidden.has(it)) return true;
    return false;
  }
  forget() { this.trees = this.list = this.index = null; }
  tree(x: number, z: number, r: number) {
    if (!this.trees) { this.trees = new Grid(16); for (const q of this.p.M.input.props) if (q?.kind === 'tree' && q.at) this.trees.add(q.at, q.at[0], q.at[1]); }
    return this.trees.some(x, z, r, (q) => Math.hypot(q[0] - x, q[1] - z) < r);
  }
  ok(x: number, z: number, r: number, loose = false) {
    const M = this.p.M;
    if (M.L.onRoad(x, z, r + (loose ? 0.3 : 0.6)) || this.inHouse(x, z, r + 0.6) || this.p.claimed(x, z)) return false;
    const zn = M.zones.at(x, z);
    if (zn && (zn.water || (!loose && /pitch|track/.test(zn.a.kind)))) return false;
    if (this.onWay(x, z, loose ? 0 : r * 0.5, loose ? 2.8 : 3.6)) return false;
    if (!loose && (M.L.band(x, z)?.key === 'sidewalk' || this.tree(x, z, r + 1))) return false;
    return true;
  }
  settle(at: XZ, r: number, reach = 12, along?: XZ, surveyed = false): XZ {
    if (this.ok(at[0], at[1], r, surveyed)) return at;
    const base = along ? Math.atan2(along[1], along[0]) : 0;
    for (const loose of surveyed ? [true] : [false, true]) {
      for (let d = 1.5; d <= reach; d += 1.5) {
        const n = Math.max(8, Math.round(d * 2.5));
        for (let i = 0; i < n; i++) {
          const k = Math.floor(i / 2), turn = Math.ceil(k / 2) * (k % 2 ? 1 : -1);
          const a = base + (i % 2) * Math.PI + (turn / n) * Math.PI * 2;
          const q: XZ = [at[0] + Math.cos(a) * d, at[1] + Math.sin(a) * d];
          if (this.ok(q[0], q[1], r, loose)) return q;
        }
      }
    }
    return at;
  }

  under(a: XZ, b: XZ, c: Clear, half = 0, step = 4, last = 1): [number, number][] {
    const M = this.p.M, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, n = Math.max(2, Math.ceil(L / step));
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]), out: [number, number][] = [];
    const base = Math.max(c.open, c.walk);
    for (let i = 1; i < n && i / n <= last; i++) out.push([i / n, M.t.at(a[0] + (dx * i) / n, a[1] + (dz * i) / n) + 0.2 + base]);
    const deck = (e: Edge, s: number, x: number, z: number) => { const st = M.L.streets[e.i]; return st?.prof ? M.L.deck(st, s) : M.t.at(x, z); };
    const pad = half + 14;
    for (const sg of M.g.segs.box(x0 - pad, z0 - pad, x1 + pad, z1 + pad)) {
      const e = sg.e, k = sg.k;
      if (e.hidden) continue;
      const p = e.line.p[k], q = e.line.p[k + 1], st = e.cls === 'walk' ? M.L.streets[e.i] : undefined;
      if (e.cls === 'walk' && !st?.prof) continue;
      const w = e.hw + half + (e.cls === 'drive' ? 1 : 0);
      if (Math.max(p[0], q[0]) < x0 - w || Math.min(p[0], q[0]) > x1 + w || Math.max(p[1], q[1]) < z0 - w || Math.min(p[1], q[1]) > z1 + w) continue;
      const need = e.cls === 'rail' ? c.rail + RAIL_H : (e.cls === 'walk' ? c.walk : e.rank < 3 ? c.drive : c.road) + ROAD_Y;
      const room = Math.max(e.hw + half, 0.5);
      const hit = segX(a, b, p, q), i0 = Math.max(0, Math.floor(((Math.min(this.along(a, dx, dz, L, p), this.along(a, dx, dz, L, q)) - room) / L) * n));
      const i1 = Math.min(n, Math.ceil(((Math.max(this.along(a, dx, dz, L, p), this.along(a, dx, dz, L, q)) + room) / L) * n));
      if (hit && hit[0] <= last) out.push([hit[0], deck(e, lerp(e.line.s[k], e.line.s[k + 1], hit[1]), a[0] + dx * hit[0], a[1] + dz * hit[0]) + need]);
      for (let i = i0; i <= i1; i++) {
        const u = i / n;
        if (u > last) break;
        const x = a[0] + dx * u, z = a[1] + dz * u, h = e.line.probe(k, x, z);
        if (h.d <= room) out.push([u, deck(e, h.s, x, z) + need]);
        else if (hit && Math.abs(u - hit[0]) * L < room + step) {
          const v = clamp(hit[0] + Math.sign(u - hit[0]) * (room / L), 0, 1);
          if (v <= last) out.push([v, deck(e, h.s, x, z) + need]);
        }
      }
    }
    const lines: [XZ, XZ][] = [[a, b]];
    if (half) for (const s of [-1, 1]) { const ox = (-dz / L) * half * s, oz = (dx / L) * half * s; lines.push([[a[0] + ox, a[1] + oz], [b[0] + ox, b[1] + oz]]); }
    for (const [p, q] of lines) for (const { h, t } of this.crossed(p, q)) {
      const f = h.top + c.roof;
      if (t <= last) out.push([t, f]);
      for (let i = Math.ceil(t * n); i < n && i / n <= last; i++) if (inRing(h.ring, p[0] + (dx * i) / n, p[1] + (dz * i) / n)) out.push([i / n, f]);
    }
    return out;
  }
  private along(a: XZ, dx: number, dz: number, L: number, p: XZ) { return ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L; }
}

export interface Clear { open: number; walk: number; drive: number; road: number; rail: number; roof: number }

export function shortfall(under: [number, number][], ya: number, yb: number, sag: number): { d: number; u: number } {
  let d = 0, u = 0.5;
  for (const [t, f] of under) { const s = f - (lerp(ya, yb, t) - sag * droop(t)); if (s > d) { d = s; u = t; } }
  return { d, u };
}

export function lift(under: [number, number][], ya: number, yb: number, sag: number, fixA: boolean, fixB: boolean, capA: number, capB: number): [number, number] {
  const a0 = ya, b0 = yb;
  for (let i = 0; i < 4; i++) {
    const { d, u } = shortfall(under, ya, yb, sag);
    if (d < 0.01) break;
    const A = !fixA && ya < a0 + capA - 0.01, B = !fixB && yb < b0 + capB - 0.01;
    if (A && B) { ya += d + 0.02; yb += d + 0.02; }
    else if (A) ya += (d + 0.02) / Math.max(1 - u, 0.15);
    else if (B) yb += (d + 0.02) / Math.max(u, 0.15);
    else break;
    ya = clamp(ya, a0, a0 + capA); yb = clamp(yb, b0, b0 + capB);
  }
  return [ya, yb];
}

export function near(r: XZ[], x: number, z: number, inset = 0) {
  let d = Infinity, at: XZ = r[0], i0 = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[i + 1 < r.length ? i + 1 : 0], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.sqrt(dx * dx + dz * dz) || 1e-9;
    const m = Math.min(inset, l / 2), t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l, m, l - m) / l, px = a[0] + dx * t, pz = a[1] + dz * t, e = (x - px) ** 2 + (z - pz) ** 2;
    if (e < d) { d = e; at = [px, pz]; i0 = i; }
  }
  return { d: Math.sqrt(d), at, i: i0 };
}
