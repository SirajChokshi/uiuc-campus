import type { Area, Bounds, Building, Prop, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';
import { found, Grid, GridView, Grow } from './grid.ts';

export interface Wall { ax: number; az: number; bx: number; bz: number; owner: number; sight: boolean; top: number; water?: boolean }
export interface Solid { id: number; poly: Building['polygon']; b: Bounds; water: boolean; top: number }
interface Deck { on(x: number, z: number): boolean }

const SIGHT = 1, WATER = 2;
const EPS = 1e-6;
const KEPT = 6000;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function nearer(dx: number, dz: number, r: number) {
  const q = dx * dx + dz * dz, hi = r + EPS, lo = r - EPS;
  if (r >= 0) {
    if (q > hi * hi) return false;
    if (lo > 0 && q < lo * lo) return true;
  }
  return Math.hypot(dx, dz) < r;
}

function segCross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number) {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}

function boxes(f: Float64Array) {
  const b = new Float64Array(f.length);
  for (let o = 0; o < f.length; o += 4) {
    const ax = f[o], az = f[o + 1], bx = f[o + 2], bz = f[o + 3];
    b[o] = Math.min(ax, bx); b[o + 1] = Math.min(az, bz); b[o + 2] = Math.max(ax, bx); b[o + 3] = Math.max(az, bz);
  }
  return b;
}

export class Ground {
  readonly solids: Solid[] = [];
  private sb: Float64Array;
  private tops: Float64Array;
  private sgrid: Grid;
  private w: Float64Array;
  private owner: Int32Array;
  private flag: Uint8Array;
  private wgrid: Grid;
  private p: Float64Array;
  private pgrid: Grid;
  private kept: (Wall | undefined)[] | null = null;
  private held = 0;
  readonly wallView: GridView<Wall>;
  readonly solidView: GridView<Solid>;

  constructor(data: { buildings: Building[]; areas: Area[]; props: Prop[] }, radii: Record<string, number>) {
    const W = new Grow(4096), P = new Grow(3072), own: number[] = [], fl: number[] = [], solids = this.solids;
    const add = (poly: Building['polygon'], water: boolean, top: number, sight: boolean) => {
      if (!poly?.[0] || poly[0].length < 3) return;
      const id = solids.length, f = (sight ? SIGHT : 0) | (water ? WATER : 0);
      solids.push({ id, poly, b: boundsOf(poly[0]), water, top });
      for (const ring of poly) for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        W.push4(a[0], a[1], b[0], b[1]); own.push(id); fl.push(f);
      }
    };
    for (const b of data.buildings) {
      if (b.height < 1 || b.kind === 'canopy') continue;
      if (b.parts?.length && b.parts.every((p) => p.minHeight > 3)) continue;
      add(b.polygon, false, b.baseY + b.height, b.height > 2.2);
    }
    for (const a of data.areas) if (a.kind === 'water') add(a.polygon, true, -1e4, false);
    for (const p of data.props) {
      const r = p.kind === 'fountain' ? (p.radius ?? 3) : p.kind === 'statue' ? Math.min(p.radius ?? 1, 2) : radii[p.kind];
      if (r && !p.points) P.push3(p.at[0], p.at[1], r);
      else if ((p.kind === 'wall' || p.kind === 'fence' || p.kind === 'hedge') && p.points && (p.height ?? 1.5) > 0.8) {
        const f = p.kind === 'wall' && (p.height ?? 0) > 2 ? SIGHT : 0;
        for (let i = 0; i < p.points.length - 1; i++) {
          const a = p.points[i], b = p.points[i + 1];
          W.push4(a[0], a[1], b[0], b[1]); own.push(-1); fl.push(f);
        }
      }
    }
    this.tops = Float64Array.from(solids, (s) => (s.water ? -Infinity : s.top));
    const sb = (this.sb = new Float64Array(solids.length * 4));
    for (let i = 0; i < solids.length; i++) { const b = solids[i].b; sb[i * 4] = b.minX; sb[i * 4 + 1] = b.minZ; sb[i * 4 + 2] = b.maxX; sb[i * 4 + 3] = b.maxZ; }
    this.sgrid = new Grid(48, sb, solids.length);
    this.w = W.done(); this.owner = Int32Array.from(own); this.flag = Uint8Array.from(fl);
    this.wgrid = new Grid(24, boxes(this.w), own.length);
    const pts = (this.p = P.done()), np = pts.length / 3, pb = new Float64Array(np * 4);
    for (let i = 0; i < np; i++) { const x = pts[i * 3], z = pts[i * 3 + 1], r = pts[i * 3 + 2]; pb[i * 4] = x - r; pb[i * 4 + 1] = z - r; pb[i * 4 + 2] = x + r; pb[i * 4 + 3] = z + r; }
    this.pgrid = new Grid(16, pb, np);
    this.wallView = new GridView(this.wgrid, (k) => this.wall(k));
    this.solidView = new GridView(this.sgrid, (k) => solids[k]);
  }

  private top(k: number) { const o = this.owner[k]; return o < 0 ? -1e4 : this.solids[o].top; }

  private wall(k: number): Wall {
    let kept = this.kept, w = kept?.[k];
    if (w) return w;
    if (!kept || this.held >= KEPT) { kept = this.kept = new Array(this.owner.length); this.held = 0; }
    this.held++;
    const f = this.w, o = k * 4, owner = this.owner[k], sight = (this.flag[k] & SIGHT) !== 0;
    w = owner < 0 ? { ax: f[o], az: f[o + 1], bx: f[o + 2], bz: f[o + 3], owner, sight, top: -1e4 }
      : { ax: f[o], az: f[o + 1], bx: f[o + 2], bz: f[o + 3], owner, sight, top: this.solids[owner].top, water: (this.flag[k] & WATER) !== 0 };
    kept[k] = w;
    return w;
  }

  solidAt(x: number, z: number, water: boolean, decks: Deck | null | undefined) {
    const g = this.sgrid, c = g.cell(x, z);
    if (c < 0) return -1;
    const sb = this.sb, items = g.items;
    for (let p = g.start[c], end = g.start[c + 1]; p < end; p++) {
      const k = items[p], o = k * 4;
      if (!(x >= sb[o] && x <= sb[o + 2] && z >= sb[o + 1] && z <= sb[o + 3])) continue;
      const s = this.solids[k];
      if (s.water && !water) continue;
      if (inPolygon(s.poly, x, z) && !(s.water && decks?.on(x, z))) return k;
    }
    return -1;
  }

  blocked(x: number, z: number, r: number, posts: boolean, decks: Deck | null | undefined) {
    const lim = r + EPS;
    let g = this.wgrid, S = g.size;
    let a0 = Math.max(Math.floor((x - r) / S), g.i0), a1 = Math.min(Math.floor((x + r) / S), g.i0 + g.w - 1);
    let b0 = Math.max(Math.floor((z - r) / S), g.j0), b1 = Math.min(Math.floor((z + r) / S), g.j0 + g.h - 1);
    const w = this.w;
    if (b0 <= b1) for (let i = a0; i <= a1; i++) {
      const base = (i - g.i0) * g.h - g.j0;
      for (let p = g.start[base + b0], end = g.start[base + b1 + 1]; p < end; p++) {
        const k = g.items[p], o = k * 4, ax = w[o], az = w[o + 1], bx = w[o + 2], bz = w[o + 3];
        if ((x < ax - lim && x < bx - lim) || (x > ax + lim && x > bx + lim) || (z < az - lim && z < bz - lim) || (z > az + lim && z > bz + lim)) continue;
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2, 0, 1);
        if (nearer(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t), r) && !((this.flag[k] & WATER) && decks?.on(x, z))) return true;
      }
    }
    if (!posts) return false;
    g = this.pgrid; S = g.size;
    a0 = Math.max(Math.floor((x - r) / S), g.i0); a1 = Math.min(Math.floor((x + r) / S), g.i0 + g.w - 1);
    b0 = Math.max(Math.floor((z - r) / S), g.j0); b1 = Math.min(Math.floor((z + r) / S), g.j0 + g.h - 1);
    const P = this.p;
    if (b0 <= b1) for (let i = a0; i <= a1; i++) {
      const base = (i - g.i0) * g.h - g.j0;
      for (let p = g.start[base + b0], end = g.start[base + b1 + 1]; p < end; p++) {
        const o = g.items[p] * 3;
        if (nearer(x - P[o], z - P[o + 1], r + P[o + 2])) return true;
      }
    }
    return false;
  }

  crosses(ax: number, az: number, bx: number, bz: number, sight: boolean, decks: Deck | null | undefined) {
    const g = this.wgrid, S = g.size, { start, items, i0, j0, w: gw, h } = g, w = this.w, flag = this.flag, owner = this.owner;
    if (!gw) return false;
    const l = Math.hypot(ax - bx, az - bz), n = Math.max(1, Math.ceil(l / 20));
    let skipA = -3, skipB = -3;
    for (let i = 0; i < n; i++) {
      const x0 = ax + ((bx - ax) * i) / n, z0 = az + ((bz - az) * i) / n, x1 = ax + ((bx - ax) * (i + 1)) / n, z1 = az + ((bz - az) * (i + 1)) / n;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, r = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 2;
      const a0 = Math.max(Math.floor((mx - r) / S), i0), a1 = Math.min(Math.floor((mx + r) / S), i0 + gw - 1);
      const b0 = Math.max(Math.floor((mz - r) / S), j0), b1 = Math.min(Math.floor((mz + r) / S), j0 + h - 1);
      if (b0 > b1) continue;
      const lx = Math.min(x0, x1) - EPS, hx = Math.max(x0, x1) + EPS, lz = Math.min(z0, z1) - EPS, hz = Math.max(z0, z1) + EPS;
      for (let ci = a0; ci <= a1; ci++) {
        const base = (ci - i0) * h - j0;
        for (let p = start[base + b0], end = start[base + b1 + 1]; p < end; p++) {
          const k = items[p], o = k * 4, cx = w[o], cz = w[o + 1], dx = w[o + 2], dz = w[o + 3];
          if ((cx < lx && dx < lx) || (cx > hx && dx > hx) || (cz < lz && dz < lz) || (cz > hz && dz > hz)) continue;
          const f = flag[k];
          if (sight && !(f & SIGHT)) continue;
          const t = segCross(x0, z0, x1, z1, cx, cz, dx, dz);
          if (!(t >= 0)) continue;
          const id = owner[k];
          if (id >= 0) {
            if (skipA === -3) skipA = this.solidAt(ax, az, !sight, decks);
            if (id === skipA) continue;
            if (skipB === -3) skipB = this.solidAt(bx, bz, !sight, decks);
            if (id === skipB) continue;
          }
          if (!((f & WATER) && decks?.on(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t))) return true;
        }
      }
    }
    return false;
  }

  roofNear(x: number, z: number, r: number) {
    let top = -Infinity;
    const g = this.sgrid, S = g.size, tops = this.tops;
    const a0 = Math.max(Math.floor((x - r) / S), g.i0), a1 = Math.min(Math.floor((x + r) / S), g.i0 + g.w - 1);
    const b0 = Math.max(Math.floor((z - r) / S), g.j0), b1 = Math.min(Math.floor((z + r) / S), g.j0 + g.h - 1);
    if (b0 <= b1) for (let i = a0; i <= a1; i++) {
      const base = (i - g.i0) * g.h - g.j0;
      for (let p = g.start[base + b0], end = g.start[base + b1 + 1]; p < end; p++) top = Math.max(top, tops[g.items[p]]);
    }
    return top;
  }

  seesFromAir(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const g = this.wgrid, S = g.size, { start, items, i0, j0, w: gw, h } = g, w = this.w;
    if (!gw) return true;
    const l = Math.hypot(ax - bx, az - bz), n = Math.max(1, Math.ceil(l / 20));
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, r = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 2;
      const a0 = Math.max(Math.floor((mx - r) / S), i0), a1 = Math.min(Math.floor((mx + r) / S), i0 + gw - 1);
      const b0 = Math.max(Math.floor((mz - r) / S), j0), b1 = Math.min(Math.floor((mz + r) / S), j0 + h - 1);
      if (b0 > b1) continue;
      const lx = Math.min(x0, x1) - EPS, hx = Math.max(x0, x1) + EPS, lz = Math.min(z0, z1) - EPS, hz = Math.max(z0, z1) + EPS;
      for (let ci = a0; ci <= a1; ci++) {
        const base = (ci - i0) * h - j0;
        for (let p = start[base + b0], end = start[base + b1 + 1]; p < end; p++) {
          const k = items[p], o = k * 4, cx = w[o], cz = w[o + 1], dx = w[o + 2], dz = w[o + 3];
          if ((cx < lx && dx < lx) || (cx > hx && dx > hx) || (cz < lz && dz < lz) || (cz > hz && dz > hz)) continue;
          const t = segCross(x0, z0, x1, z1, cx, cz, dx, dz);
          if (t >= 0 && ay + (by - ay) * (t0 + (t1 - t0) * t) < this.top(k)) return false;
        }
      }
    }
    return true;
  }

  postBetween(ax: number, az: number, bx: number, bz: number, r: number, l: number) {
    const g = this.pgrid, S = g.size, { start, items, i0, j0, w: gw, h } = g, P = this.p;
    if (!gw) return false;
    const n = Math.ceil(l / 8), R = 5 + r, ex = bx - ax, ez = bz - az, l2 = ex ** 2 + ez ** 2 || 1e-6;
    const lx = Math.min(ax, bx), hx = Math.max(ax, bx), lz = Math.min(az, bz), hz = Math.max(az, bz);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const a0 = Math.max(Math.floor((x - R) / S), i0), a1 = Math.min(Math.floor((x + R) / S), i0 + gw - 1);
      const b0 = Math.max(Math.floor((z - R) / S), j0), b1 = Math.min(Math.floor((z + R) / S), j0 + h - 1);
      if (b0 > b1) continue;
      for (let ci = a0; ci <= a1; ci++) {
        const base = (ci - i0) * h - j0;
        for (let p = start[base + b0], end = start[base + b1 + 1]; p < end; p++) {
          const o = items[p] * 3, px = P[o], pz = P[o + 1], m = P[o + 2] + r, lim = m + EPS;
          if (px < lx - lim || px > hx + lim || pz < lz - lim || pz > hz + lim) continue;
          const u = clamp(((px - ax) * ex + (pz - az) * ez) / l2, 0, 1);
          if (nearer(px - (ax + ex * u), pz - (az + ez * u), m) && Math.hypot(px - ax, pz - az) > m && Math.hypot(px - bx, pz - bz) > m) return true;
        }
      }
    }
    return false;
  }

  resolve(x: number, z: number, r: number, decks: Deck | null | undefined): XZ {
    const w = this.w, P = this.p;
    for (let it = 0; it < 2; it++) {
      let n = this.wgrid.gather(x, z, r);
      for (let q = 0; q < n; q++) {
        const k = found[q], o = k * 4, ax = w[o], az = w[o + 1], bx = w[o + 2], bz = w[o + 3], lim = r + EPS;
        if ((x < ax - lim && x < bx - lim) || (x > ax + lim && x > bx + lim) || (z < az - lim && z < bz - lim) || (z > az + lim && z > bz + lim)) continue;
        if ((this.flag[k] & WATER) && decks?.on(x, z)) continue;
        const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2, 0, 1);
        const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t;
        if (!nearer(x - cx, z - cz, r)) continue;
        const d = Math.hypot(x - cx, z - cz);
        if (d < r && d > 1e-5) { x = cx + ((x - cx) / d) * r; z = cz + ((z - cz) / d) * r; }
      }
      n = this.pgrid.gather(x, z, r);
      for (let q = 0; q < n; q++) {
        const o = found[q] * 3, px = P[o], pz = P[o + 1], m = r + P[o + 2];
        if (!nearer(x - px, z - pz, m)) continue;
        const d = Math.hypot(x - px, z - pz);
        if (d < m && d > 1e-5) { x = px + ((x - px) / d) * m; z = pz + ((z - pz) / d) * m; }
      }
    }
    return [x, z];
  }
}
