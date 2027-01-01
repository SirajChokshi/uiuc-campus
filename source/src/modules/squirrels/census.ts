
import type { Polygon, WorldData } from '../../core/data.ts';
import { SpatialHash, boundsOf, inPolygon } from '../../core/geo.ts';
import type { Habitat, Tree } from './sim.ts';

export interface Ground {
  cell: number;
  slack: number;
  roam: number;
}
export const QUAD: Ground = { cell: 57, slack: 11, roam: 9 };
export const TOWN: Ground = { cell: 86, slack: 22, roam: 12 };
export const MAP_SEED = 71;
const ROW = Math.sqrt(3) / 2;

export interface Home { key: string; x: number; z: number; bold: boolean; tree: Tree; seed: number; roam: number }

export function cellRng(seed: number, i: number, j: number) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i, 0xc2b2ae35) ^ Math.imul(j + 0x27d4eb2f, 0x165667b1);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Census {
  private H: Habitat; private seed: number;
  private cells = new Map<number, Home | null>();
  private cs: number; private sn: number; private ox: number; private oz: number;
  constructor(h: Habitat, seed: number) {
    this.H = h; this.seed = seed;
    const r = cellRng(seed, 11, 17), a = 0.25 + r() * 0.5;
    this.cs = Math.cos(a); this.sn = Math.sin(a); this.ox = r() * 100; this.oz = r() * 100;
  }
  private u(x: number, z: number) { return x * this.cs + z * this.sn + this.ox; }
  private v(x: number, z: number) { return z * this.cs - x * this.sn + this.oz; }
  private shift(j: number) { return (j & 1) * 0.5; }

  near(x: number, z: number, r: number): Home[] {
    const out: Home[] = [], u = this.u(x, z), v = this.v(x, z);
    if (this.cells.size > 2000) this.cells.clear();
    for (let k = 0; k < 2; k++) {
      const bold = k === 0;
      if (bold && this.H.nearBold && !this.H.nearBold(x, z, r)) continue;
      const G = bold ? QUAD : TOWN, C = G.cell, R = r + G.slack;
      for (let j = Math.floor((v - R) / (C * ROW)); j <= Math.floor((v + R) / (C * ROW)); j++) {
        const o = this.shift(j);
        for (let i = Math.floor((u - R) / C - o); i <= Math.floor((u + R) / C - o); i++) {
          const h = this.at(bold, i, j);
          if (h && Math.hypot(h.x - x, h.z - z) <= r) out.push(h);
        }
      }
    }
    return out;
  }

  private at(bold: boolean, i: number, j: number) {
    const id = ((i + 4096) * 8192 + j + 4096) * 2 + (bold ? 1 : 0);
    let h = this.cells.get(id);
    if (h === undefined) {
      h = this.find(bold, i, j);
      if (h && !bold) {
        const gap = QUAD.cell, R = gap + QUAD.slack, u = this.u(h.x, h.z), v = this.v(h.x, h.z);
        if (!this.H.nearBold || this.H.nearBold(h.x, h.z, gap)) {
          for (let b = Math.floor((v - R) / (QUAD.cell * ROW)); h && b <= Math.floor((v + R) / (QUAD.cell * ROW)); b++) {
            const o = this.shift(b);
            for (let a = Math.floor((u - R) / QUAD.cell - o); h && a <= Math.floor((u + R) / QUAD.cell - o); a++) {
              const q = this.at(true, a, b);
              if (q && Math.hypot(q.x - h.x, q.z - h.z) < gap) h = null;
            }
          }
        }
      }
      this.cells.set(id, h);
    }
    return h;
  }

  private find(bold: boolean, i: number, j: number): Home | null {
    const H = this.H, G = bold ? QUAD : TOWN, C = G.cell;
    const cu = (i + 0.5 + this.shift(j)) * C - this.ox, cv = (j + 0.5) * C * ROW - this.oz;
    const cx = cu * this.cs - cv * this.sn, cz = cu * this.sn + cv * this.cs;
    if (bold && H.nearBold && !H.nearBold(cx, cz, G.slack)) return null;
    const reach = bold ? 35 : 14, leafy = bold ? 1 : 3;
    const trees = H.trees(cx, cz, G.slack + Math.max(reach, 22)).filter((t) => t.height > (bold ? 4 : 6));
    if (trees.length < leafy) return null;
    const r = cellRng(this.seed + (bold ? 0 : 7919), i, j), seed = Math.floor(r() * 2 ** 31);
    for (let n = 0; n < (bold ? 12 : 16); n++) {
      const a = r() * Math.PI * 2, d = G.slack * Math.sqrt(r()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (H.bold(x, z) !== bold) continue;
      let tree: Tree | null = null, best = reach, cover = 0;
      for (const t of trees) {
        const e = Math.hypot(t.x - x, t.z - z);
        if (e < 22) cover++;
        if (e < best) { best = e; tree = t; }
      }
      if (!tree || best < tree.trunk + 1 || (!bold && cover < leafy)) continue;
      if (!H.open(x, z) || !H.soft(x, z) || H.road?.(x, z) || (!bold && H.livable && !H.livable(x, z))) continue;
      return { key: `${bold ? 'q' : 't'}${i},${j}`, x, z, bold, tree, seed, roam: G.roam };
    }
    return null;
  }
}

const BARE = new Set(['parking', 'plaza', 'pitch', 'track', 'construction', 'sand', 'field']);
const SHOP = new Set(['convenience', 'fast_food', 'dessert', 'grocery', 'store', 'cafe', 'restaurant', 'bar', 'salon', 'liquor', 'pharmacy', 'bank', 'entertainment']);

export function livableGround(d: Pick<WorldData, 'areas' | 'businesses'>, roadGap: (x: number, z: number) => number) {
  const bare = new SpatialHash<Polygon>(64), green = new SpatialHash<Polygon>(64), shops = new SpatialHash<readonly [number, number]>(64);
  for (const a of d.areas ?? []) {
    if (!(a.polygon?.[0]?.length > 2)) continue;
    const into = BARE.has(a.kind) ? bare : a.kind === 'park' || a.kind === 'wood' ? green : null;
    into?.insert(a.polygon, boundsOf(a.polygon[0]));
  }
  for (const b of d.businesses ?? []) if (b.at && SHOP.has(b.category)) shops.insert(b.at, { minX: b.at[0], maxX: b.at[0], minZ: b.at[1], maxZ: b.at[1] });
  const inside = (S: SpatialHash<Polygon>, x: number, z: number) => (S.at(x, z) ?? []).some((p) => inPolygon(p, x, z));
  return (x: number, z: number) => {
    if (inside(bare, x, z) || roadGap(x, z) < 10) return false;
    if (inside(green, x, z)) return true;
    let n = 0;
    for (const s of shops.query(x, z, 50)) if (Math.hypot(s[0] - x, s[1] - z) < 50 && ++n >= 2) return false;
    return true;
  };
}
