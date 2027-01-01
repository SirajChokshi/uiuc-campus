
import type { Bounds, XZ } from '../../../../core/data.ts';
import { triangulate, zoneTri, type Zone } from '../../areas.ts';
import { cellOf, convex, inCell, inside, overlap, without, type Cell } from '../../cuts/shape.ts';
import { hwAt, sideW, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { L } from '../../surfaces.ts';
import { Grid, area, bbox, clamp, clipHalf, dist, inPoly, lerp, noise, smooth } from '../../util.ts';

interface Rim {
  x: number; z: number; mx: number; mz: number;
  g: number; lift: number; top: number;
  run: number; berm: number;
}
interface Edge { a: Rim; b: Rim; nx: number; nz: number; layer: number; tint: number }

const TOE = 0.16, SHELF = 0.5;
const UNDER = 0.05;
const KNEES = [0, 0.3, 0.65, 1];

const inZone = (z: Zone, x: number, y: number) => x >= z.b.minX && x <= z.b.maxX && y >= z.b.minZ && y <= z.b.maxZ && (z.index ? z.index.has(x, y) : inPoly(z.poly, x, y));
const owns = (b: Bounds, x: number, z: number) => x >= b.minX && x < b.maxX && z >= b.minZ && z < b.maxZ;
const SOFT = new Set<number>([L.grass, L.dirt, L.mulch, L.sand, L.gravel, L.crops, L.turf]);

function convexParts({ pts, idx }: { pts: XZ[]; idx: number[] }): XZ[][] {
  const parts: number[][] = [], owner = new Map<number, number[]>(), key = (a: number, b: number) => a * 1e6 + b;
  for (let i = 0; i < idx.length; i += 3) {
    const r = [idx[i], idx[i + 1], idx[i + 2]], a = area(r.map((q) => pts[q]));
    if (Math.abs(a) < 1e-6) continue;
    if (a < 0) r.reverse();
    parts.push(r);
    r.forEach((q, k) => owner.set(key(q, r[(k + 1) % 3]), r));
  }
  const alive = new Set(parts);
  for (const r of parts) {
    if (!alive.has(r)) continue;
    for (let again = true; again && r.length < 10;) {
      again = false;
      for (let k = 0; k < r.length; k++) {
        const a = r[k], b = r[(k + 1) % r.length], o = owner.get(key(b, a));
        if (!o || o === r) continue;
        const j = o.indexOf(a), joined = [...r.slice(0, k + 1)];
        for (let q = 1; q < o.length - 1; q++) joined.push(o[(j + q) % o.length]);
        joined.push(...r.slice(k + 1));
        if (!convex(joined.map((q) => pts[q]))) continue;
        alive.delete(o); owner.delete(key(a, b)); owner.delete(key(b, a));
        r.length = 0; r.push(...joined);
        r.forEach((q, n) => owner.set(key(q, r[(n + 1) % r.length]), r));
        again = true; break;
      }
    }
  }
  return parts.filter((r) => alive.has(r)).map((r) => r.map((q) => pts[q]));
}

const foot = (r: Rim, level: number) => (r.run <= 0 ? r.top : Math.min(r.top, level - 0.01 + Math.min(0.1, r.top - level) * (1 - smooth(0, 0.8, r.run))));
function inner(r: Rim, level: number, d: number) {
  const lo = foot(r, level);
  if (d >= r.run) return lerp(lo, level - TOE, clamp((d - r.run) / SHELF, 0, 1));
  const u = d / r.run;
  let k = 0;
  while (k < KNEES.length - 2 && u > KNEES[k + 1]) k++;
  const h = (q: number) => lerp(r.top, lo, q * 0.6 + (smooth(0, 1.15, q) * 0.4) / smooth(0, 1.15, 1));
  return lerp(h(KNEES[k]), h(KNEES[k + 1]), (u - KNEES[k]) / (KNEES[k + 1] - KNEES[k]));
}
const BERM = [0, 0.25, 0.6, 1];
function outer(r: Rim, o: number, g: number) {
  const base = g + r.lift;
  if (r.berm <= 0 || o >= r.berm) return base;
  const u = o / r.berm, h = (q: number) => Math.max(base, lerp(r.top, base, smooth(0.1, 1, q)));
  let k = 0;
  while (k < BERM.length - 2 && u > BERM[k + 1]) k++;
  return lerp(h(BERM[k]), h(BERM[k + 1]), (u - BERM[k]) / (BERM[k + 1] - BERM[k]));
}
const mix = (a: Rim, b: Rim, t: number): Rim => (t < 1e-4 ? a : t > 1 - 1e-4 ? b : {
  x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), mx: lerp(a.mx, b.mx, t), mz: lerp(a.mz, b.mz, t),
  g: lerp(a.g, b.g, t), lift: lerp(a.lift, b.lift, t), top: lerp(a.top, b.top, t), run: lerp(a.run, b.run, t), berm: lerp(a.berm, b.berm, t),
});

export class Bed {
  z: Zone;
  level: number;
  M: Model;
  cells: Cell[] = [];
  grid = new Grid<Cell>(16);
  held: Cell[] = [];
  private kept = new Grid<Cell>(16);
  edges: Edge[] = [];
  rims = new Grid<Edge>(4);
  skirts: number[][] = [];
  dry = new Grid<Cell>(8);

  constructor(M: Model, z: Zone) {
    this.M = M; this.z = z; this.level = z.level;
    this.hold();
    const own = convexParts(zoneTri(z));
    for (const p of own) {
      const b = bbox(p), hs = this.held.filter((h) => overlap(h.b, b));
      for (const q of hs.length ? without(hs, p) : [p]) {
        if (q.length < 3 || Math.abs(area(q as XZ[])) < 0.002) continue;
        const c = cellOf(q.map((v) => [v[0], v[1]] as XZ), this.level);
        this.cells.push(c); this.grid.addB(c, c.b, 0.01);
      }
    }
    this.lay();
    for (const h of this.held) for (let i = 0; i < h.ring.length; i++) {
      const a = h.ring[i], c = h.ring[(i + 1) % h.ring.length], l = dist(a, c);
      if (l < 0.05) continue;
      const nx = (c[1] - a[1]) / l, nz = -(c[0] - a[0]) / l, n = Math.ceil(l / 1);
      for (let k = 0; k < n; k++) {
        const ax = lerp(a[0], c[0], k / n), az = lerp(a[1], c[1], k / n), bx = lerp(a[0], c[0], (k + 1) / n), bz = lerp(a[1], c[1], (k + 1) / n);
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (this.open(mx + nx * 0.05, mz + nz * 0.05) && inZone(z, mx - nx * 0.05, mz - nz * 0.05)) this.skirts.push([ax, az, bx, bz, nx, nz]);
      }
    }
  }

  open(x: number, y: number) { return inZone(this.z, x, y) && !this.kept.at(x, y).some((h) => inCell(h, x, y)); }

  private hold() {
    const { M, z } = this, B = z.b;
    const keep = (p: XZ[]) => {
      if (p.length < 3 || Math.abs(area(p)) < 1e-3) return;
      const c = cellOf(p, 0);
      if (!overlap(c.b, B)) return;
      const n = 6;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
        const x = lerp(c.b.minX, c.b.maxX, i / n), y = lerp(c.b.minZ, c.b.maxZ, j / n);
        if (inCell(c, x, y, 0.05) && inZone(z, x, y)) { this.held.push(c); this.kept.addB(c, c.b, 0.01); return; }
      }
    };
    const ways = new Map<Street, number[]>();
    for (const { st, k } of M.L.cover.box(B.minX, B.minZ, B.maxX, B.maxZ)) {
      if (st.e.hidden || (st.prof && st.e.bridge)) continue;
      let ks = ways.get(st); if (!ks) ways.set(st, (ks = [])); ks.push(k);
    }
    for (const [st, ks] of ways) {
      const e = st.e, line = e.line;
      const spans: [number, number][] = e.cls === 'drive' ? [[st.end[0].trim, line.len - st.end[1].trim]] : st.vis ?? [];
      const wide = (s: number, side: number) => (e.cls === 'rail' ? (st.prof ? M.L.toe(st, s, side ? 1 : -1) : clamp(e.hw, 1.6, 2.6) + 0.6) : hwAt(st, s) + sideW(st.side[side])) + 0.1;
      for (const [a0, a1] of spans) for (const k of ks) {
        const s0 = Math.max(a0, line.s[k]), s1 = Math.min(a1, line.s[k + 1]);
        for (let s = s0; s < s1 - 0.05; s += 10) {
          const t = Math.min(s1, s + 10), [, , dx, dz] = line.at((s + t) / 2);
          const e0 = s <= a0 + 1e-6 ? Math.min(e.hw, 2.5) : 0.5, e1 = t >= a1 - 1e-6 ? Math.min(e.hw, 2.5) : 0.5;
          const at = (q: number, o: number, ext: number): XZ => { const p = line.pt(q); return [p[0] - dz * o + dx * ext, p[1] + dx * o + dz * ext]; };
          const l = Math.max(wide(s, 0), wide(t, 0)), r = Math.max(wide(s, 1), wide(t, 1));
          keep([at(s, -l, -e0), at(t, -l, e1), at(t, r, e1), at(s, r, -e0)]);
        }
      }
    }
    const sq = [[B.minX - 1, B.minZ - 1], [B.maxX + 1, B.minZ - 1], [B.maxX + 1, B.maxZ + 1], [B.minX - 1, B.maxZ + 1]];
    for (const q of z.laid ?? []) keep(q.reduce<number[][]>((p, [nx, nz, c]) => (p.length < 3 ? [] : clipHalf(p, nx, nz, c)), sq) as XZ[]);
    for (const j of M.L.jGrid.box(B.minX, B.minZ, B.maxX, B.maxZ)) if (j.y === undefined && overlap(bbox(j.ring), B)) for (const p of convexParts(triangulate([j.ring]))) keep(p);
    if (!z.basin) for (const f of M.F.bld.box(B.minX, B.minZ, B.maxX, B.maxZ)) if (overlap(f.b, B)) for (const p of convexParts(triangulate(f.p))) keep(p);
  }

  private lay() {
    const { M, z, level } = this, hard = !!z.basin;
    let per = 0;
    z.poly[0].forEach((p, i, r) => (per += dist(p, r[(i + 1) % r.length])));
    const most = Math.min(z.seat!.reach, ((2 * z.size) / Math.max(per, 1)) * 0.25);
    const soft = (x: number, y: number) => {
      const g = M.ground(x, y, -1e9);
      return !g.st && /^(grass|dirt|mulch|sand)$/.test(g.key) && !M.F.inBuilding(x, y, 0.3);
    };
    const props = new Grid<XZ>(8);
    if (!hard) for (const it of M.F.items) if (!it.off && it.x > z.b.minX - 6 && it.x < z.b.maxX + 6 && it.z > z.b.minZ - 6 && it.z < z.b.maxZ + 6) props.add([it.x, it.z], it.x, it.z);
    for (const [ri, r] of z.poly.entries()) {
      const sg = (area(r) > 0 ? 1 : -1) * (ri ? -1 : 1), N = r.length;
      const nrm = (q: number): XZ => { const a = r[(q + N) % N], c = r[(q + 1 + N) % N], l = dist(a, c) || 1; return [(-(c[1] - a[1]) / l) * sg, ((c[0] - a[0]) / l) * sg]; };
      const loop: Rim[] = [], dirs: XZ[] = [];
      for (let q = 0; q < N; q++) {
        const a = r[q], c = r[(q + 1) % N], l = dist(a, c);
        if (l < 1e-3) continue;
        const n = Math.max(1, Math.ceil(l / 1.2)), nn = nrm(q), o = nrm(q - 1);
        let mx = nn[0] + o[0], mz = nn[1] + o[1];
        const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
        const k = Math.min(2, 1 / Math.max(0.2, mx * nn[0] + mz * nn[1]));
        for (let s = 0; s < n; s++) {
          const x = lerp(a[0], c[0], s / n), y = lerp(a[1], c[1], s / n), g = M.t.at(x, y);
          loop.push({ x, z: y, mx: s ? nn[0] : mx * k, mz: s ? nn[1] : mz * k, g, lift: 0, top: g, run: 0, berm: 0 });
          dirs.push(nn);
        }
      }
      const K = loop.length;
      if (K < 3) continue;
      const coverAt = (x: number, y: number) => { const q = M.zones.at(x, y); return q && !q.water && !q.hard && SOFT.has(q.s.layer) ? q : undefined; };
      if (!hard) {
        if (z.seat!.reach > 3.2) {
          const W = 6, turned = loop.map((p, i) => {
            let sx = 0, sz = 0;
            for (let k = -W; k <= W; k++) { const d = dirs[(i + k + K * W) % K], w = W + 1 - Math.abs(k + 0.5); sx += d[0] * w; sz += d[1] * w; }
            const l = Math.hypot(sx, sz);
            if (l < 1e-3) return [p.mx, p.mz];
            const c = Math.max(0.7, (sx * dirs[i][0] + sz * dirs[i][1]) / l);
            return [sx / l / c, sz / l / c];
          });
          loop.forEach((p, i) => ([p.mx, p.mz] = turned[i]));        }
        for (const p of loop) {
          const ml = Math.hypot(p.mx, p.mz) || 1, ux = p.mx / ml, uz = p.mz / ml;
          p.lift = coverAt(p.x - ux * 0.5, p.z - uz * 0.5)?.lift ?? 0;
          const drop = p.g - level;
          if (drop > 0) {
            let want = Math.min(most, Math.max(0, drop - 0.08) * (2.4 + 1.2 * noise(p.x / 11, p.z / 11, 71)));
            if (want > 0.2) {
              let free = 0.4;
              while (free < want * 3 + 1 && this.open(p.x + ux * free, p.z + uz * free)) free += free < 3 ? 0.4 : 1;
              want = Math.min(want, free * 0.3);
            }
            p.run = want;
          }
          p.top = Math.max(p.g + p.lift, level + 0.02);
          const up = p.top - p.g - p.lift;
          if (up > 0.02) {
            const want = clamp(1 + up * 9, 1.2, 5);
            let room = 0;
            for (let d = 0.4; d <= want + 0.4; d += 0.4) {
              const x = p.x - ux * d, y = p.z - uz * d;
              if (!soft(x, y) || props.near(x, y, 1).some((q) => Math.hypot(q[0] - x, q[1] - y) < 0.8)) break;
              room = d;
            }
            p.berm = Math.min(want, room);
          }
        }
        for (const key of ['run', 'berm'] as const) {
          for (const sg2 of [1, -1]) for (let k = 0; k < 2 * K; k++) {
            const i = (((k * sg2) % K) + K) % K, a = loop[(i - sg2 + K) % K], c = loop[i];
            if (key === 'berm' && a.top - a.g - a.lift <= 0.02) continue;
            c[key] = Math.min(c[key], a[key] + Math.hypot(a.x - c.x, a.z - c.z) * 0.5);
          }
          const sm = loop.map((c, i) => (loop[(i + K - 1) % K][key] + 2 * c[key] + loop[(i + 1) % K][key]) / 4);
          loop.forEach((c, i) => (c[key] = key === 'berm' ? Math.min(c.berm, sm[i]) : sm[i]));
        }
      }
      for (let i = 0; i < K; i++) {
        const a = loop[i], b = loop[(i + 1) % K], [nx, nz] = dirs[i], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        if (this.held.length && !this.open(mx + nx * 0.05, mz + nz * 0.05)) continue;
        const cover = coverAt(mx - nx * 0.5, mz - nz * 0.5);
        const e: Edge = { a, b, nx, nz, layer: cover ? cover.s.layer : L.grass, tint: cover ? cover.s.tint : 0xffffff };
        this.edges.push(e);
        const xs = [a.x, b.x, a.x + a.mx * a.run, b.x + b.mx * b.run], zs = [a.z, b.z, a.z + a.mz * a.run, b.z + b.mz * b.run];
        this.rims.add(e, Math.min(...xs) - 0.6, Math.min(...zs) - 0.6, Math.max(...xs) + 0.6, Math.max(...zs) + 0.6);
        const ra = a.run - 0.4, rb = b.run - 0.4, oa = -0.05, ob = -0.05;
        if (ra - oa > 0.15 && rb - ob > 0.15) {
          const q: XZ[] = [[a.x + a.mx * oa, a.z + a.mz * oa], [b.x + b.mx * ob, b.z + b.mz * ob], [b.x + b.mx * rb, b.z + b.mz * rb], [a.x + a.mx * ra, a.z + a.mz * ra]];
          if (area(q) < 0) q.reverse();
          if (convex(q)) { const c = cellOf(q, level); this.dry.addB(c, c.b); }
        }
      }
    }
  }

  rimAt(x: number, y: number, k = 1, reach = 0.5): Rim | undefined {
    let best: Edge | undefined, d = reach, t = 0;
    for (const e of this.rims.at(x, y)) {
      const ka = e.a.run * k, kb = e.b.run * k;
      const ax = e.a.x + e.a.mx * ka, az = e.a.z + e.a.mz * ka, dx = e.b.x + e.b.mx * kb - ax, dz = e.b.z + e.b.mz * kb - az;
      const u = clamp(((x - ax) * dx + (y - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), q = Math.hypot(x - ax - dx * u, y - az - dz * u);
      if (q < d) { d = q; best = e; t = u; }
    }
    return best && mix(best.a, best.b, t);
  }

  slopeAt(x: number, y: number): number | undefined {
    let best: number | undefined, err = 0.35;
    for (const { a, b } of this.rims.at(x, y)) {
      if (a.run <= 0 && b.run <= 0) continue;
      const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((x - a.x) * dx + (y - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), r = mix(a, b, t);
      const d = ((x - r.x) * r.mx + (y - r.z) * r.mz) / (r.mx * r.mx + r.mz * r.mz || 1);
      if (d < -0.05 || d > r.run + 0.05) continue;
      const q = Math.hypot(x - r.x - r.mx * d, y - r.z - r.mz * d);
      if (q < err) { err = q; best = inner(r, this.level, Math.max(0, d)); }
    }
    return best;
  }
}

class Beds {
  M: Model;
  zones: Zone[];
  made = new Map<Zone, Bed>();
  constructor(M: Model) { this.M = M; this.zones = M.zones.list.filter((z) => z.seat?.owner === z); }
  of(z: Zone) { let b = this.made.get(z); if (!b) this.made.set(z, (b = new Bed(this.M, z))); return b; }
  within(b: Bounds, pad = 0) { return this.zones.filter((z) => overlap(z.b, b, pad)).map((z) => this.of(z)); }
}
const cache = new WeakMap<Model, Beds>();
const bedsOf = (M: Model) => { let b = cache.get(M); if (!b) cache.set(M, (b = new Beds(M))); return b; };
export const bedOf = (M: Model, z: Zone) => (z.seat ? bedsOf(M).of(z.seat.owner) : undefined);

let last: { M: Model; x: number; z: number; bed?: Bed; rim?: Rim } | undefined;
const near = (q: Zone, x: number, z: number) => !q.basin && x > q.b.minX - 0.5 && x < q.b.maxX + 0.5 && z > q.b.minZ - 0.5 && z < q.b.maxZ + 0.5;

interface Shore { body: { z: Zone; edge: string }; ax: number; az: number; bx: number; bz: number; m0: XZ; m1: XZ }
export function seatShore(M: Model, ps: Shore[]) {
  for (const p of ps) {
    if (!p.body.z.seat || (p.body.edge !== 'natural' && p.body.edge !== 'mown')) continue;
    const bed = bedOf(M, p.body.z)!, a = bed.rimAt(p.ax, p.az, 0, 0.1), b = bed.rimAt(p.bx, p.bz, 0, 0.1);
    if (!a || !b) continue;
    if (bed.z.seat!.reach > 3.2) { p.m0 = [a.mx, a.mz]; p.m1 = [b.mx, b.mz]; }
    p.ax += p.m0[0] * a.run; p.az += p.m0[1] * a.run; p.bx += p.m1[0] * b.run; p.bz += p.m1[1] * b.run;
  }
}

export const marginsIn = (M: Model, b: Bounds) => bedsOf(M).within(b).filter((q) => !q.z.basin);
export const marginY = (bed: Bed, r: Rim, d: number) => inner(r, bed.level, d);

export function slopeAt(M: Model, x: number, z: number): number | undefined {
  const all = bedsOf(M);
  for (const q of all.zones) if (near(q, x, z) && inZone(q, x, z)) return all.of(q).slopeAt(x, z);
  return undefined;
}

export function seatedBank(M: Model, e: { y: number; width: number; lift: number }, x: number, z: number, mx: number, mz: number, f: number): [number, number, number] | undefined {
  if (!last || last.M !== M || last.x !== x || last.z !== z) {
    last = { M, x, z };
    const all = bedsOf(M);
    for (const q of all.zones) {
      if (!near(q, x, z) || Math.abs(q.level - e.y) > 0.01) continue;
      const bed = all.of(q), rim = bed.rimAt(x, z);
      if (rim) { last.bed = bed; last.rim = rim; break; }
    }
  }
  const { bed, rim } = last;
  if (!bed || !rim) return undefined;
  const level = bed.level, crest = Math.max(foot(rim, level) + UNDER, level + e.lift);
  if (f < 0) {
    const d = -f, X = x + mx * d, Z = z + mz * d;
    return [X, Math.max(Math.min(crest, level + f * 0.14 + Math.max(0, crest - level) * (1 - d / 0.6)), inner(rim, level, rim.run + d) + UNDER), Z];
  }
  const o = f * e.width, X = x - mx * o, Z = z - mz * o, d = rim.run - o;
  const under = d > 0 ? inner(rim, level, d) : outer(rim, -d, M.t.at(X, Z));
  return [X, Math.max(under + UNDER, lerp(crest, under + UNDER, smooth(0.1, 1, f))), Z];
}

const span2 = (p: number[][]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a / 2); };
function less(cs: Cell[], tri: number[][]) {
  let parts = [tri];
  for (const c of cs) {
    const next: number[][][] = [];
    for (let p of parts) {
      const core = inside(c.planes, p);
      if (core.length < 3 || span2(core) < 1e-7) { next.push(p); continue; }
      for (const [nx, nz, k] of c.planes) {
        const rest = clipHalf(p, -nx, -nz, -k);
        if (rest.length >= 3 && span2(rest) > 1e-7) next.push(rest);
        p = clipHalf(p, nx, nz, k);
        if (p.length < 3) break;
      }
    }
    parts = next;
    if (!parts.length) break;
  }
  return parts;
}

function carve(g: Mesh, beds: { z: Zone; grid: Grid<Cell> }[]) {
  const { pos, nor, uv, col, idx } = g, end = idx.length, out: number[] = [];
  const V = (i: number) => [pos[i * 3], pos[i * 3 + 2], pos[i * 3 + 1], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], uv[i * 2], uv[i * 2 + 1], col[i * 4], col[i * 4 + 1], col[i * 4 + 2]];
  for (let k = 0; k < end; k += 3) {
    const i0 = idx[k], i1 = idx[k + 1], i2 = idx[k + 2];
    const ax = pos[i0 * 3], az = pos[i0 * 3 + 2], bx = pos[i1 * 3], bz = pos[i1 * 3 + 2], cx = pos[i2 * 3], cz = pos[i2 * 3 + 2];
    const tb = { minX: Math.min(ax, bx, cx) - 0.01, maxX: Math.max(ax, bx, cx) + 0.01, minZ: Math.min(az, bz, cz) - 0.01, maxZ: Math.max(az, bz, cz) + 0.01 };
    let cs: Cell[] | undefined;
    for (const b of beds) if (overlap(b.z.b, tb)) for (const c of b.grid.box(tb.minX, tb.minZ, tb.maxX, tb.maxZ)) if (overlap(c.b, tb)) (cs ??= []).push(c);
    if (!cs) { out.push(i0, i1, i2); continue; }
    const tri = [V(i0), V(i1), V(i2)];
    let parts: number[][][];
    if (Math.abs(nor[i0 * 3 + 1]) > 20 || Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) > 1e-3) {
      parts = less(cs, tri);
      if (parts.length === 1 && parts[0] === tri) { out.push(i0, i1, i2); continue; }
    } else {
      const [p, q] = [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]].sort((u, v) => Math.hypot(v[1][0] - v[0][0], v[1][1] - v[0][1]) - Math.hypot(u[1][0] - u[0][0], u[1][1] - u[0][1]))[0];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 1e-6) continue;
      const dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l, o = p[0] * dx + p[1] * dz, n = Math.ceil(l / 0.5), keep: [number, number][] = [];
      for (let s = 0, open = -1; s <= n; s++) {
        const t = ((s + 0.5) / n) * l, free = s < n && !cs.some((c) => inCell(c, p[0] + dx * t, p[1] + dz * t));
        if (free && open < 0) open = s;
        if (!free && open >= 0) { keep.push([(open / n) * l, (s / n) * l]); open = -1; }
      }
      if (keep.length === 1 && keep[0][0] === 0 && keep[0][1] === l) { out.push(i0, i1, i2); continue; }
      parts = keep.map(([u, v]) => clipHalf(u > 0 ? clipHalf(tri, dx, dz, o + u) : tri, -dx, -dz, -(o + v)));
    }
    const mat = col[i0 * 4 + 3];
    for (const part of parts) {
      if (part.length < 3) continue;
      const base = pos.length / 3;
      for (const v of part) { pos.push(v[0], v[2], v[1]); nor.push(v[3], v[4], v[5]); uv.push(v[6], v[7]); col.push(v[8], v[9], v[10], mat); }
      for (let i = 1; i < part.length - 1; i++) out.push(base, base + i, base + i + 1);
    }
  }
  idx.length = 0;
  for (const i of out) idx.push(i);
}

function strip(g: Mesh, A: number[][], B: number[][]) {
  const i0 = g.n;
  for (const c of [A, B]) for (const v of c) g.v(v[0], v[1], v[2], v[3], v[4], v[5], v[0] + v[1] * 0.7, v[2] + v[1] * 0.7);
  const n = A.length;
  for (let k = 0; k < n - 1; k++) {
    const a = i0 + k, b = i0 + n + k, c = b + 1, d = a + 1;
    const P = A[k], Q = B[k], S = B[k + 1];
    const ux = Q[0] - P[0], uy = Q[1] - P[1], uz = Q[2] - P[2], vx = S[0] - P[0], vy = S[1] - P[1], vz = S[2] - P[2];
    const facing = (uy * vz - uz * vy) * P[3] + (uz * vx - ux * vz) * P[4] + (ux * vy - uy * vx) * P[5];
    if (facing >= 0) g.idx.push(a, b, c, a, c, d); else g.idx.push(a, c, b, a, d, c);
  }
}

function margin(g: Mesh, bed: Bed, b: Bounds, lod: number, tone: (x: number, z: number) => number) {
  const { M, level } = bed, hard = !!bed.z.basin;
  const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, up: number) => {
    const ga = M.t.at(ax, az), gb = M.t.at(bx, bz);
    g.faceTo([ax, Math.min(ga, level) - 0.3, az], [bx, Math.min(gb, level) - 0.3, bz], [bx, Math.max(gb, level) + up, bz], [ax, Math.max(ga, level) + up, az], nx, 0, nz);
  };
  if (hard) g.use(bed.z.basin === 'pool' ? L.concrete : L.cast, 0xffffff, 1.05, 0);
  for (const e of bed.edges) {
    const { a, b: c } = e, mx = (a.x + c.x) / 2, mz = (a.z + c.z) / 2;
    if (!owns(b, mx, mz)) continue;
    if (hard) { wall(a.x + e.nx * 0.005, a.z + e.nz * 0.005, c.x + e.nx * 0.005, c.z + e.nz * 0.005, e.nx, e.nz, 0.02); continue; }
    g.use(e.layer, e.tint, e.layer === L.grass && e.tint === 0xffffff && !a.lift ? tone(mx, mz) : 1, a.lift || c.lift ? 1 : 0);
    const knees = a.run <= 0 && c.run <= 0 ? [0] : lod ? [0, 1] : KNEES;
    const col = (r: Rim) => {
      const ml = Math.hypot(r.mx, r.mz) || 1, ux = r.mx / ml, uz = r.mz / ml;
      const ds = [...knees.map((k) => k * r.run), r.run + SHELF], ys = ds.map((d, k) => (k === 0 ? r.top : inner(r, level, d)));
      return ds.map((d, k) => {
        const i = Math.max(0, k - 1), j = Math.min(ds.length - 1, k + 1);
        const sl = k ? Math.min(0.7, (ys[i] - ys[j]) / Math.max(0.1, (ds[j] - ds[i]) * ml)) : 0, l = Math.hypot(1, sl);
        return [r.x + r.mx * d, ys[k], r.z + r.mz * d, (ux * sl) / l, 1 / l, (uz * sl) / l];
      });
    };
    strip(g, col(a), col(c));
    if (a.top - a.g - a.lift < 0.01 && c.top - c.g - c.lift < 0.01) continue;
    const back = (r: Rim) => BERM.map((f) => {
      const o = Math.max(f * r.berm, f * 0.2), x = r.x - r.mx * o, z = r.z - r.mz * o, gr = M.t.at(x, z);
      return [x, f === 0 ? r.top : f === 1 ? gr + r.lift - 0.03 : outer(r, o, gr), z, 0, 1, 0];
    });
    strip(g, back(a), back(c));
  }
  if (bed.skirts.length) {
    g.use(hard ? L.concrete : L.dirt, 0xffffff, 0.9, 0);
    for (const [ax, az, bx, bz, nx, nz] of bed.skirts) if (owns(b, (ax + bx) / 2, (az + bz) / 2)) wall(ax, az, bx, bz, nx, nz, 0.02);
  }
}

export function openBeds(M: Model, g: Mesh, water: Mesh, b: Bounds, lod: number, tone: (x: number, z: number) => number) {
  if (lod > 1) return;
  const all = bedsOf(M);
  if (!all.zones.length) return;
  const beds = all.within(b);
  if (!beds.length) return;
  carve(g, beds);
  carve(water, beds.map((bed) => ({ z: bed.z, grid: bed.dry })));
  for (const bed of beds) margin(g, bed, b, lod, tone);
}
