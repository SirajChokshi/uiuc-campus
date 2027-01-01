import { SURF, pt2, type City, type Door, type P3, type Site, type XZ } from './_api.ts';

const ID = 'osm:way/1373383453';
const SLAB = { s: SURF.concrete, c: 0xa9a59c }, JOINT = { s: SURF.concrete, c: 0x86837c };
const MAX = 19, FLARE = 0.8, LIFT = 0.035;

interface Drive { o: Door; hw: number;   len: number;   cap?: XZ;   gap(s: number, t: number): number }
const drives = new WeakMap<Door, Drive>();

const ease = (v: number) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c); };
const across = (d: Drive, u: number, t: number) => d.o.s + u * (d.hw + FLARE * ease((t - d.len + 2.4) / 2.1));

function plan(city: City, o: Door): Drive | undefined {
  const e = o.wall.e, [x, z] = pt2(e, o.s), hit = city.geo.nearestRoad(x, z, MAX + 6);
  if (!hit) return undefined;
  const road = hit.road, half = (road.width || 8) / 2;
  const gap = (s: number, t: number) => { const h = city.geo.nearestRoad(...pt2(e, s, t), MAX + 6, (r) => r === road); return h ? h.dist - half : MAX; };
  const off = (hit.x - x) * e.tx + (hit.z - z) * e.tz, out = (hit.x - x) * e.nx + (hit.z - z) * e.nz;
  const d: Drive = { o, hw: o.w / 2 + 0.3, len: out - half, gap, cap: Math.abs(off) > 0.8 ? [hit.x, hit.z] : undefined };
  return d.len > 4 && d.len < MAX ? d : undefined;
}

export default {
  id: ID,
  keepCorrections: true,
  arrange(city, model) {
    const aprons = (city.geo.world as { garageAprons?: [string, [number, number]][] }).garageAprons ?? [];
    for (const o of model.doors ?? []) {
      if (o.kind !== 'garage' || aprons.some(([id, p]) => id === ID && Math.hypot(p[0] - o.src.at[0], p[1] - o.src.at[1]) < 1.5)) continue;
      const d = plan(city, o);
      if (d) drives.set(o, d);
    }
  },
  draw(k) {
    for (const o of k.doors) {
      const d = drives.get(o);
      if (!d) continue;
      const e = o.wall.e, cols = k.lod === 0 ? 6 : k.lod === 1 ? 3 : 1, rows = k.lod === 0 ? Math.ceil(d.len / 0.8) : k.lod === 1 ? 5 : 2;
      const G = (p: XZ) => k.groundY(p[0], p[1]);
      const grid: P3[][] = [];
      for (let c = 0; c <= cols; c++) {
        const u = (2 * c) / cols - 1, line: P3[] = [];
        let end = d.len, on = (t: number): XZ => pt2(e, across(d, u, t), t);
        if (d.cap) {
          const [cx, cz] = d.cap, [x0, z0] = pt2(e, o.s), mid = Math.atan2(z0 - cz, x0 - cx), r0 = Math.hypot(x0 - cx, z0 - cz);
          const turn = Math.sign(Math.cos(mid) * e.tz - Math.sin(mid) * e.tx), ang = mid + (turn * u * d.hw * 0.95) / (r0 - d.len);
          const [rx, rz] = [Math.cos(ang), Math.sin(ang)], R = r0 - d.len, [mx, mz] = [cx + rx * R, cz + rz * R];
          const [sx, sz] = pt2(e, o.s + u * d.hw), L = d.len * 0.45;
          on = (t) => {
            if (t >= end) return [mx - rx * (t - end), mz - rz * (t - end)];
            const f = t / end, g = 1 - f, A = g * g * g, B = 3 * g * g * f, C = 3 * g * f * f, D = f * f * f;
            return [A * sx + B * (sx + e.nx * L) + C * (mx + rx * L) + D * mx, A * sz + B * (sz + e.nz * L) + C * (mz + rz * L) + D * mz];
          };
        } else {
          end = d.len - 2;
          while (end < d.len + 5 && d.gap(across(d, u, end), end) > 0) end += 0.05;
        }
        const base = G(on(end - 0.9));
        let stop = end, lip = end + 0.35, curb = false;
        for (let t = end - 0.8; !d.cap && t < end + 0.1; t += 0.05) if (G(on(t)) - base > 0.1) { stop = t + 0.12; lip = t + 0.17; curb = true; break; }
        for (let r = 0; r <= rows; r++) {
          const t = (stop * r) / rows, [x, z] = on(t), q = Math.min(t, end - 0.6), step = Math.min(0.5, stop / rows / 2);
          line.push([x, Math.max(G(on(q)), G(on(Math.max(0, q - step))), G(on(Math.min(end - 0.6, q + step)))) + LIFT, z]);
        }
        const [lx, lz] = on(lip);
        line.push([lx, curb ? line[rows][1] : k.groundY(lx, lz) - 0.01, lz]);
        grid.push(line);
      }
      k.m.paint(SLAB);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows + 1; r++) k.m.faceTo([grid[c][r], grid[c + 1][r], grid[c + 1][r + 1], grid[c][r + 1]], 0, 1, 0);
      if (k.lod > 0) continue;
      const low = (p: P3): P3 => [p[0], p[1] - 0.4, p[2]];
      for (const [c, side] of [[0, -1], [cols, 1]]) for (let r = 0; r < rows + 1; r++) k.m.faceTo([grid[c][r], grid[c][r + 1], low(grid[c][r + 1]), low(grid[c][r])], e.tx * side, 0, e.tz * side);
      if (!k.close || d.cap) continue;
      k.m.paint(JOINT);
      const up = (p: P3, q: P3, f: number): P3 => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f + 0.006, p[2] + (q[2] - p[2]) * f];
      const m = cols / 2;
      for (let r = 0; r < rows - 2; r++) {
        k.m.faceTo([up(grid[m][r], grid[m - 1][r], 0.025), up(grid[m][r], grid[m + 1][r], 0.025), up(grid[m][r + 1], grid[m + 1][r + 1], 0.025), up(grid[m][r + 1], grid[m - 1][r + 1], 0.025)], 0, 1, 0);
        if (r % 4 === 3) for (let c = 0; c < cols; c++) k.m.faceTo([up(grid[c][r], grid[c][r + 1], 0), up(grid[c + 1][r], grid[c + 1][r + 1], 0), up(grid[c + 1][r], grid[c + 1][r + 1], 0.05), up(grid[c][r], grid[c][r + 1], 0.05)], 0, 1, 0);
      }
    }
  },
} satisfies Site;
