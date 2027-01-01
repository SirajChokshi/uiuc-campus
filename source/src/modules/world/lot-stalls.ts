import type { XZ } from '../../core/data.ts';
import type { Stall, Zone } from './areas.ts';
import type { Edge } from './graph.ts';
import type { Layout } from './layout.ts';
import { bbox, cellKey, clamp, inPoly, inRing, obb, segX } from './util.ts';

const W = 2.75, D = 5.4, DMIN = 4.7;
interface Way { ax: number; az: number; dx: number; dz: number; len: number; keep: number; e: Edge }
type Block = (x: number, y: number) => boolean;

function way(e: Edge, a: XZ, b: XZ, keep: number): Way {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
  return { ax: a[0], az: a[1], dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len, keep, e };
}
function wayDist(w: Way, x: number, z: number) {
  const t = clamp((x - w.ax) * w.dx + (z - w.az) * w.dz, 0, w.len);
  const ex = x - w.ax - w.dx * t, ez = z - w.az - w.dz * t;
  return Math.sqrt(ex * ex + ez * ez);
}
const blockedBy = (ws: Way[], x: number, z: number) => { for (const w of ws) if (wayDist(w, x, z) < w.keep) return true; return false; };

function runs(e: Edge): [XZ, XZ][] {
  const p = e.line.p, out: [XZ, XZ][] = [];
  for (let i = 0; i < p.length - 1;) {
    let j = i + 1;
    outer: while (j < p.length - 1) {
      const a = p[i], b = p[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.01) break;
      for (let k = i + 1; k <= j; k++) if (Math.abs(((p[k][0] - a[0]) * (b[1] - a[1]) - (p[k][1] - a[1]) * (b[0] - a[0])) / l) > 0.45) break outer;
      j++;
    }
    out.push([p[i], p[j]]); i = j;
  }
  return out;
}

function overlap(a: Stall, b: Stall) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > 40) return false;
  const ax = -Math.sin(a.yaw), az = -Math.cos(a.yaw), bx = -Math.sin(b.yaw), bz = -Math.cos(b.yaw);
  const reach = (s: Stall, fx: number, fz: number, x: number, z: number) => (Math.abs(fx * x + fz * z) * s.l + Math.abs(fx * z - fz * x) * s.w) / 2;
  const apart = (x: number, z: number) => Math.abs(dx * x + dz * z) > reach(a, ax, az, x, z) + reach(b, bx, bz, x, z) - 0.2;
  return !(apart(ax, az) || apart(-az, ax) || apart(bx, bz) || apart(-bz, bx));
}

class Cells {
  m = new Map<number, Stall[]>();
  add(s: Stall) { const k = cellKey(Math.floor(s.x / 6.5), Math.floor(s.z / 6.5)), l = this.m.get(k); if (l) l.push(s); else this.m.set(k, [s]); }
  some(x: number, z: number, f: (s: Stall) => boolean) {
    for (let a = Math.floor(x / 6.5) - 1, i = a + 2; a <= i; a++) for (let b = Math.floor(z / 6.5) - 1, j = b + 2; b <= j; b++) {
      const l = this.m.get(cellKey(a, b));
      if (l) for (const s of l) if (f(s)) return true;
    }
    return false;
  }
}

const inside = (z: Zone) => (x: number, y: number) => (z.index ? z.index.has(x, y) : inPoly(z.poly, x, y));

function alongAisles(L: Layout, z: Zone, solid: Block): Stall[] {
  const b = z.b, has = inside(z), edges = new Set<Edge>(), ways: Way[] = [], hosts: Way[] = [];
  for (const s of L.g.segs.box(b.minX - 20, b.minZ - 20, b.maxX + 20, b.maxZ + 20)) if (!s.e.hidden && !L.streets[s.e.i].prof) edges.add(s.e);
  let covered = 0;
  for (const e of [...edges].sort((p, q) => p.i - q.i)) {
    const host = e.cls === 'drive' && e.kind === 'service' && !/drive-through|driveway|alley|emergency/.test(e.tags.service ?? '');
    const keep = e.cls === 'drive' ? (host ? Math.min(e.hw, e.oneway ? 2.5 : 3) : e.hw + (e.rank > 1 ? 1.2 : 0.3)) : e.cls === 'rail' ? 6 : Math.max(e.hw, 0.8);
    const p = e.line.p;
    for (let k = 0; k < p.length - 1; k++) ways.push(way(e, p[k], p[k + 1], keep));
    if (!host) continue;
    for (const [A, B] of runs(e)) {
      const w = way(e, A, B, keep);
      if (w.len < 5) continue;
      let inn = 0;
      for (let t = 1.5; t < w.len; t += 3) {
        const x = w.ax + w.dx * t, y = w.az + w.dz * t;
        if (has(x, y) || has(x - w.dz * 5, y + w.dx * 5) || has(x + w.dz * 5, y - w.dx * 5)) inn += 3;
      }
      if (inn >= 5) { covered += inn; hosts.push(w); }
    }
  }
  if (covered < Math.max(10, Math.sqrt(z.size) * 0.5)) return [];
  hosts.sort((p, q) => q.len - p.len);
  const taken = new Cells(), out: Stall[] = [];
  for (const h of hosts) {
    const sg = h.dx > 0.01 || (Math.abs(h.dx) <= 0.01 && h.dz > 0) ? 1 : -1, phase = (h.ax * h.dx + h.az * h.dz) * sg;
    const first = ((sg > 0 ? -phase : phase) % W + W) % W, t0 = first + W / 2 < 0.8 ? first + W * 1.5 : first + W / 2;
    for (const side of [1, -1]) {
      const nx = -h.dz * side, nz = h.dx * side, yaw = Math.atan2(-nx, -nz), others: Way[] = [], parallel: Way[] = [];
      for (const w of ways) {
        if (w.e === h.e && Math.abs(w.dx * h.dx + w.dz * h.dz) >= 0.98) continue;
        const px = w.ax - h.ax, pz = w.az - h.az, qx = px + w.dx * w.len, qz = pz + w.dz * w.len;
        const u0 = px * h.dx + pz * h.dz, u1 = qx * h.dx + qz * h.dz, v0 = px * nx + pz * nz, v1 = qx * nx + qz * nz;
        if (Math.max(u0, u1) < -w.keep - 2 || Math.min(u0, u1) > h.len + w.keep + 2) continue;
        if (Math.max(v0, v1) > -w.keep && Math.min(v0, v1) < 13 + w.keep) others.push(w);
        if (w.e.cls === 'drive' && Math.max(v0, v1) > 8 && Math.min(v0, v1) < 25 && Math.abs(w.dx * h.dx + w.dz * h.dz) > 0.9) parallel.push(w);
      }
      const walks = others.filter((w) => w.e.cls !== 'drive'), depths: number[] = [];
      let gaps = 0;
      for (let k = 1; k <= 7; k++) {
        const t = (h.len * k) / 8, ox = h.ax + h.dx * t, oz = h.az + h.dz * t;
        let gap = 25;
        for (const w of parallel) {
          const den = nx * w.dz - nz * w.dx, ex = w.ax - ox, ez = w.az - oz, v = (ex * w.dz - ez * w.dx) / den, u = (ex * nz - ez * nx) / den;
          if (v > 8 && v < gap && u >= -0.5 && u <= w.len + 0.5) gap = v;
        }
        const limit = gap < 25 ? gap / 2 : 11;
        let v = 2.4;
        while (v < 5 && !has(ox + nx * v, oz + nz * v)) v += 0.25;
        if (v >= 5) continue;
        const free = (o: number) => has(ox + nx * o, oz + nz * o) && !blockedBy(walks, ox + nx * o, oz + nz * o);
        v = Math.max(v, 6);
        if (limit > 6 && !free(6)) continue;
        while (v < limit && free(v + 0.5)) v += 0.5;
        if (v < limit) { if (free(v + 0.25)) v += 0.25; v += 0.1; }
        if (v > 6.5) { depths.push(Math.min(v, limit)); gaps += gap < 25 && v >= limit ? 1 : -0.2; }
      }
      if (!depths.length) continue;
      depths.sort((p, q) => p - q);
      const shared = gaps > 3, room = depths[Math.floor(depths.length * 0.4)] - (shared ? 0 : 0.25);
      let mouth = clamp(room - D, h.e.oneway ? 2.3 : 2.6, h.keep + (shared ? 0.6 : 1.1));
      const len = Math.min(D, room - mouth);
      if (len < DMIN) continue;
      if (shared && room - mouth - len < 1.6) mouth = room - len;
      const mid = mouth + len / 2, cells: Stall[] = [];
      for (let t = t0; t < h.len - 0.8; t += W) {
        const s: Stall = { x: h.ax + h.dx * t + nx * mid, z: h.az + h.dz * t + nz * mid, yaw, w: W, l: len };
        if (!has(s.x, s.z)) continue;
        const near = others.length ? others.filter((w) => wayDist(w, s.x, s.z) < w.keep + 3) : others;
        let ok = !blockedBy(near, s.x, s.z) && !solid(s.x, s.z);
        for (let c = 0; ok && c < 6; c++) {
          const a = ((c >> 1) - 1) * (len / 2 - 0.2), q = c & 1 ? 1.05 : -1.05, x = s.x + nx * a + h.dx * q, y = s.z + nz * a + h.dz * q;
          ok = has(x, y) && !blockedBy(near, x, y) && !solid(x, y);
        }
        if (ok && !taken.some(s.x, s.z, (o) => overlap(o, s))) cells.push(s);
      }
      if (cells.length < 2) continue;
      if (side > 0) cells.reverse();
      for (const s of cells) { taken.add(s); out.push(s); }
    }
  }
  return out;
}

function clearOf(list: Stall[], z: Zone, open: XZ[][]): Stall[] {
  const near = open.filter((r) => { const b = bbox(r); return b.minX < z.b.maxX && b.maxX > z.b.minX && b.minZ < z.b.maxZ && b.maxZ > z.b.minZ; });
  if (!near.length) return list;
  return list.filter((s) => {
    const fx = -Math.sin(s.yaw) * s.l / 2, fz = -Math.cos(s.yaw) * s.l / 2, k = s.w / s.l;
    const c: XZ[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, q]) => [s.x + fx * a - fz * k * q, s.z + fz * a + fx * k * q]);
    return !near.some((r) => c.some((p) => inRing(r, p[0], p[1])) || r.some((p, i) => inRing(c, p[0], p[1]) || c.some((q, j) => segX(p, r[(i + 1) % r.length], q, c[(j + 1) % 4]))));
  });
}

function bay(L: Layout, z: Zone) {
  if (z.size >= 3000 || obb(z.a.polygon[0]).hw >= 6.5) return false;
  const b = z.b;
  return L.g.segs.box(b.minX - 22, b.minZ - 22, b.maxX + 22, b.maxZ + 22).some((s) => s.e.cls === 'drive' && s.e.rank > 1);
}

export function layStalls(L: Layout, z: Zone, grid: Stall[], solid: Block, open: XZ[][] = []): Stall[] {
  if (z.size < 60 || z.size > 400000 || z.a.tags?.access === 'no' || (!grid.length && bay(L, z))) return grid;
  const aisles = clearOf(alongAisles(L, z, solid), z, open);
  return aisles.length >= 4 && aisles.length > grid.length * 1.1 ? aisles : grid;
}
