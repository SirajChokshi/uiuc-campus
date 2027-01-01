import type { Bounds, XZ } from '../../../../core/data.ts';
import { triangulate } from '../../areas.ts';
import { clipHalf, dist, edgeDist, inRing, noise, obb, obbPt } from '../../util.ts';
import type { Kit } from '../kit.ts';
import { sizeOf, type Gear } from './gear.ts';
import { dir2 } from './geom.ts';
import type { Grounds } from './site.ts';

const STONE = 0x9c968d, LANE = 0xb3aa9c, TRENCH = 0xe0dcd6;

function open(G: Grounds, ring: XZ[], gear: Gear[], x: number, z: number, m: number) {
  if (!inRing(ring, x, z) || edgeDist([ring], x, z) < 1 || G.inHouse(x, z, m)) return false;
  for (const g of gear) {
    if (Math.abs(g.f.x - x) > 40 || Math.abs(g.f.z - z) > 40) continue;
    const [hx, hz] = sizeOf(g), [u, v] = g.f.local(x, z);
    if (Math.abs(u) < hx + m && Math.abs(v) < hz + m) return false;
  }
  return true;
}

function lanes(G: Grounds, ring: XZ[], gear: Gear[], gates: XZ[], half: number): [XZ, XZ][] {
  const o = obb(ring), out: { a: XZ; b: XZ; len: number; off: number; axis: number }[] = [];
  const walk = (p: XZ, d: XZ) => { let t = 1.5; while (t < 160 && open(G, ring, gear, p[0] + d[0] * (t + 1.5), p[1] + d[1] * (t + 1.5), half)) t += 1.5; return t; };
  const res: [XZ, XZ][] = [];
  for (const g of gates) {
    let best = 0, way: XZ = [0, 0];
    for (const d of [[o.ux, o.uz], [-o.ux, -o.uz], [-o.uz, o.ux], [o.uz, -o.ux]] as XZ[]) { const t = walk(g, d); if (t > best) { best = t; way = d; } }
    if (best > 8) res.push([g, [g[0] + way[0] * best, g[1] + way[1] * best]]);
  }
  const S = 2.5, nu = Math.floor((o.hl * 2) / S), nv = Math.floor((o.hw * 2) / S), clear = new Uint8Array((nu + 1) * (nv + 1));
  const box = gear.map((g) => ({ f: g.f, s: sizeOf(g) })), cell = (i: number, j: number) => obbPt(o, -o.hl + i * S, -o.hw + j * S);
  for (let i = 1; i < nu; i++) for (let j = 1; j < nv; j++) {
    const [x, z] = cell(i, j);
    if (box.some(({ f, s }) => { if (Math.abs(f.x - x) > s[0] + s[1] + half || Math.abs(f.z - z) > s[0] + s[1] + half) return false; const [u, v] = f.local(x, z); return Math.abs(u) < s[0] + half && Math.abs(v) < s[1] + half; })) continue;
    if (inRing(ring, x, z) && edgeDist([ring], x, z) > half && !G.houseAt(x, z)) clear[i * (nv + 1) + j] = 1;
  }
  for (const axis of [0, 1]) {
    const N = axis ? nv : nu, M = axis ? nu : nv, at = (u: number, v: number) => (axis ? cell(v, u) : cell(u, v));
    for (let v = 1; v < M; v++) {
      let start = NaN;
      for (let u = 0; u <= N; u++) {
        const free = clear[axis ? v * (nv + 1) + u : u * (nv + 1) + v] === 1;
        if (free && Number.isNaN(start)) start = u;
        else if (!free && !Number.isNaN(start)) { const len = (u - 1 - start) * S; if (len > 16) out.push({ a: at(start, v), b: at(u - 1, v), len, off: v, axis }); start = NaN; }
      }
    }
  }
  const kept: typeof out = [];
  for (const l of out.sort((p, q) => q.len - p.len)) {
    if (kept.length >= 1 + Math.floor((o.hl * o.hw) / 2500)) break;
    if (kept.some((k) => k.axis === l.axis && Math.abs(k.off - l.off) * S < 18)) continue;
    if (!gear.some((g) => Math.hypot(g.f.x - (l.a[0] + l.b[0]) / 2, g.f.z - (l.a[1] + l.b[1]) / 2) < 25)) continue;
    kept.push(l); res.push([l.a, l.b]);
  }
  return res;
}

export function fileGround(G: Grounds, y: { ring: XZ[]; box: Bounds; size: number; gear: Gear[]; gates: XZ[] }) {
  const p = G.p, M = p.M, tri = triangulate([y.ring]);
  let lift = 0.05;
  for (const [x, z] of tri.pts) lift = Math.max(lift, Math.min(0.2, M.ground(x, z, -1e9).y - M.t.at(x, z) + 0.02));
  const feet = y.gear.filter((g) => g.kind === 'xfmr' || g.kind === 'breaker' || g.kind === 'house' || g.kind === 'lineup').map((g) => ({ g, s: sizeOf(g) }));
  const shade = (x: number, z: number) => {
    let k = 0.72 + noise(x / 14, z / 14, 3) * 0.18 + noise(x / 4, z / 4, 7) * 0.1 + noise(x / 40, z / 40, 11) * 0.1;
    k *= 0.82 + 0.18 * Math.min(1, edgeDist([y.ring], x, z) / 2.5);
    for (const { g, s } of feet) {
      if (Math.abs(g.f.x - x) > s[0] + s[1] + 3 || Math.abs(g.f.z - z) > s[0] + s[1] + 3) continue;
      const [u, v] = g.f.local(x, z), d = Math.max(Math.abs(u) - s[0], Math.abs(v) - s[1]);
      if (d < 3) k *= 0.82 + 0.18 * Math.max(0, d / 3);
    }
    return Math.min(1.1, k);
  };
  const vert = (k: Kit, x: number, z: number, up: number, f: number, s = 0.75) => {
    const i = k.gv(x, M.t.at(x, z) + lift + up, z, x * s, z * s);
    for (let c = 0; c < 3; c++) k.col[i * 4 + c] = Math.min(255, k.col[i * 4 + c] * f);
    return i;
  };
  const ways = y.size > 900 ? lanes(G, y.ring, y.gear, y.gates, 1.6) : [];
  const trenches: [XZ, XZ][] = [], house = y.gear.find((g) => g.kind === 'house');
  if (house) for (const g of y.gear.filter((q) => q.kind === 'breaker').slice(0, 6)) {
    const [u, v] = house.f.local(g.f.x, g.f.z), a = house.f.XZ(0, 0), c = house.f.XZ(0, v);
    trenches.push([a, c], [c, house.f.XZ(u, v)]);
  }

  p.area(y.box, (o, clip) => {
    const k = o.flat.paint('yards', STONE, 1, 0), step = o.lod ? 24 : o.quality === 'low' ? 10 : 4, up = o.lod ? 0.1 : 0;
    const memo = new Map<number, number>();
    for (let i = 0; i < tri.idx.length; i += 3) {
      let q: number[][] = [0, 1, 2].map((j) => tri.pts[tri.idx[i + j]]);
      q = clipHalf(clipHalf(clipHalf(clipHalf(q, 1, 0, clip.minX), -1, 0, -clip.maxX), 0, 1, clip.minZ), 0, -1, -clip.maxZ);
      if (q.length < 3) continue;
      const xs = q.map((v) => v[0]), zs = q.map((v) => v[1]);
      for (let cx = Math.floor(Math.min(...xs) / step) * step; cx < Math.max(...xs); cx += step) {
        const col = clipHalf(clipHalf(q, 1, 0, cx), -1, 0, -cx - step);
        if (col.length < 3) continue;
        for (let cz = Math.floor(Math.min(...zs) / step) * step; cz < Math.max(...zs); cz += step) {
          const cell = clipHalf(clipHalf(col, 0, 1, cz), 0, -1, -cz - step);
          const ids = cell.map(([x, z]) => {
            const key = Math.round(x * 100) * 1e6 + Math.round(z * 100);
            let id = memo.get(key);
            if (id === undefined) memo.set(key, (id = vert(k, x, z, up, shade(x, z))));
            return id;
          });
          for (let j = 1; j + 1 < ids.length; j++) k.up(ids[0], ids[j], ids[j + 1]);
        }
      }
    }
    const mine = (a: XZ) => a[0] >= clip.minX && a[0] < clip.maxX && a[1] >= clip.minZ && a[1] < clip.maxZ;
    const strip = (a: XZ, b: XZ, prof: number[][], h: number, seg: number, wobble: number, uv: number) => {
      const d = dir2(a, b), n = Math.max(1, Math.ceil(dist(a, b) / seg));
      let prev: number[] = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n, cx = a[0] + (b[0] - a[0]) * u, cz = a[1] + (b[1] - a[1]) * u, end = Math.min(1, Math.min(u, 1 - u) * dist(a, b) / 3 + (h > 0.02 ? 1 : 0.25));
        const row = prof.map(([off, f]) => { const e = off + (Math.abs(off) > 1.5 ? (noise(cx / 3, cz / 3 + off, 5) - 0.5) * wobble : 0); return vert(k, cx - d[1] * e * end, cz + d[0] * e * end, up + h, f * (0.92 + noise(cx / 5, cz / 5 + off, 9) * 0.16), uv); });
        if (i) for (let j = 0; j + 1 < row.length; j++) { k.up(prev[j], prev[j + 1], row[j + 1]); k.up(prev[j], row[j + 1], row[j]); }
        prev = row;
      }
    };
    for (const [a, b] of ways) {
      if (!mine([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) continue;
      k.paint('yards', LANE, 1.05, 0);
      strip(a, b, o.lod || o.quality === 'low' ? [[-1.8, 1], [1.8, 1]] : [[-2.3, 0.72], [-1.7, 0.98], [-1.15, 0.84], [-0.85, 0.8], [-0.5, 1], [0.5, 1], [0.85, 0.8], [1.15, 0.84], [1.7, 0.98], [2.3, 0.72]], 0.012, o.lod ? 20 : 3, 0.6, 1.6);
    }
    if (!o.lod) for (const [a, b] of trenches) {
      if (dist(a, b) < 1 || !mine([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) continue;
      k.paint('concrete', TRENCH, 0.75, 0.4);
      strip(a, b, [[-0.5, 0.8], [-0.45, 1], [0.45, 1], [0.5, 0.8]], 0.03, 6, 0, 1);
      const d = dir2(a, b), L = dist(a, b);
      k.paint('concrete', TRENCH, 0.4, 0);
      for (let t = 1; t < L; t += 1.2) { const P = (s: number, l: number) => vert(k, a[0] + d[0] * s - d[1] * l, a[1] + d[1] * s + d[0] * l, 0.036, 1, 1), A = P(t, -0.45), B = P(t, 0.45), C = P(t + 0.03, 0.45), D = P(t + 0.03, -0.45); k.up(A, B, C); k.up(A, C, D); }
    }
  });
}
