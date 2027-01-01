
import { hash2 } from '../site.ts';
import { SPECIES } from '../species.ts';

interface Described { extra?: Record<string, unknown> }
type Pt = [number, number];
type Region = { box: [number, number, number, number]; ring?: Pt[] };

export interface Haunt {
  regions: Region[];
  spots: Pt[];
  sp: number;
  classes: Set<number>;
  share: number;
  heights?: [number, number];
  widths?: [number, number];
  bounds: [number, number, number, number];
}

const SNAP = 6, SHARE = 0.85, LOW = 0.65, HIGH = 1.45;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBox = (v: unknown): v is [number, number, number, number] => Array.isArray(v) && v.length === 4 && v.every(num);
const isPt = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 2 && num(v[0]) && num(v[1]);

const box = ([a, b, c, d]: number[]): Region => ({ box: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)] });

export function regionsOf(v: unknown): Region[] {
  if (isBox(v)) return [box(v)];
  if (!Array.isArray(v) || !v.length) return [];
  if (v.every(isBox)) return v.map(box);
  if (v.length >= 3 && v.every(isPt)) {
    const ring = v.map((p): Pt => [p[0], p[1]]), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    return [{ box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], ring }];
  }
  return [];
}

function spotsOf(v: unknown): Pt[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((p): Pt[] => {
    const at = Array.isArray(p) ? p : (p as { at?: unknown } | null)?.at;
    if (!isPt(at)) return [];
    return [!Array.isArray(p) && at.length === 3 && num(at[2]) ? [at[0], at[2]] : [at[0], at[1]]];
  });
}

export const isLocal = (e: Described) => !!e.extra && (regionsOf(e.extra.area).length > 0 || spotsOf(e.extra.placements).length > 0);

const rangeOf = (v: unknown): [number, number] | undefined => (Array.isArray(v) && num(v[0]) && num(v[1]) && v[1] > v[0] ? [v[0], v[1]] : undefined);

const classNamed = (v: unknown) => SPECIES.findIndex((s) => s.id === v);

export function hauntOf(e: Described, fallback: number): Haunt {
  const x = e.extra ?? {}, spots = spotsOf(x.placements), regions = regionsOf(x.area);
  const own = classNamed(x.nature_class), sp = own >= 0 ? own : fallback;
  const classes = new Set([sp, ...[x.area_classes].flat().map(classNamed).filter((c) => c >= 0)]);
  const all = [...regions.map((r) => r.box), ...spots.map(([a, b]) => [a - SNAP, b - SNAP, a + SNAP, b + SNAP])];
  return {
    regions, spots, sp, classes, share: num(x.area_share) ? Math.min(1, Math.max(0, x.area_share)) : SHARE,
    heights: rangeOf(x.area_heights),
    widths: rangeOf(x.area_widths),
    bounds: [Math.min(...all.map((b) => b[0])), Math.min(...all.map((b) => b[1])), Math.max(...all.map((b) => b[2])), Math.max(...all.map((b) => b[3]))],
  };
}

const inBox = ([a, b, c, d]: number[], x: number, z: number) => x >= a && z >= b && x <= c && z <= d;
function inRegion({ box: b, ring }: Region, x: number, z: number) {
  if (!inBox(b, x, z)) return false;
  if (!ring) return true;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

interface Spot { x: number; z: number; sp: number; height: number; radius: number; roll: number; taxon?: string }
export interface Hero { model: number; height: number; weight: number; haunt: Haunt }

export function heroesFor(trees: readonly Spot[], heroes: Hero[]): Map<number, number> {
  const out = new Map<number, number>();
  if (!heroes.length) return out;
  heroes = [...heroes].sort((a, b) => a.model - b.model);
  trees.forEach((t, i) => {
    let list: Hero[] | undefined;
    const width = t.radius / t.height;
    for (const h of heroes) {
      const { haunt } = h;
      if (!haunt.regions.length || !haunt.classes.has(t.sp) || !inBox(haunt.bounds, t.x, t.z)) continue;
      if (haunt.sp !== t.sp && t.taxon) continue;
      if (haunt.widths && !(width >= haunt.widths[0] && width <= haunt.widths[1])) continue;
      const lo = haunt.heights?.[0] ?? h.height * LOW, hi = haunt.heights?.[1] ?? h.height * HIGH;
      if (t.height >= lo && t.height <= hi && haunt.regions.some((r) => inRegion(r, t.x, t.z))) (list ??= []).push(h);
    }
    if (!list) return;
    const own = list.filter((h) => h.haunt.sp === t.sp);
    if (own.length) list = own;
    const shaped = list.filter((h) => h.haunt.widths);
    if (shaped.length) list = shaped;
    if (hash2(t.roll, 71, 5) >= Math.max(...list.map((h) => h.haunt.share))) return;
    const w = list.map((h) => h.weight * h.haunt.share * (Math.exp(-((Math.log(t.height / h.height) / 0.3) ** 2)) + 1e-3));
    let r = hash2(t.roll, 72, 5) * w.reduce((a, b) => a + b, 0);
    out.set(i, (list.find((_, k) => (r -= w[k]) <= 0) ?? list[0]).model);
  });
  for (const h of heroes) for (const [x, z] of h.haunt.spots) {
    let best = -1, near = SNAP;
    trees.forEach((t, i) => { if (Math.abs(t.x - x) > SNAP) return; const d = Math.hypot(t.x - x, t.z - z); if (d < near) { near = d; best = i; } });
    if (best >= 0) out.set(best, h.model);
  }
  return out;
}
