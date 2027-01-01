
import { Patch, type Built, type Tris } from '../../../nature/built.ts';
import { FIT, giveOf } from '../../../nature/fit.ts';
import type { Layout, Tree } from '../../../nature/layout.ts';
import { isGrassy } from '../../../nature/site.ts';
import { roadsFor, stemOf, type DressArgs, type Dressed, type Worn } from '../../../nature/roadside.ts';

const CELL = 0.2, TILE = 4;
const LAYER = 0.2, LAYERS = 32, UNDER = 1.6;
const AROUND = 9;
const KNEE = 0.45, CHEST = 2.4;
const SPARE = 0.5;

const tileKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);
const N = Math.round(TILE / CELL);
interface Tile { base: number; bits: Uint32Array; flat: Uint32Array }

const V = new Float64Array(9);
const layers = (lo: number, hi: number, base: number) => {
  const a = Math.max(0, Math.floor((lo - base) / LAYER)), b = Math.min(LAYERS - 1, Math.floor((hi - base) / LAYER));
  return b < a ? 0 : (((b === 31 ? 0xffffffff : (1 << (b + 1)) - 1) & (-1 << a)) >>> 0);
};

export class Rails {
  private tiles = new Map<number, Tile>();

  constructor(spots: readonly { x: number; z: number }[], ground: (x: number, z: number) => number) {
    for (const s of spots) for (let i = Math.floor((s.x - AROUND) / TILE); i <= Math.floor((s.x + AROUND) / TILE); i++) for (let j = Math.floor((s.z - AROUND) / TILE); j <= Math.floor((s.z + AROUND) / TILE); j++) {
      const k = tileKey(i, j);
      if (!this.tiles.has(k)) this.tiles.set(k, { base: ground((i + 0.5) * TILE, (j + 0.5) * TILE) - UNDER, bits: EMPTY, flat: EMPTY });
    }
  }

  private mark(x: number, z: number, lo: number, hi: number, flat = false) {
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE), t = this.tiles.get(tileKey(i, j));
    if (!t) return;
    const m = layers(lo, hi, t.base);
    if (!m) return;
    const c = Math.min(N - 1, Math.floor((z - j * TILE) / CELL)) * N + Math.min(N - 1, Math.floor((x - i * TILE) / CELL));
    if (flat) { if (t.flat === EMPTY) t.flat = new Uint32Array(N * N); t.flat[c] |= m; }
    else { if (t.bits === EMPTY) t.bits = new Uint32Array(N * N); t.bits[c] |= m; }
  }

  line(ax: number, az: number, bx: number, bz: number, lo: number, hi: number) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL / 2)));
    for (let k = 0; k <= n; k++) this.mark(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, lo, hi);
  }

  add(t: Tris, from = t.start ?? 0, to = t.end ?? (t.idx ? t.idx.length : Math.floor(t.pos.length / (t.stride ?? 3)))) {
    const P = t.pos, S = t.stride ?? 3, O = t.offset ?? 0, I = t.idx, M = t.m, v = V;
    for (let n = from; n + 2 < to; n += 3) {
      const a = I ? I[n] : n;
      if (t.skip?.(a)) continue;
      for (let k = 0; k < 3; k++) {
        const o = (I ? I[n + k] : n + k) * S + O, x = P[o], y = P[o + 1], z = P[o + 2];
        if (M) { v[k * 3] = M[0] * x + M[4] * y + M[8] * z + M[12]; v[k * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; v[k * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
        else { v[k * 3] = x; v[k * 3 + 1] = y; v[k * 3 + 2] = z; }
      }
      const x0 = Math.min(v[0], v[3], v[6]), x1 = Math.max(v[0], v[3], v[6]), z0 = Math.min(v[2], v[5], v[8]), z1 = Math.max(v[2], v[5], v[8]);
      const y0 = Math.min(v[1], v[4], v[7]), y1 = Math.max(v[1], v[4], v[7]);
      if (!(x1 - x0 < 500 && z1 - z0 < 500)) continue;
      const i0 = Math.floor(x0 / TILE), i1 = Math.floor(x1 / TILE), j0 = Math.floor(z0 / TILE), j1 = Math.floor(z1 / TILE);
      let any = false;
      for (let i = i0; i <= i1 && !any; i++) for (let j = j0; j <= j1; j++) { const q = this.tiles.get(tileKey(i, j)); if (q && y1 > q.base && y0 < q.base + LAYER * LAYERS) { any = true; break; } }
      if (!any) continue;
      const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) continue;
      if (Math.abs(ny) > 0.6 * len) {
        const det = ux * wz - uz * wx;
        if (x1 - x0 < CELL && z1 - z0 < CELL) { this.mark((x0 + x1) / 2, (z0 + z1) / 2, y0, y1, true); continue; }
        for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
          const px = (i + 0.5) * CELL, pz = (j + 0.5) * CELL, s = ((px - v[0]) * wz - (pz - v[2]) * wx) / det, r = (ux * (pz - v[2]) - uz * (px - v[0])) / det;
          if (s < 0 || r < 0 || s + r > 1) continue;
          const y = v[1] + uy * s + wy * r;
          this.mark(px, pz, y, y, true);
        }
        continue;
      }
      const d01 = ux * ux + uz * uz, d02 = wx * wx + wz * wz, d12 = (wx - ux) ** 2 + (wz - uz) ** 2;
      let p = 0, q = 3;
      if (d02 >= d01 && d02 >= d12) q = 6; else if (d12 > d01) { p = 3; q = 6; }
      const run = Math.sqrt(Math.max(d01, d02, d12)), steps = Math.max(1, Math.ceil(run / (CELL / 2)));
      const r = 9 - p - q, dx = run > 1e-4 ? (v[q] - v[p]) / run : 0, dz = run > 1e-4 ? (v[q + 2] - v[p + 2]) / run : 0;
      const mid = (v[r] - v[p]) * dx + (v[r + 2] - v[p + 2]) * dz;
      for (let k = 0; k <= steps; k++) {
        const f = k / steps, s = f * run, ya = v[p + 1] + (v[q + 1] - v[p + 1]) * f;
        const yb = s < mid ? v[p + 1] + ((v[r + 1] - v[p + 1]) * s) / (mid || 1) : v[r + 1] + ((v[q + 1] - v[r + 1]) * (s - mid)) / (run - mid || 1);
        this.mark(v[p] + dx * s, v[p + 2] + dz * s, Math.min(ya, yb), Math.max(ya, yb));
      }
    }
  }

  near(x: number, y: number, z: number, r: number, lo = KNEE, hi = CHEST, flat = false): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const ti = Math.floor(i / N), tj = Math.floor(j / N), t = this.tiles.get(tileKey(ti, tj));
      if (!t) continue;
      const B = flat ? t.flat : t.bits;
      if (B === EMPTY || !(B[(j - tj * N) * N + (i - ti * N)] & layers(y + lo, y + hi, t.base))) continue;
      const cx = (i + 0.5) * CELL - x, cz = (j + 0.5) * CELL - z, d = Math.max(0, Math.hypot(cx, cz) - CELL / 2);
      if (d <= r) out.push([cx, cz, d]);
    }
    return out;
  }

  foot(x: number, y: number, z: number) {
    let low = Infinity;
    for (const [a, b] of [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]]) {
      let h = 2.4;
      while (h > 0.1 && !this.near(x + a, y, z + b, 0.15, h - 0.1, h + 0.05, true).length) h -= LAYER;
      low = Math.min(low, h > 0.1 ? h : 0);
      if (!low) return y;
    }
    return y + low;
  }

  crosses(x: number, y: number, z: number, r: number) {
    return this.near(x, y, z, r).length > 0 && this.near(x, this.foot(x, y, z), z, r).length > 0;
  }
}
const EMPTY = new Uint32Array(0);
const kept = new WeakMap<Built, Rails>();

export function watchRails(built: Built, L: Layout, ground: (x: number, z: number) => number, fences: readonly { pts: readonly (readonly [number, number])[]; h: number; off?: boolean }[] = []) {
  const R = new Rails(L.trees, ground), add = built.add.bind(built);
  built.add = (t, from, to) => { add(t, from, to); R.add(t, from, to); };
  for (const f of fences) if (!f.off && f.h > KNEE) for (let i = 0; i + 1 < f.pts.length; i++) {
    const [ax, az] = f.pts[i], [bx, bz] = f.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / TILE));
    for (let k = 0; k < n; k++) {
      const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n, g = ground((x0 + x1) / 2, (z0 + z1) / 2);
      R.line(x0, z0, x1, z1, g, g + f.h);
    }
  }
  kept.set(built, R);
  return R;
}

interface Outcome { how: string; worn: Worn; fit: Float32Array; x: number; y: number; z: number }
interface Solver<O extends Outcome> { settle(i: number, worn: Worn, fits: Float32Array, mayMove?: boolean): O; apply(i: number, o: O): void }
interface Row { id: string; model?: string; how: string; x: number; z: number; height: number; depth: number; keep: number; scale: number; recorded: boolean; to?: number[] }
const squeeze = (f: ArrayLike<number>) => (f[7] ? Math.max(giveOf(f[0]), giveOf(f[1]), giveOf(f[2]), giveOf(f[3])) : 0);

export function offRails<O extends Outcome>(args: DressArgs, built: Built, C: Solver<O>, d: Dressed, within: (x: number, z: number) => boolean, tally: Record<string, number>, rows: Row[], drop: ReadonlySet<Tree>) {
  const R = kept.get(built), moved: { id: string; x: number; z: number; to: [number, number] }[] = [];
  if (!R) return moved;
  const { L, models, ground, lanes, rest } = args, site = L.site, roads = roadsFor(d.late), P = new Patch();
  const pinned = new Set(rest?.[0] instanceof Map ? (rest[0] as Map<number, number>).values() : []);
  const placed = (site as { grounds?: { moved?: { has(id: string): boolean } } }).grounds?.moved;
  const byId = new Map(rows.map((r) => [r.id, r])), r1 = (v: number) => Math.round(v * 10) / 10;
  for (const t of L.trees) {
    const i = t.i, w0 = d.worn[i], m = models[w0.model];
    if (drop.has(t) || !within(t.x, t.z) || placed?.has(t.id) || pinned.has(w0.model)) continue;
    const stem = Math.max(0.15, Math.min(0.7, stemOf(t, m, w0.wide)));
    if (!R.crosses(t.x, t.y, t.z, stem)) continue;
    const real = !!t.known || !!t.taxon, x0 = t.x, y0 = t.y, z0 = t.z, f0 = d.fits.slice(i * FIT, (i + 1) * FIT), s0 = squeeze(f0);
    const zone = site.areaAt(x0, z0)?.item, soft = site.soft(x0, z0), surf = site.surface(x0, z0), gap = site.roadGap(x0, z0, false), keep = site.keepGap(x0, z0), wall = site.wallGap(x0, z0);
    const on = (x: number, y: number, z: number) => R.near(x, R.foot(x, y, z), z, 0.3, -0.4, 0.3, true).length > 0, paved = on(x0, y0, z0);
    let ox = 0, oz = 0;
    for (const [a, b] of R.near(x0, R.foot(x0, y0, z0), z0, stem + 0.6)) { ox += a; oz += b; }
    const ol = Math.hypot(ox, oz) || 1;
    const spots: { x: number; z: number; v: number }[] = [];
    const bed = soft && !isGrassy(surf);
    for (let k = 0.5; k <= (bed ? 1 : real ? 3 : 4); k += 0.25) for (let q = 0; q < 24; q++) {
      const a = (q * Math.PI) / 12, x = x0 + Math.cos(a) * k, z = z0 + Math.sin(a) * k, y = ground(x, z);
      if (Math.abs(y - ground(x0, z0)) > 0.6 || !site.inBounds(x, z, 1) || site.treeless(x, z) || site.onPrint(x, z, 0.6)) continue;
      if (site.wallGap(x, z) < Math.min(1, wall) || site.roadGap(x, z, false) < Math.min(stem + 0.3, Math.max(0, gap))) continue;
      const g = site.areaAt(x, z);
      if (g && (g.item.kind === 'water' || ((g.ground === 'blocked' || g.ground === 'turf') && g.item !== zone))) continue;
      if (bed && [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([u, w]) => site.surface(x + u, z + w) !== surf)) continue;
      if (site.keepGap(x, z) < Math.min(0, keep)) continue;
      if (soft ? !site.soft(x, z, Math.min(0.4, stem)) : !site.soft(x, z, 0.3) && site.surface(x, z) !== surf) continue;
      if (R.crosses(x, y, z, stem + SPARE) || site.blocked(x, z, 0.5)) continue;
      if (L.near(x, z, 4).some((n) => n !== t && Math.hypot(n.x - x, n.z - z) < Math.max(2, stem + n.trunk + 1))) continue;
      const lane = lanes.around(x, y, z, stem + 1);
      if (lane && lane.gap < stem + 0.3) continue;
      built.patch(P, x, y, z, 2);
      if (P.nearest(x, z, stem + 0.5, y + 2.5, y + 3.5)[0] < Infinity) continue;
      const hard = !paved && on(x, y, z);
      spots.push({ x, z, v: k + (hard ? 1.5 : 0) + Math.max(0, (Math.cos(a) * ox + Math.sin(a) * oz) / ol) });
    }
    spots.sort((p, q) => p.v - q.v);
    const tried: typeof spots = [];
    let done = false;
    for (const s of spots) {
      if (tried.length >= 6) break;
      if (tried.some((u) => Math.hypot(u.x - s.x, u.z - s.z) < 0.75)) continue;
      tried.push(s);
      const was = { yaw: t.yaw, sp: t.sp, seed: t.seed };
      L.grid.remove(t, x0, z0); t.x = s.x; t.z = s.z; t.y = ground(s.x, s.z); L.grid.add(t, t.x, t.z);
      d.fits.fill(0, i * FIT, (i + 1) * FIT);
      const lift = roads.lift(i, t.x, t.y, t.z, w0.wide, w0.tall, new Float32Array(FIT));
      const o = lift < 0 ? null : C.settle(i, { ...w0, lift }, d.fits, false);
      if (o && o.how !== 'dropped' && o.x === s.x && o.z === s.z && o.worn.wide >= w0.wide * 0.85 && squeeze(o.fit) <= Math.max(0.42, s0 + 0.05) && !R.crosses(o.x, o.y, o.z, stem)) {
        C.apply(i, o); d.worn[i] = { ...o.worn, shaped: true }; d.fits.set(o.fit, i * FIT); done = true; break;
      }
      L.grid.remove(t, t.x, t.z); Object.assign(t, was, { x: x0, y: y0, z: z0 }); L.grid.add(t, x0, z0);
      d.worn[i] = w0; d.fits.set(f0, i * FIT);
    }
    if (!done) continue;
    moved.push({ id: t.id, x: x0, z: z0, to: [t.x, t.z] });
    let r = byId.get(t.id);
    if (!r) { r = { id: t.id, model: (m as { name?: string }).name, how: 'clear', x: r1(x0), z: r1(z0), height: r1(t.height), depth: 0, keep: 1, scale: 1, recorded: real }; rows.push(r); byId.set(r.id, r); }
    tally[r.how]--; tally.moved++; r.how = 'moved'; r.to = [r1(t.x), r1(t.z)];
  }
  return moved;
}
