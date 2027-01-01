
import type { Road } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import { reshape } from '../fit.ts';
import type { Layout, Tree } from '../layout.ts';
import type { CrownMesh, Kind, Roads, Underside, Worn } from '../roadside.ts';
import { Grid, hash2, hasSidewalk, isSoft, roadWidth, sidewalkWidth, type Site } from '../site.ts';
import type { Outcome } from '../treeclear.ts';
import { MIX, SPECIES, isConifer, pickSpecies, speciesIndex, type Mix } from '../species.ts';

export const WALK_CLEAR = 2;
const BRUSH = 0.2;
const SECTORS = 16, BANDS = 12, DEPTH = 0.5, STEP = 0.4, FAR = 12;
const BODY = 0.35;

export interface Skirt {
  foot: number;
  cost: number;
  pts: Float32Array;
}

export function skirtOf(meshes: readonly CrownMesh[], top: number): Skirt {
  const H = top * DEPTH, all: number[] = [], low: number[] = [];
  let cost = 0;
  for (const { pos: P, tint: T, card: C, idx } of meshes) {
    cost += (idx ? idx.length : P.length / 3) / 3;
    const n = P.length / 3, step = n > 60000 ? 7 : n > 20000 ? 5 : 1;
    for (let i = 0; i < n; i += step) {
      if (!(T[i * 4 + 3] > 0)) continue;
      const k = C ? 1 - BODY : 0;
      const x = P[i * 3] - (C ? C[i * 4] * k : 0), y = P[i * 3 + 1] - (C ? C[i * 4 + 1] * k : 0), z = P[i * 3 + 2] - (C ? C[i * 4 + 2] * k : 0);
      all.push(y);
      if (y < H) low.push(x, y, z, Math.hypot(x, z));
    }
  }
  const ys = Float32Array.from(all).sort(), foot = ys.length ? Math.max(0.25, ys[Math.floor(ys.length * 0.03)]) : top;
  const cells: number[][] = Array.from({ length: SECTORS * BANDS }, () => []), bands: number[][] = Array.from({ length: BANDS }, () => []);
  for (let i = 0; i < low.length; i += 4) {
    const y = (low[i + 1] = Math.max(low[i + 1], foot));
    if (y >= H) continue;
    const b = Math.min(BANDS - 1, Math.floor((y / H) * BANDS));
    cells[b * SECTORS + sector(low[i], low[i + 2])].push(i);
    bands[b].push(low[i + 3]);
  }
  const pts: number[][] = [];
  bands.forEach((list, b) => {
    if (!list.length) return;
    list.sort((p, q) => p - q);
    const cap = list[Math.floor(list.length * 0.97)];
    for (let s = 0; s < SECTORS; s++) {
      const c = cells[b * SECTORS + s];
      if (!c.length) continue;
      let far = 0, y = Infinity;
      for (const i of c) { far = Math.max(far, low[i + 3]); y = Math.min(y, low[i + 1]); }
      const r = Math.min(far, cap), a = angle(s);
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r, r]);
    }
  });
  return { foot, cost, pts: Float32Array.from(pts.sort((p, q) => p[1] - q[1]).flat()) };
}
const TURN = (Math.PI * 2) / SECTORS;
const sector = (x: number, z: number) => ((Math.round(Math.atan2(z, x) / TURN) % SECTORS) + SECTORS) % SECTORS;
const angle = (s: number) => s * TURN;

interface Piece { ax: number; az: number; dx: number; dz: number; len: number; half: number }

export interface Lifting {
  remap(u: Underside, tall: number, lift: number): [number, number, number];
  pack(foot: number, to: number, top: number): number;
  unpack(v: number): [number, number, number];
  pick(t: Tree, list: number[], models: readonly Kind[]): number;
  scale(t: Tree, m: Kind): [number, number];
}
const bend = (m: [number, number, number], h: number) => (h <= 0 ? h : h < m[0] ? (h * m[1]) / m[0] : m[1] + ((h - m[0]) * (m[2] - m[1])) / (m[2] - m[0]));

interface Around { x: number; z: number; r: number; gap: Float32Array; least: number }

const BROAD = MIX.street.filter(([id]) => !isConifer(id));

export class WalkSkirts {
  private pieces = new Grid<Piece>(16);
  private site: Site;
  private models: readonly Kind[];
  private by: number[][];
  private lift: Lifting;
  private drawn: boolean;
  private last: Around | null = null;
  private swapped = new WeakSet<Tree>();

  constructor(L: Layout, roads: readonly Road[], models: readonly Kind[], by: number[][], lift: Lifting) {
    this.site = L.site; this.models = models; this.by = by; this.lift = lift;
    const b = L.site.bounds;
    this.drawn = L.site.surface((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2) !== undefined;
    for (const r of roads) {
      if (r.tunnel || r.bridge || (r.layer ?? 0) !== 0 || !(r.points?.length > 1) || r.kind === 'rail') continue;
      const half = roadWidth(r) / 2;
      if (!isDrivable(r)) { this.line(r, 0, half); continue; }
      if (this.drawn) continue;
      for (const side of ['left', 'right'] as const) if (hasSidewalk(r, side)) { const w = sidewalkWidth(r); this.line(r, (side === 'left' ? 1 : -1) * (half + w / 2), w / 2); }
    }
  }

  private line(r: Road, off: number, half: number) {
    for (let i = 0; i + 1 < r.points.length; i++) {
      const [x0, z0] = r.points[i], [x1, z1] = r.points[i + 1], len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 1e-3) continue;
      const dx = (x1 - x0) / len, dz = (z1 - z0) / len, n = Math.ceil(len / 16), l = len / n;
      for (let k = 0; k < n; k++) {
        const ax = x0 + dz * off + dx * l * k, az = z0 - dx * off + dz * l * k, bx = ax + dx * l, bz = az + dz * l;
        this.pieces.add({ ax, az, dx, dz, len: l, half }, Math.min(ax, bx) - half, Math.min(az, bz) - half, Math.max(ax, bx) + half, Math.max(az, bz) + half);
      }
    }
  }

  onWalk(x: number, z: number): boolean {
    for (const p of this.pieces.at(x, z)) {
      const px = x - p.ax, pz = z - p.az, t = Math.max(0, Math.min(p.len, px * p.dx + pz * p.dz)), ex = px - p.dx * t, ez = pz - p.dz * t;
      if (ex * ex + ez * ez < p.half * p.half) return true;
    }
    if (!this.drawn) return false;
    const s = this.site.surface(x, z);
    return !isSoft(s) && !/water|gravel|sand|rock|rail|ballast/.test(s!);
  }

  private around(x: number, z: number, r: number): Around {
    const o = this.last;
    if (o && o.x === x && o.z === z && o.r >= r) return o;
    r = Math.min(FAR, Math.ceil(r));
    const gap = new Float32Array(SECTORS).fill(Infinity);
    let least = Infinity;
    for (let s = 0; s < SECTORS; s++) {
      const c = Math.cos(angle(s)), n = Math.sin(angle(s));
      for (let d = STEP; d <= r + 1e-6; d += STEP) if (this.onWalk(x + c * d, z + n * d)) { gap[s] = d; least = Math.min(least, d); break; }
    }
    return (this.last = { x, z, r, gap, least });
  }

  minds(t: Tree) { return !t.taxon && (isConifer(SPECIES[t.sp].id) || this.swapped.has(t)); }

  clears(m: Kind, x: number, z: number, yaw: number, wide: number, tall: number, lift: number, fit: Float32Array): boolean {
    const u = m.under, k = u?.skirt;
    if (!u || !k) return true;
    const P = k.pts, map = this.lift.remap(u, tall, lift);
    let far = 0;
    for (let i = 0; i < P.length; i += 4) { if (bend(map, P[i + 1] * tall) >= WALK_CLEAR) break; far = Math.max(far, P[i + 3] * wide); }
    if (far <= STEP + BRUSH) return true;
    const a = this.around(x, z, far);
    if (a.least > far - BRUSH) return true;
    const c = Math.cos(yaw), n = Math.sin(yaw), fitted = fit[7] > 0;
    for (let i = 0; i < P.length; i += 4) {
      const raw = P[i + 1] * tall;
      if (bend(map, raw) >= WALK_CLEAR) break;
      if (P[i + 3] * wide - BRUSH < a.least) continue;
      let ox = (P[i] * c + P[i + 2] * n) * wide, oz = (P[i + 2] * c - P[i] * n) * wide;
      if (fitted) [ox, oz] = reshape(fit, 0, ox, raw, oz);
      if (Math.hypot(ox, oz) - BRUSH >= a.gap[sector(ox, oz)]) return false;
    }
    return true;
  }

  liftFor(t: Tree, m: Kind, x: number, z: number, wide: number, tall: number, lift: number, fit: Float32Array): number {
    if (!this.minds(t)) return lift;
    const id = SPECIES[t.sp].id, u = m.under, k = u?.skirt, conifer = isConifer(id);
    if (!u || !k) {
      if (!m.later || !conifer) return lift;
      const r = id === 'spruce' ? m.radius * wide : t.height * SPECIES[t.sp].clear < WALK_CLEAR * 0.7 ? m.radius * wide * 0.8 : 0;
      return r > 0 && this.around(x, z, r).least <= r - BRUSH ? -1 : lift;
    }
    if (this.clears(m, x, z, t.yaw, wide, tall, lift, fit)) return lift;
    if (conifer) return -1;
    const H = u.top * tall, [was, risen] = lift > 0 ? this.lift.unpack(lift) : [0, 0];
    const knee = lift > 0 ? was : Math.min(12, Math.max(0.25, Math.floor(k.foot * tall * 20) / 20));
    const most = Math.min(12.5, H - 1, Math.max(risen, H * 0.5));
    for (let to = Math.max(WALK_CLEAR, risen + 0.1, knee + 0.1); to <= most + 1e-6; to += 0.15) {
      const v = this.lift.pack(knee, to, H);
      if (this.clears(m, x, z, t.yaw, wide, tall, v, fit)) return v;
    }
    return -1;
  }

  private raised(t: Tree, w: Worn, x: number, z: number, fit: Float32Array): Worn | null {
    const lift = this.liftFor(t, this.models[w.model], x, z, w.wide, w.tall, w.lift, fit);
    return lift < 0 ? null : lift === w.lift ? w : { ...w, lift, shaped: true };
  }

  mend(t: Tree, w: Worn, fit: Float32Array, held: boolean, attempt: (k: number, sp: number) => Worn | null): Worn {
    const up = this.raised(t, w, t.x, t.z, fit);
    if (up || held) return up ?? w;
    const kept = fit.slice();
    const other = this.swap(t, w.model, (k, sp) => { const o = attempt(k, sp); return o && this.raised(t, o, t.x, t.z, fit); });
    if (!other) fit.set(kept);
    return other ?? w;
  }

  private swap<T>(t: Tree, from: number, attempt: (k: number, sp: number) => T | null): T | null {
    if (t.taxon || !isConifer(SPECIES[t.sp].id)) return null;
    const mix: Mix = BROAD.filter(([id, w]) => w > 0 && (t.height <= 9 || id !== 'redbud') && this.by[speciesIndex(id)]?.length);
    if (!mix.length) return null;
    const sp0 = t.sp, r0 = t.radius, budget = this.models[from].under?.skirt?.cost ?? 0;
    const dressAs = (sp: number) => { t.sp = sp; t.radius = Math.max(r0, Math.min(14, t.height * SPECIES[sp].spread * 0.85)); };
    const all = mix.map(([id, weight]) => {
      const sp = speciesIndex(id); dressAs(sp);
      const k = this.lift.pick(t, this.by[sp], this.models), m = this.models[k];
      return { id, weight, sp, k, off: Math.abs(Math.log(t.height / m.height)), cost: m.under?.skirt?.cost ?? 0 };
    });
    const near = Math.min(...all.map((o) => o.off)), fits = all.filter((o) => o.off <= Math.max(0.45, near + 0.1));
    const lean = (o: (typeof all)[number]) => o.weight * (budget && o.cost ? Math.min(4, (budget / o.cost) ** 3) : 1);
    const first = pickSpecies(fits.map((o) => [o.id, lean(o)]), hash2(t.roll, 5, 11));
    const options = [...fits.filter((o) => o.sp === first), ...fits.filter((o) => o.sp !== first)];
    this.swapped.add(t);
    for (const o of options) {
      dressAs(o.sp);
      const got = attempt(o.k, o.sp);
      if (got) return got;
    }
    this.swapped.delete(t);
    t.sp = sp0; t.radius = r0;
    return null;
  }

  over(roads: Roads, L: Layout, worn: Worn[]): Roads {
    return {
      ...roads,
      mend: (i, o, again) => {
        const t = L.trees[i];
        if (o.how === 'dropped' || !this.minds(t)) return o;
        const up = this.raised(t, o.worn, o.x, o.z, o.fit);
        if (up) return up === o.worn ? o : { ...o, worn: up };
        const was = worn[i];
        return this.swap(t, o.worn.model, (k) => {
          const [wide, tall] = this.lift.scale(t, this.models[k]);
          worn[i] = { model: k, wide, tall, lift: 0 };
          const n = again(worn[i]);
          const { wide: a, tall: b, lift } = n.worn;
          const w = n.how === 'dropped' || !roads.holds(i, n.x, n.y, n.z, a, b, lift, n.fit) ? null : this.raised(t, n.worn, n.x, n.z, n.fit);
          if (!w) { worn[i] = was; return null; }
          return { ...n, how: o.how === 'moved' ? 'moved' : n.how, worn: w };
        }) ?? o;
      },
    };
  }
}
