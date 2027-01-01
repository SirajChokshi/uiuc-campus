import { waived } from '../../../core/building-door-access.ts';
import { crowdsDoor, doorOf, familyOf, isShrub, room, seenSize, type Door, type LaidPlant } from '../../../core/building-plants.ts';
import type { Building, Entrance } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import type { Layout, Plant, PlantKind, Use } from '../layout.ts';
import type { Copy } from '../realism/planting-beds.ts';
import type { Grown, Kind } from '../realism/planting-grow.ts';
import { isSoft, type Site } from '../site.ts';
import { isTree } from '../../../core/building-beds.ts';
import { isGardenTree, isGardenModel, trunkFor } from '../../../core/building-garden.ts';
import { arrangeBed, drawsBed, levelY, unfitRaised } from './beds.ts';
import { arrangeGarden, carpetsNear, gardenStand } from './leaf.ts';
import { STEM_HOST, addStems } from './stems.ts';

const laid = new WeakMap<Plant, LaidPlant>();
export const laidOf = (p: Plant) => laid.get(p);

const LUM: Partial<Record<Kind, number>> = { boxwood: 0.07, yew: 0.05, viburnum: 0.08, privet: 0.08, reed: 0.13, fountain: 0.12, hosta: 0.13, hosta_pale: 0.11, fern: 0.16 };
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const scaled = (c: number, k: number) => [16, 8, 0].reduce((o, s) => o | (srgb(lin(((c >> s) & 255) / 255) * k) << s), 0);

const kindOf = (m: string): Kind => (m === 'stemmed' ? STEM_HOST : (m as Kind));
function stand(p: LaidPlant): { kind: PlantKind; use?: Use; tone: number } {
  const m = p.model, tone = Math.floor(p.seed * 60);
  if (isGardenModel(m)) return gardenStand(p);
  if (isTree(m)) return { kind: 'shrub', use: 'accent', tone: 1 };
  if (m === 'hydrangea') return { kind: 'shrub', use: 'accent', tone: 0 };
  if (isShrub(m)) return { kind: 'shrub', use: m === 'yew' ? 'evergreen' : m === 'boxwood' ? 'round' : 'accent', tone: 1 };
  const f = m === 'pot' ? 'bloom' : familyOf(m);
  if (f === 'grass') return { kind: 'grasses', tone: m === 'reed' ? 0 : 1 };
  if (f === 'leaf') return { kind: 'flowers', use: m === 'fern' ? 'shade' : 'border', tone };
  const c = p.color ?? 0, r = c >> 16, g = (c >> 8) & 255, b = c & 255;
  return { kind: 'flowers', tone: b > r ? 3 : Math.abs(r - b) < 30 ? 2 : g > 150 ? 1 : g > 90 ? 4 : 0 };
}

export function unfit(p: LaidPlant, site: Site, trees: readonly { x: number; z: number; trunk: number }[], doors: readonly Door[] = []): string {
  if (p.level) return unfitRaised(p, doors);
  const tree = isTree(p.model) || trunkFor(p.model) > 0, { x, z } = p, r = tree ? p.width * 0.4 : p.width / 2, keep = tree ? 0.35 : room(p.model, p.width);
  const hard = (u: number, v: number) => {
    const s = site.surface(u, v);
    return isSoft(s) || (s === 'gravel' && site.grounds?.coverAt(u, v)?.surface === 'gravel') ? '' : s!;
  };
  const on = hard(x, z) || hard(x + keep * 0.6, z) || hard(x - keep * 0.6, z) || hard(x, z + keep * 0.6) || hard(x, z - keep * 0.6);
  if (on) return `on ${on}`;
  if (!site.grounds?.coverAt(x, z) && site.cleared(x, z, 0.05)) return 'on ground the world keeps clear';
  if (site.covered(x, z, 0.1)) return 'on ground a model keeps for itself';
  if (site.onPrint(x, z, keep * 0.5) || site.blocked(x, z, Math.max(-0.5, keep - 0.6))) return 'against street furniture';
  for (const d of doors) if (crowdsDoor(d, x, z, r) && !waived(site.grounds, p.of, d.at, 1)) return `blocks the door at (${d.at[0].toFixed(1)}, ${d.at[1].toFixed(1)})`;
  if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.trunk + keep * 0.6)) return 'against a tree';
  return '';
}

export function standLaid(L: Layout, buildings: readonly Building[], x0: number, z0: number, size: number, ground: (x: number, z: number) => number, entrances: (b: Building) => Entrance[], out: Plant[]) {
  const here = L.site.grounds!.plants.filter((p) => p.x >= x0 && p.x < x0 + size && p.z >= z0 && p.z < z0 + size);
  if (!here.length) return;
  const doors: Door[] = [];
  for (const b of buildings) {
    if (!(b.polygon?.[0]?.length >= 3)) continue;
    const q = boundsOf(b.polygon[0]);
    if (q.maxX < x0 - 12 || q.minX > x0 + size + 12 || q.maxZ < z0 - 12 || q.minZ > z0 + size + 12) continue;
    let l: Entrance[];
    try { l = entrances(b) ?? []; } catch { l = b.entrances ?? []; }
    for (const e of l) if (e?.at) doors.push(doorOf(e));
  }
  for (const p of here) {
    if (p.model === 'bed' || unfit(p, L.site, L.near(p.x, p.z, 4), doors)) continue;
    const plant: Plant = { ...stand(p), x: p.x, y: p.level ? levelY(p.level, ground) : ground(p.x, p.z), z: p.z, yaw: p.yaw, sx: p.width, sy: p.height, sz: p.width, seed: p.seed };
    laid.set(plant, p);
    out.push(plant);
  }
}

const tint = (color: number | undefined, dye: number | undefined, lum: number) => (dye ? { color: scaled(color!, 0.2 / lum), paint: -dye } : { color: 0xffffff, paint: 0 });

export function arrangeLaid(p: Plant, out: Copy[]) {
  const l = laid.get(p);
  if (!l) return false;
  if (isGardenModel(l.model)) { arrangeGarden(l, p, out, tint); return true; }
  if (drawsBed(l) && arrangeBed(l, p, out, tint)) return true;
  const kind = kindOf(l.model), [W, H] = seenSize(l.model), w = l.width / W, h = l.height / H;
  const odd = 0.95 + ((l.seed * 17) % 1) * 0.1;
  out.push({
    kind, x: p.x, y: p.y - 0.02, z: p.z, yaw: p.yaw, sx: w * odd, sy: l.model === 'stemmed' ? -h : h, sz: w / odd, seed: l.seed,
    color: l.dye ? scaled(l.color!, 0.2 / (LUM[kind] ?? 0.1)) : l.color ?? 0xffffff, paint: l.dye ? -l.dye : l.color === undefined ? 0 : 1,
  });
  return true;
}

export function shapedLods(kind: Kind, lods: Grown[], L: Layout): Grown[] {
  return kind === STEM_HOST && L.site?.grounds?.plants.some((p) => p.model === 'stemmed') ? addStems(lods) : lods;
}

export function trunkOf(p: Plant) {
  if (p.kind !== 'shrub' || p.use !== 'accent') return 0;
  const l = laid.get(p);
  if (l && isGardenTree(l.model)) return trunkFor(l.model) || (l.model === 'leaf_sapling' ? 0.1 : 0.3);
  return l && isTree(l.model) ? (l.model === 'blossom' ? 0.2 : 0.12) : 0;
}

export const laidCarpets = (L: Layout, ground: (x: number, z: number) => number, x: number, z: number, R: number) => carpetsNear(L, ground, x, z, R, tint);
