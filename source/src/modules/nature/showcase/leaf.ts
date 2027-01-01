import { edgeGap } from '../../../core/building-beds.ts';
import { isGardenTree, trunkFor } from '../../../core/building-garden.ts';
import type { LaidPlant } from '../../../core/building-plants.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { Layout, Plant, PlantKind, Use } from '../layout.ts';
import type { Copy, Patch } from '../realism/planting-beds.ts';
import { type Cells, type Grown, type Kind } from '../realism/planting-grow.ts';
import { hash2, isSoft } from '../site.ts';
import { FINER, LEAF_MODELS, carpetModel, growLeaf, runModels, leavesFor, type GrownLeaves, type LeafModel } from './leaf-grow.ts';

type Ground = (x: number, z: number) => number;
const as = (m: LeafModel) => m as string as Kind;

export const doubled = (paint: number) => paint < -1 && paint > -1.5;

const GRASSES = new Set<string>(['leaf_feather', 'leaf_arch', 'leaf_miscanthus']);

export function leafModels(L: Layout, cells: Cells | undefined, grown: GrownLeaves = {}): { kind: Kind; lods: Grown[]; ref: number; casts: boolean; own: boolean }[] {
  if (!cells) return [];
  const want = leavesFor(L.site?.grounds?.plants);
  return want.map((m) => ({ kind: as(m), lods: grown[m] ?? growLeaf(m, cells), ref: LEAF_MODELS[m].ref ?? 0.2, casts: LEAF_MODELS[m].casts, own: !Object.values(FINER).includes(m) && !GRASSES.has(m) && !trunkFor(m) }));
}

export function refine(l: LaidPlant | undefined, copies: Copy[], has: (k: Kind) => boolean) {
  const m = l && FINER[l.model];
  if (!l || !m || !has(as(m))) return;
  for (const c of copies) {
    if (l.model === 'stemmed' && c.sy < 0) {
      const [W, H] = LEAF_MODELS[m].size, odd = Math.abs(c.sx / c.sz) ** 0.5;
      Object.assign(c, { kind: as(m), sx: (l.width / W) * odd, sy: l.height / H, sz: l.width / W / odd });
    } else if (FINER[c.kind] === m) c.kind = as(m);
  }
}

type Tint = (color: number | undefined, dye: number | undefined, lum: number) => Pick<Copy, 'color' | 'paint'>;
const tintFor = (l: { color?: number; dye?: number }, m: LeafModel, tint: Tint): Pick<Copy, 'color' | 'paint'> =>
  LEAF_MODELS[m].ref ? { color: l.color ?? 0xa02a28, paint: 1 } : tint(l.color, l.dye, LEAF_MODELS[m].lum);

export function arrangeGarden(l: LaidPlant, p: Plant, out: Copy[], tint: Tint) {
  const m = l.model as LeafModel, [W, H] = LEAF_MODELS[m].size, w = l.width / W;
  out.push({ kind: as(m), x: p.x, y: p.y - 0.02, z: p.z, yaw: p.yaw, sx: w, sy: l.height / H, sz: w, seed: l.seed, ...tintFor(l, m, tint) });
}

export function gardenStand(l: LaidPlant): { kind: PlantKind; use?: Use; tone: number } {
  if (GRASSES.has(l.model)) return { kind: 'grasses', tone: 0 };
  if (l.model === 'leaf_lily') return { kind: 'flowers', tone: 1 };
  return { kind: 'shrub', use: l.model === 'leaf_rose' || l.model === 'leaf_azalea' || l.model.startsWith('leaf_airy') || isGardenTree(l.model) ? 'accent' : l.model === 'leaf_cube' || l.model === 'leaf_dome' || l.model === 'leaf_legged' ? 'round' : 'evergreen', tone: l.model === 'leaf_rose' || l.model === 'leaf_azalea' ? 0 : 1 };
}

const carpets = new WeakMap<LaidPlant, Patch[]>();
function carpetOfBed(L: Layout, p: LaidPlant, ground: Ground, tint: Tint): Patch[] {
  const s = p.soil!, ring = s.ring, id = (p.seed * 1e6) | 0, m = carpetModel(s.carpet!), look = tintFor(s.carpet!, m, tint);
  let best = 0, ux = 1, uz = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > best + 1e-6) { best = d; ux = (b[0] - a[0]) / d; uz = (b[1] - a[1]) / d; } });
  const A = ring.map(([x, z]) => x * ux + z * uz), B = ring.map(([x, z]) => z * ux - x * uz);
  const a0 = Math.min(...A), b0 = Math.min(...B), la = Math.max(...A) - a0, lb = Math.max(...B) - b0;
  const na = Math.max(1, Math.round(la / 0.95)), nb = Math.max(1, Math.round(lb / 0.95)), pa = la / na, pb = lb / nb, yaw = Math.atan2(-uz, ux);
  const level = p.level ? (p.level.y ?? ground(p.level.at[0], p.level.at[1]) + p.level.raise!) : undefined;
  const groups = new Map<number, Patch>();
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    const a = a0 + (i + 0.5) * pa, b = b0 + (j + 0.5) * pb, x = a * ux - b * uz, z = a * uz + b * ux;
    if (!inPolygon([ring], x, z)) continue;
    if (level === undefined) { const f = L.site.surface(x, z); if (!isSoft(f) && f !== 'gravel') continue; }
    const fit = Math.min(1, Math.max(0.45, (edgeGap(ring, x, z) * 2.1) / Math.min(pa, pb))), q = hash2(id, i * 977 + j, 11);
    const y = level ?? ground(x, z), key = Math.floor(i / 8) * 1000 + Math.floor(j / 8);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { x, y, z, copies: [] }));
    g.copies.push({ kind: as(m), x, y: y - (level === undefined ? 0.02 : 0.03), z, yaw: yaw + (q < 0.5 ? Math.PI : 0), sx: pa * fit, sy: 0.85 + q * 0.35, sz: pb * fit, seed: q, ...look });
  }
  return [...groups.values()];
}

function runOf(L: Layout, p: LaidPlant, ground: Ground, tint: Tint): Patch[] {
  const r = p.soil!.run!, [low, high = low] = runModels(r), [W, H] = LEAF_MODELS[low].size, id = (p.seed * 1e6) | 0, ivy = r.kind === 'ivy';
  const look = tintFor(r, low, tint), level = p.level ? (p.level.y ?? ground(p.level.at[0], p.level.at[1]) + p.level.raise!) : undefined;
  const out: Patch[] = [];
  let g: Patch | undefined;
  r.pieces.forEach((q, i) => {
    if (!ivy && level === undefined) { const f = L.site.surface(q.x, q.z); if (!isSoft(f) && f !== 'gravel') return; }
    const y = level ?? ground(q.x, q.z), yaw = Math.atan2(-q.nx, -q.nz);
    if (!g || Math.hypot(g.x - q.x, g.z - q.z) > 6) out.push((g = { x: q.x, y: ivy ? y + r.height / 2 : y, z: q.z, copies: [] }));
    if (!ivy) { g.copies.push({ kind: as(low), x: q.x, y: y - 0.02, z: q.z, yaw, sx: q.len / W, sy: r.height / H, sz: 1, seed: hash2(id, i, 13), ...look }); return; }
    const rows = Math.max(1, Math.round(r.height / H)), each = r.height / rows;
    for (let j = 0; j < rows; j++) {
      const s = hash2(id, i * 31 + j, 17), top = j === rows - 1;
      g.copies.push({ kind: as(top ? high : low), x: q.x + q.nx * 0.04, y: y + j * each - (j ? 0.1 : 0.05), z: q.z + q.nz * 0.04, yaw, sx: q.len / W, sy: ((each + 0.1) / H) * (top ? 0.94 + s * 0.1 : 1), sz: 1, seed: s, ...look });
    }
  });
  return out;
}

export function carpetsNear(L: Layout, ground: Ground, x: number, z: number, R: number, tint: Tint): Patch[] {
  const out: Patch[] = [];
  for (const p of L.site?.grounds?.plants ?? []) {
    if (!(p.soil?.carpet || p.soil?.run) || Math.abs(p.x - x) > R + 40 || Math.abs(p.z - z) > R + 40) continue;
    let c = carpets.get(p);
    if (!c) carpets.set(p, (c = [...(p.soil.carpet ? carpetOfBed(L, p, ground, tint) : []), ...(p.soil.run ? runOf(L, p, ground, tint) : [])]));
    for (const g of c) if (Math.abs(g.x - x) < R && Math.abs(g.z - z) < R) out.push(g);
  }
  return out;
}
