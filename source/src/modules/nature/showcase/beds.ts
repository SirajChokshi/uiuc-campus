import { blocksWay, isTree, type Level } from '../../../core/building-beds.ts';
import type { Door, LaidPlant } from '../../../core/building-plants.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { Layout, Plant } from '../layout.ts';
import type { Copy, Patch } from '../realism/planting-beds.ts';
import { SIZE, type Cells, type Grown, type Kind } from '../realism/planting-grow.ts';
import type { Soup } from '../realism/planting-soil.ts';
import { hash2, isSoft } from '../site.ts';
import { BED_MODELS, growBed, type BedModel } from './bed-grow.ts';
import { groundSoil, levelSoil } from './bed-soil.ts';
import { LEAF_MODELS } from './leaf-grow.ts';
import { potModels, spillModel } from './leaf-grow-vines.ts';
import { isGardenTree, trunkFor } from '../../../core/building-garden.ts';

type Ground = (x: number, z: number) => number;
type Tint = (color: number | undefined, dye: number | undefined, lum: number) => Pick<Copy, 'color' | 'paint'>;

export const levelY = (l: Level, ground: Ground) => l.y ?? ground(l.at[0], l.at[1]) + l.raise!;

export function unfitRaised(p: LaidPlant, doors: readonly Door[]): string {
  for (const d of doors) if (blocksWay(d, p.x, p.z, isTree(p.model) || trunkFor(p.model) ? 0.3 : p.width / 2)) return `blocks the door at (${d.at[0].toFixed(1)}, ${d.at[1].toFixed(1)})`;
  return '';
}

const as = (m: BedModel) => m as string as Kind;
const SIZES: Record<string, readonly [number, number, number]> = { ...SIZE, ...Object.fromEntries(Object.entries({ ...BED_MODELS, ...LEAF_MODELS }).map(([m, b]) => [m, b.size])) };
export const sizeOf = (kind: Kind) => SIZES[kind];
export const footOf = (c: Copy) => (isTree(c.kind) || isGardenTree(c.kind) ? 0.6 : SIZES[c.kind][0] * c.sx);
const EDGING: Record<string, number> = { steel: 0x2c2622, stone: 0x8a847a, brick: 0x6e463a, timber: 0x6a5440 };
export const drawsBed = (l: LaidPlant) => !!l.spill || l.model === 'pot' || isTree(l.model);

export function bedModels(L: Layout, cells: Cells | undefined): { kind: Kind; lods: Grown[]; ref: number; casts: boolean }[] {
  const plants = L.site?.grounds?.plants ?? [];
  if (!cells || !plants.length) return [];
  const want = new Set<BedModel>();
  for (const p of plants) { if (p.spill && !spillModel(p.spill)) want.add('spill'); if ((p.model === 'pot' && !potModels(p.vines).body) || isTree(p.model)) want.add(p.model === 'pot' ? 'drape' : (p.model as BedModel)); if (p.soil?.runs) want.add(`edge_${p.soil.edge}` as BedModel); }
  return [...want].map((m) => ({ kind: as(m), lods: growBed(m, cells), ref: BED_MODELS[m].ref ?? 0.2, casts: BED_MODELS[m].casts }));
}

export function arrangeBed(l: LaidPlant, p: Plant, out: Copy[], tint: Tint): boolean {
  const id = (l.seed * 1e6) | 0;
  if (isTree(l.model)) {
    const m = BED_MODELS[l.model as BedModel], w = l.width / m.size[0], h = l.height / m.size[1];
    out.push({ kind: as(l.model as BedModel), x: p.x, y: p.y - 0.03, z: p.z, yaw: p.yaw, sx: w, sy: h, sz: w, seed: l.seed, ...(l.model === 'blossom' ? { color: l.color ?? 0xbc7090, paint: 1 } : tint(l.color, l.dye, m.lum)) });
    return true;
  }
  l.spill?.runs.forEach((r, i) => {
    const m = spillModel(l.spill!) ?? 'spill', [W, H] = sizeOf(m as Kind), seed = hash2(id, i, 3);
    out.push({ kind: m as Kind, x: r.x + r.nx * r.rim, y: p.y + 0.03, z: r.z + r.nz * r.rim, yaw: Math.atan2(r.nx, r.nz), sx: r.len / W, sy: r.drop / H, sz: 1, seed, ...tint(l.spill!.color, l.spill!.dye, BED_MODELS.spill.lum) });
  });
  if (l.model !== 'pot') return false;
  const [W, H] = BED_MODELS.drape.size, w = l.width / W, h = l.height / H, R = l.width / 2, { body, fall, spike } = potModels(l.vines), look = tint(l.leaves?.color, l.leaves?.dye, BED_MODELS.drape.lum);
  out.push({ kind: (body ?? 'drape') as Kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw, sx: w, sy: h, sz: w, seed: l.seed, ...look });
  if (spike) out.push({ ...out[out.length - 1], kind: spike as Kind });
  if (fall) {
    const [FW, FH] = LEAF_MODELS[fall].size, k = Math.max(3, Math.round((R * 6.283) / 0.8)), len = (R * 6.283) / k;
    for (let i = 0; i < k; i++) {
      const a = p.yaw + (i / k) * 6.283, c = Math.cos(a), s = Math.sin(a), q = hash2(id, i, 9);
      out.push({ kind: fall as Kind, x: p.x + c * R * 0.95, y: p.y + 0.02, z: p.z + s * R * 0.95, yaw: Math.atan2(c, s), sx: (len * 1.15) / FW, sy: (l.vines!.drop! * (0.9 + q * 0.15)) / FH, sz: 1, seed: q, ...look });
    }
  }
  const n = l.width > 0.9 ? 4 : 3, [AW, AH] = SIZE.annual;
  for (let i = 0; i < n; i++) {
    const q = hash2(id, i, 7), a = p.yaw + (i / n) * 6.283 + (q - 0.5) * 0.6, r = R * (0.45 + q * 0.2), f = Math.min(1.1, Math.max(0.5, (l.width * (n > 3 ? 0.62 : 0.72)) / AW)) * (0.9 + q * 0.2);
    out.push({ kind: 'annual', x: p.x + Math.cos(a) * r, y: p.y + 0.04, z: p.z + Math.sin(a) * r, yaw: q * 40, sx: f, sy: Math.min(f * 1.3, Math.max(f * 0.8, (l.height * 0.7) / AH)), sz: f, seed: q, color: l.color ?? 0xa02a28, paint: 1 });
  }
  return true;
}

const open = (L: Layout, x: number, z: number) => { const s = L.site.surface(x, z); return isSoft(s) || s === 'gravel'; };

const edging = new WeakMap<LaidPlant, Patch>();
export function bedEdging(L: Layout, ground: Ground, x: number, z: number, R: number): Patch[] {
  const out: Patch[] = [];
  for (const p of L.site?.grounds?.plants ?? []) {
    const s = p.soil;
    if (!s?.runs || Math.abs(p.x - x) > R || Math.abs(p.z - z) > R) continue;
    let e = edging.get(p);
    if (!e) {
      const copies: Copy[] = [], id = (p.seed * 1e6) | 0;
      let n = 0;
      for (const [a, b] of s.runs) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), count = Math.max(1, Math.round(len / 0.8)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        for (let i = 0; i < count; i++, n++) {
          const f = (i + 0.5) / count, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, q = hash2(id, n, 5);
          if (!open(L, x, z)) continue;
          const e = 0.5 / count, y = Math.min(ground(x, z), (ground(a[0] + (b[0] - a[0]) * (f - e), a[1] + (b[1] - a[1]) * (f - e)) + ground(a[0] + (b[0] - a[0]) * (f + e), a[1] + (b[1] - a[1]) * (f + e))) / 2);
          copies.push({ kind: as(`edge_${s.edge}` as BedModel), x, y: y - 0.01, z, yaw, sx: len / count, sy: 1, sz: 1, seed: q, color: EDGING[s.edge], paint: -2 });
        }
      }
      edging.set(p, (e = { x: p.x, y: ground(p.x, p.z), z: p.z, copies }));
    }
    if (e.copies.length) out.push(e);
  }
  return out;
}

const soils = new WeakMap<LaidPlant, Soup>();
export function bedSoils(L: Layout, ground: Ground, x: number, z: number, R: number, fine = true): Soup[] {
  const out: Soup[] = [], all = L.site?.grounds?.plants ?? [];
  for (const p of all) {
    if (!p.soil?.tone || p.soil.carpet || Math.abs(p.x - x) > R || Math.abs(p.z - z) > R) continue;
    let s = soils.get(p);
    if (!s) {
      const ring = p.soil.ring;
      s = p.level ? levelSoil(p.soil, levelY(p.level, ground)) : groundSoil(p.soil, ground, all.filter((q) => q.of === p.of && !q.level && q.model !== 'bed' && inPolygon([ring], q.x, q.z)).map((q): [number, number, number] => [q.x, q.z, isTree(q.model) || trunkFor(q.model) ? 0.35 : q.width / 2]), fine, (u, v) => open(L, u, v));
      soils.set(p, s);
    }
    if (s.idx.length) out.push(s);
  }
  return out;
}
