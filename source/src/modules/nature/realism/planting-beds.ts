import { hardGrounds, type HardRect } from '../../../core/hard-ground.ts';
import type { Area, Bounds, Building, Entrance } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Layout, Plant, PlantKind, Tree } from '../layout.ts';
import { Grid, doorRoom, hash2, hashStr, noise2, ringDist } from '../site.ts';
import { isPlanterBed, sowPlanter } from '../storefronts/planter-beds.ts';
import { SIZE, type Kind } from './planting-grow.ts';
import { arrangeLaid } from '../showcase/plants.ts';

export const OWN = new Set<PlantKind>(['shrub', 'hedge', 'flowers', 'grasses', 'bed', 'cover', 'ivy']);

export interface Copy { kind: Kind; x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; seed: number; color: number; paint: number }

interface Palette { kind: Kind; colors: number[] }
const P = (kind: Kind, ...colors: number[]): Palette => ({ kind, colors: colors.length ? colors : [0xffffff] });
const MARIGOLD = P('marigold', 0xc8aa34, 0xccb03e, 0xc4a02e), DAISY = P('shasta', 0xb2b0a6, 0xacaaa0),
  CONE = P('cone', 0xc8a434, 0xbc84ae, 0xc2a030, 0xb87ea4), ANNUAL = P('annual', 0x9a302c, 0xb0aca4, 0xb86888, 0x7c68b0, 0x86549a), SALVIA = P('salvia', 0x6a6290, 0x72689a),
  HYD = P('hydrangea', 0xbcbeae, 0xb8bea4, 0xb4b0d4, 0xa4b0d4), HOSTA = P('hosta'), PALE = P('hosta_pale'), FERN = P('fern'), BOX = P('boxwood'), YEW = P('yew'), VIB = P('viburnum');

const S = {
  bloom: [ANNUAL, MARIGOLD, ANNUAL, DAISY, CONE], native: [CONE, DAISY, SALVIA, P('cone', 0xbc84ae, 0xc4982e)], border: [HOSTA, PALE, HOSTA, FERN], shade: [HOSTA, FERN, PALE],
  shrubs: [YEW, BOX, VIB, P('privet'), YEW, HYD, BOX], accent: [HYD, VIB, HYD], hedge: [P('hedge_yew'), P('hedge_box')], grass: [P('reed'), P('fountain')],
};

export interface Pot { x: number; y: number; z: number; yaw: number; tone: number }
export const URN = { top: 0.98, rim: 0.5 };

const fit = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
type Put = (pal: Palette, pickC: number, x: number, y: number, z: number, yaw: number, w: number, h: number, d: number, seed: number) => void;

export function arrange(p: Plant, ground: (x: number, z: number) => number, out: Copy[], L?: Layout) {
  const exact = (p as Plant & { exact?: Copy[] }).exact;
  if (exact) { for (const e of exact) out.push(e.sy < 0 ? { ...e, sy: -e.sy, sz: -Math.abs(e.sz) } : e); return; }
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), id = (p.seed * 1e6) | 0;
  const put: Put = (pal, k, x, y, z, yaw, w, h, d, seed) => {
    const [W, H, D] = SIZE[pal.kind], on = pal.colors[0] !== 0xffffff;
    out.push({ kind: pal.kind, x, y, z, yaw, sx: w / W, sy: h / H, sz: d / D, seed, color: pal.colors[k % pal.colors.length], paint: on ? 1 : 0 });
  };
  const one = (pal: Palette, k: number, lx: number, lz: number, w: number, h: number, i: number, lo = 0.55, hi = 1.6) => {
    const [W, H] = SIZE[pal.kind], r = hash2(id, i, 71), f = fit(Math.sqrt((w / W) * (h / H)), lo, hi);
    const x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c, wide = fit(w / W, f * 0.88, f * 1.15), tall = fit(h / H, f * 0.88, f * 1.12);
    put(pal, k, x, lx || lz ? ground(x, z) - 0.02 : p.y - 0.02, z, r * 40, wide * W, tall * H, wide * W, r);
  };
  const choose = (l: Palette[], k = p.tone) => l[k % l.length];
  if (arrangeLaid(p, out)) return;
  if (L && fillStrip(p, L, ground, out)) return;

  switch (p.kind) {
    case 'hedge': {
      const pal = choose(S.hedge, p.tone + Math.floor(noise2(p.x / 40, p.z / 40, 3) * (p.tone ? 1 : 4)));
      const n = Math.max(1, Math.round(p.sz / 2));
      for (let i = 0; i < n; i++) { const l = ((i + 0.5) / n - 0.5) * p.sz; put(pal, 0, p.x + l * s, p.y - 0.03, p.z + l * c, p.yaw, p.sx, p.sy, p.sz / n + 0.04, hash2(id, i, 5)); }
      break;
    }
    case 'grasses': {
      const pal = choose(S.grass);
      if (p.sz > 2) {
        for (let i = 0; i < 7; i++) { const r = hash2(id, i, 8); one(choose(S.grass, i % 3 ? p.tone : p.tone + 1), 0, (r - 0.5) * p.sx * 0.6, ((i + 0.5) / 7 - 0.5) * p.sz * 0.9, 0.9, 0.7 + r * 0.35, i); }
      } else one(pal, 0, 0, 0, p.sx * 0.9, p.sy * (pal.kind === 'reed' ? 1.15 : 0.9), 0);
      break;
    }
    case 'shrub': {
      const pal = p.use === 'evergreen' ? YEW : p.use === 'round' ? BOX : p.use === 'accent' ? choose(S.accent) : choose(S.shrubs);
      const q = !p.use && p.sy > 2 ? S.shrubs[0] : pal;
      const k = p.use ? 0.95 : 0.78 + p.seed * 0.14;
      one(q, p.tone >> 1, 0, 0, p.sx * k, p.sy * (p.use ? 1 : 0.95), 0, 0.5, 2);
      break;
    }
    case 'flowers': {
      const role = p.use === 'bloom' ? S.bloom : p.use === 'native' ? S.native : p.use === 'shade' ? S.shade : p.use ? S.border : p.bed ? S.bloom : p.tone % 2 ? S.native : S.bloom;
      const [W] = SIZE[role[p.tone % role.length].kind], pitch = W * (p.use ? 0.85 : 0.72);
      const nz = Math.max(1, Math.round(p.sz / pitch)), nx = p.use ? 1 : fit(Math.round(p.sx / pitch), 1, 3), span = p.use ? 4 : 3.5;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const r = hash2(id, i * 16 + j, 9), j2 = (hash2(id, j, i) - 0.5);
        const lx = ((i + 0.5) / nx - 0.5) * p.sx * (p.use ? 0.9 : 0.85) + (r - 0.5) * (p.use ? 0.2 : 0.25), lz = ((j + 0.5 + (i % 2) * 0.3) / (nz + (nx > 1 ? 0.3 : 0)) - 0.5) * p.sz * (p.use ? 1 : 0.92) + j2 * (p.use ? 0.12 : 0.25);
        const x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c;
        const n = noise2(x / span, z / span, 12), drift = n > (p.use ? 0.62 : 0.58);
        const k = p.tone + (drift ? 1 : 0), q = choose(role, drift && p.use === 'bloom' ? p.tone : k), [w, h] = SIZE[q.kind];
        if (!p.use && nx * nz > 4 && r < 0.12) continue;
        const g = fit(p.sy / h, 0.85, 1.15) * (p.use ? 0.85 + r * 0.25 : 0.72 + r * 0.25);
        one(q, k, lx || 1e-6, lz, w * g, h * g, i * 16 + j, 0.65, 1.4);
      }
      break;
    }
    case 'cover': {
      const nx = Math.max(1, Math.round(p.sx / 1.8)), nz = Math.max(1, Math.round(p.sz / 1.8));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const lx = ((i + 0.5) / nx - 0.5) * p.sx, lz = ((j + 0.5) / nz - 0.5) * p.sz, x = p.x + lx * c + lz * s, z = p.z - lx * s + lz * c, r = hash2(id, i * 8 + j, 3);
        put(P('cover'), 0, x, ground(x, z), z, p.yaw + (r < 0.5 ? 0 : Math.PI), p.sx / nx, 0.15 * (0.9 + r * 0.4), p.sz / nz, r);
      }
      break;
    }
    case 'ivy':
      put(P((['ivy', 'ivy_wide', 'ivy_tall'] as const)[Math.floor(hash2(id, 2, 3) * 3)]), 0, p.x, p.y - 0.1, p.z, p.yaw, p.sx * 1.05, p.sy * 1.1, 0.3, p.seed);
      break;
    default: break;
  }
}

type Stock = [pal: Palette, height: number];
interface Scheme { edge: Palette[]; mid: Stock[]; back: Stock[]; shrub: Palette[] }
const PINK = P('drift_cone', 0xbc84ae), GOLD = P('drift_cone', 0xc8a434), RED = P('drift_annual', 0x9a302c), WHITE = P('drift_annual', 0xaeaaa2), SHASTA = P('drift_shasta', 0xb0aea4), ROSE = P('drift_annual', 0xb86888), VIOLET = P('drift_annual', 0x7c68b0),
  SPIKES = P('drift_salvia', 0x6a6290), LEMON = P('drift_marigold', 0xccb03a), REED = P('reed'), FOUNTAIN = P('fountain'), CREAM = P('hydrangea', 0xbcbeae);
const SCHEMES: Scheme[] = [
  { edge: [VIOLET, WHITE], mid: [[PINK, 0.78], [SHASTA, 0.7], [SPIKES, 0.8], [ROSE, 0.55]], back: [[REED, 1.25], [PINK, 0.9], [SPIKES, 0.9]], shrub: [CREAM, VIB] },
  { edge: [LEMON, WHITE], mid: [[GOLD, 0.78], [SPIKES, 0.82], [SHASTA, 0.7], [FOUNTAIN, 0.75]], back: [[GOLD, 0.9], [REED, 1.3], [FOUNTAIN, 0.9]], shrub: [BOX, YEW] },
  { edge: [RED, VIOLET], mid: [[PINK, 0.78], [SHASTA, 0.7], [SPIKES, 0.82], [PALE, 0.55]], back: [[FOUNTAIN, 0.9], [PINK, 0.88], [SPIKES, 0.9]], shrub: [CREAM, YEW] },
  { edge: [ROSE, PALE], mid: [[ROSE, 0.58], [SPIKES, 0.82], [SHASTA, 0.7], [VIOLET, 0.56]], back: [[PINK, 0.92], [REED, 1.25], [SPIKES, 0.9]], shrub: [P('hydrangea', 0xa4b0d4), BOX] },
  { edge: [LEMON, VIOLET], mid: [[GOLD, 0.8], [PINK, 0.78], [SPIKES, 0.82], [SHASTA, 0.72]], back: [[FOUNTAIN, 0.9], [GOLD, 0.9], [PINK, 0.9]], shrub: [CREAM, P('privet')] },
];
const MEADOW: Scheme = { edge: [FOUNTAIN], mid: [[GOLD, 0.8], [PINK, 0.82], [SHASTA, 0.72], [SPIKES, 0.82]], back: [[REED, 1.35], [GOLD, 0.9], [PINK, 0.9]], shrub: [] };
const SHADE: Stock[] = [[HOSTA, 0.55], [FERN, 0.68], [PALE, 0.52], [WHITE, 0.5]];

interface Strip { gap: Stock; front: Stock[] }
const LEAF: Stock = [PALE, 0.5], TUFT: Stock = [FOUNTAIN, 0.68], TALL: Stock = [FOUNTAIN, 0.95];
const bloom = (c: number, h = 0.62): Stock => [P('drift_cone', c), h];
const MAUVE = bloom(0x9c8494), IVORY = bloom(0xa8a290);
const STRIPS: Strip[] = [
  { gap: TALL, front: [LEAF, MAUVE, LEAF, TUFT] }, { gap: TALL, front: [LEAF, MAUVE, TUFT, LEAF] },
  { gap: bloom(0x9c8494, 0.78), front: [TUFT, MAUVE, LEAF, LEAF] }, { gap: bloom(0x9c8494, 0.78), front: [LEAF, MAUVE, TUFT, TUFT] },
];
const NORTH: Strip = { gap: [PALE, 0.6], front: [LEAF, IVORY, LEAF, LEAF] };
const SPREAD: Partial<Record<Kind, number>> = { hosta_pale: 0.58, fountain: 0.58, drift_cone: 0.74 };

export const onStrip = (p: Plant) => {
  const b = p.bed;
  return !!b && !p.use && !p.skin && b.ends === undefined && b.sx === 2.4 && b.sy === 0.04 && (p.kind === 'shrub' || p.kind === 'hedge' || p.kind === 'grasses');
};

const EDGES = [[LEAF, TUFT], [LEAF, TUFT], [TUFT, LEAF], [TUFT, LEAF]];

interface Clearings { clearings: readonly unknown[]; clears(kind: 'plants', x: number, z: number): boolean }

interface Place { i: number; n: number }
const places = new WeakMap<Plant, Place>();
function placeOf(p: Plant, L: Layout): Place {
  const known = places.get(p);
  if (known) return known;
  const b = p.bed!, c = Math.cos(b.yaw), s = Math.sin(b.yaw), step = b.sz - 0.05, row = new Map<number, Plant>();
  for (const q of L.plantsNear(b.x, b.z, 32)) {
    if (!onStrip(q) || q.kind !== p.kind || Math.abs(q.bed!.yaw - b.yaw) > 0.01 || Math.abs(q.bed!.sz - b.sz) > 0.01) continue;
    const dx = q.x - b.x, dz = q.z - b.z, t = (dx * s + dz * c) / step, k = Math.round(t);
    if (Math.abs(dx * c - dz * s) < 0.1 && Math.abs(t - k) < 0.1) row.set(k, q);
  }
  row.set(0, p);
  let lo = 0, hi = 0;
  while (row.has(lo - 1)) lo--;
  while (row.has(hi + 1)) hi++;
  for (let k = lo; k <= hi; k++) places.set(row.get(k)!, { i: k - lo, n: hi - lo + 1 });
  return places.get(p)!;
}

function fillStrip(p: Plant, L: Layout, ground: (x: number, z: number) => number, out: Copy[]) {
  if (!onStrip(p)) return false;
  const b = p.bed!, site = L.site, id = (p.seed * 1e6) | 0, c = Math.cos(b.yaw), s = Math.sin(b.yaw), half = b.sz / 2;
  const side = site.wallGap(b.x + c, b.z - s) >= site.wallGap(b.x - c, b.z + s) ? 1 : -1;
  const strip = -s * side < -0.6 ? NORTH : STRIPS[(p.tone >> 1) % STRIPS.length], { i: nth, n } = placeOf(p, L);
  const first = nth === 0, last = nth === n - 1;
  const trees = L.near(b.x, b.z, 4), paved = L.paved?.(b.x, b.z, 3) ?? [];
  const X = (o: number, t: number) => b.x + o * side * c + t * s, Z = (o: number, t: number) => b.z - o * side * s + t * c;
  const cut = (site as { grounds?: Clearings }).grounds;
  const cleared = (x: number, z: number, r: number) => !!cut?.clearings.length && (cut.clears('plants', x, z) || cut.clears('plants', x + r, z) || cut.clears('plants', x - r, z) || cut.clears('plants', x, z + r) || cut.clears('plants', x, z - r));
  const fits = (x: number, z: number, r: number) => !cleared(x, z, r * 0.8) && site.roadGap(x, z) >= r * 0.9 && site.keepGap(x, z) >= 0.5 && site.wallGap(x, z) >= Math.max(0.7, r) && site.soft(x, z, r * 0.7) && !site.blocked(x, z, 0.3)
    && !site.covered(x, z, 0.5) && !site.cleared(x, z, 0.5) && !paved.some((q) => inside(q, x, z, r * 0.8)) && !trees.some((q) => Math.hypot(q.x - x, q.z - z) < q.trunk + 0.5);
  const add = (pal: Palette, k: number, x: number, z: number, wide: number, tall: number, r: number) =>
    out.push({ kind: pal.kind, x, y: ground(x, z) - 0.02, z, yaw: r * 40, sx: wide, sy: tall, sz: wide, seed: r, color: pal.colors[k % pal.colors.length], paint: pal.colors[0] === 0xffffff ? 0 : 1 });
  const clump = ([pal, h]: Stock, o: number, t: number, r: number, i: number, most = 9, least = o, lip = 1.2) => {
    const v = 0.95 + hash2(id, i, 62) * 0.1, edge = half - r - 0.1;
    r *= v;
    t = fit(t, first ? -edge : -half, last ? edge : half);
    o = Math.max(least, Math.min(o, lip - r));
    while (!fits(X(o, t), Z(o, t), r)) { if ((o -= 0.15) < least - 1e-6) return; r *= 0.92; }
    const wide = r / SPREAD[pal.kind]!;
    add(pal, 0, X(o, t), Z(o, t), wide, fit((Math.min(h, most) * v) / SIZE[pal.kind][1], wide * 0.75, wide * 1.25), hash2(id, i, 61));
  };
  const short = n <= 3, group = strip.front[(short ? nth : nth >> 1) % strip.front.length];

  if (p.kind === 'hedge') {
    arrange(p, ground, out);
    const most = Math.max(0.5, p.sy * 0.65), step = b.sz - 0.05, r = 0.46, span = n * step - 2 * (r + 0.1);
    const kind = strip === NORTH ? LEAF : EDGES[(p.tone >> 1) % EDGES.length][(short ? nth : nth >> 1) & 1];
    for (const i of [0, 1]) clump(kind, 0.78, ((nth * 2 + i) / (n * 2 - 1) - 0.5) * span - (nth - (n - 1) / 2) * step, r, i + 1, most, 0.63, 1.25);
    return true;
  }
  const low = Math.max(0.45, p.sy * 0.6);
  const had = out.length;
  if (p.kind === 'shrub' && !short && !last && nth % 4 === 2) {
    clump(strip.gap, -0.3, -0.25, 0.62, 5, Math.max(0.8, p.sy));
    clump(group, 0.2, 0.35, 0.55, 6, Math.max(0.6, p.sy * 0.75));
    clump(group, 0.6, -0.45, 0.5, 7, low, 0.3);
  }
  if (out.length === had) {
    const pal = p.kind === 'grasses' ? S.grass[p.tone % 2] : S.shrubs[p.tone % S.shrubs.length], [W, H] = SIZE[pal.kind];
    const w = p.sx * (0.78 + p.seed * 0.12), h = p.sy * (pal.kind === 'reed' ? 1.15 : 0.95), f = fit(Math.sqrt((w / W) * (h / H)), 0.5, 2);
    const back = site.wallGap(X(-0.25, 0), Z(-0.25, 0)) > w * 0.6 ? -0.25 : 0;
    add(pal, p.tone >> 1, X(back, 0), Z(back, 0), fit(w / W, f * 0.88, f * 1.15), fit(h / H, f * 0.88, f * 1.12), hash2(id, 0, 71));
    if (!last) clump(p.kind === 'grasses' ? LEAF : strip.gap, 0.05, half, 0.52, 6, Math.max(0.6, p.sy * 0.85));
    if (short || b.sz > 2.1) for (const e of [-1, 1]) clump(group, 0.7, e * half * 0.5, 0.48, e + 2, low, 0.4);
    else clump(group, 0.7, half * 0.35, 0.52, 1, low, 0.4);
  }
  return true;
}

interface Plot { area: Area; b: Bounds; scheme: Scheme; seed: number; prairie: boolean }
export interface Patch { x: number; y: number; z: number; copies: Copy[] }
const SQUARE = 8, ROWS = 9;

export class Gardens {
  private L: Layout;
  private ground: (x: number, z: number) => number;
  private plots = new Map<Area, Plot>();
  private planters = new Set<Area>();
  private index = new Grid<Plot>(64);
  private grown = new Map<number, Patch>();
  private owed: [number, number][] = [];

  constructor(L: Layout, ground: (x: number, z: number) => number) {
    this.L = L; this.ground = ground;
    for (const { area, ground: g, size, b } of L.site.areaInfo) {
      const name = area.name ?? '', seed = hashStr(area.id), wild = /rain|prairie|pollinator|wildflower|native/i.test(name);
      if (g !== 'garden' || size > 1500 || /dry garden|rock garden|\bzen\b|\btea\b|japan/i.test(name)) continue;
      if (isPlanterBed(area)) this.planters.add(area);
      const plot = { area, b, scheme: wild ? MEADOW : SCHEMES[seed % SCHEMES.length], seed: seed % 997, prairie: /rain|prairie|pollinator|native/i.test(name) };
      this.plots.set(area, plot);
      this.index.add(plot, b.minX, b.minZ, b.maxX, b.maxZ);
    }
  }

  private plotAt(x: number, z: number) {
    const a = this.L.site.areaAt(x, z)?.item, plot = a && this.plots.get(a);
    return plot && !(plot.prairie && this.L.dressing.kinds.has('prairie')) ? plot : undefined;
  }

  replaces(p: Plant) {
    if (p.bed || p.use || (p.kind !== 'shrub' && p.kind !== 'flowers' && p.kind !== 'grasses')) return false;
    if (this.planters.size && this.index.at(p.x, p.z).length) { const a = this.L.site.areaAt(p.x, p.z)?.item; if (a && this.planters.has(a)) return true; }
    const u = Math.floor(p.x / 2.2 + 1e-6), v = Math.floor(p.z / 2.2 + 1e-6);
    return hash2(u, v, 11) === p.seed && this.index.at(p.x, p.z).length > 0 && !!this.plotAt(p.x, p.z);
  }

  near(x: number, z: number, r: number, ms: number) {
    const out: Patch[] = [], keys = new Set<number>();
    this.owed = [];
    this.index.each(x, z, r, ({ b }) => {
      for (let i = Math.floor(Math.max(b.minX, x - r) / SQUARE); i * SQUARE < Math.min(b.maxX, x + r); i++) for (let j = Math.floor(Math.max(b.minZ, z - r) / SQUARE); j * SQUARE < Math.min(b.maxZ, z + r); j++) {
        const k = Grid.key(i, j);
        if (keys.has(k)) continue;
        keys.add(k);
        const g = this.grown.get(k);
        if (!g) this.owed.push([i, j]); else if (g.copies.length) out.push(g);
      }
    });
    if (this.owed.length) {
      const far = ([i, j]: [number, number]) => Math.hypot((i + 0.5) * SQUARE - x, (j + 0.5) * SQUARE - z);
      this.owed.sort((a, b) => far(b) - far(a));
      this.grow(ms, out);
    }
    return out;
  }
  sown() { return this.grown.values(); }
  any(x: number, z: number, r: number) {
    let hit = false;
    this.index.each(x, z, r, ({ b }) => { hit ||= b.maxX > x - r && b.minX < x + r && b.maxZ > z - r && b.minZ < z + r; });
    return hit;
  }
  uncover(b: HardRect) {
    const hit: Patch[] = [];
    for (const g of this.grown.values()) {
      if (Math.abs(g.x - (b.minX + b.maxX) / 2) > (b.maxX - b.minX) / 2 + SQUARE || Math.abs(g.z - (b.minZ + b.maxZ) / 2) > (b.maxZ - b.minZ) / 2 + SQUARE) continue;
      const left = g.copies.filter((c) => !hardGrounds.near(c.x, c.z, 0.4));
      if (left.length < g.copies.length) { g.copies = left; hit.push(g); }
    }
    return hit;
  }
  clear() { this.grown.clear(); this.owed = []; }
  advance(ms: number) {
    if (!this.owed.length) return false;
    this.grow(ms);
    return !this.owed.length;
  }
  private grow(ms: number, out?: Patch[]) {
    if (ms <= 0) return;
    const end = performance.now() + ms;
    while (this.owed.length && performance.now() < end) {
      const [i, j] = this.owed.pop()!, g = this.sow(i, j);
      this.grown.set(Grid.key(i, j), g);
      if (out && g.copies.length) out.push(g);
    }
  }

  private sow(i: number, j: number): Patch {
    const L = this.L, site = L.site, copies: Copy[] = [], x0 = i * SQUARE, z0 = j * SQUARE, cx = x0 + SQUARE / 2, cz = z0 + SQUARE / 2, step = SQUARE / ROWS;
    let taken: Footprint[] | undefined, trees: Tree[] = [];
    if (this.planters.size) for (const a of this.planters) {
      const { b } = this.plots.get(a)!;
      if (b.maxX >= x0 && b.minX < x0 + SQUARE && b.maxZ >= z0 && b.minZ < z0 + SQUARE) sowPlanter(L, a, this.ground, x0, z0, SQUARE, copies);
    }
    for (let v = 0; v < ROWS; v++) for (let u = 0; u < ROWS; u++) {
      const U = i * ROWS + u, V = j * ROWS + v, r = hash2(U, V, 91), q = hash2(U, V, 92);
      const x = x0 + (u + 0.3 + (v & 1) * 0.4) * step + (q - 0.5) * 0.36, z = z0 + (v + 0.5) * step + (hash2(U, V, 93) - 0.5) * 0.3;
      const plot = this.plotAt(x, z);
      if (!plot || this.planters.has(plot.area)) continue;
      if (noise2(x / 2.2, z / 2.2, 94) + r * 0.12 < 0.24) continue;
      const road = site.roadGap(x, z), keep = site.keepGap(x, z);
      if (road < 0.8 || keep < 0.45) continue;
      const wall = site.wallGap(x, z);
      if (wall < 1 || !site.inBounds(x, z, 1) || !site.soft(x, z, 0.45) || site.blocked(x, z, 0.5) || site.covered(x, z, 0.6) || site.cleared(x, z, 0.6) || hardGrounds.near(x, z, 0.4) || site.grounds?.clears('plants', x, z)) continue;
      let rim = 6;
      for (const ring of plot.area.polygon) rim = ringDist(ring, x, z, rim);
      if (rim < 0.45) continue;
      if (!taken) { taken = [...L.plantsNear(cx, cz, SQUARE / 2 + 4).filter((p) => p.kind !== 'tuft' && p.kind !== 'ivy' && !this.replaces(p)), ...(L.paved?.(cx, cz, SQUARE / 2 + 1) ?? [])]; trees = L.near(cx, cz, SQUARE + 6); }
      if (taken.some((p) => inside(p, x, z, 0.35))) continue;
      let shade = false, trunk = false;
      for (const t of trees) { const d = Math.hypot(t.x - x, t.z - z); if (d < t.trunk + 0.6) trunk = true; if (d < t.radius * 0.55 + r * 0.6) shade = true; }
      if (trunk) continue;

      const { scheme: scheme, seed } = plot, depth = Math.min(road - 0.8, keep - 0.45, rim - 0.2) + (q - 0.5) * 0.5;
      const [drift, core] = driftAt(x, z, seed);
      let pal: Palette, h: number, wide = 1.4;
      if (shade) { [pal, h] = SHADE[drift % SHADE.length]; if (depth < 0.9) { pal = HOSTA; h = 0.5; wide = 1.25; } }
      else if (depth < 0.9) { pal = scheme.edge[noise2(x / 9, z / 9, seed) > 0.68 ? scheme.edge.length - 1 : 0]; h = SIZE[pal.kind][1] * 0.92; wide = 1.25; }
      else if (scheme.shrub.length && depth > 2 && drift % 5 === 4 && core < 0.24) {
        pal = scheme.shrub[(drift >> 3) % scheme.shrub.length]; wide = 1.6; h = (wide / SIZE[pal.kind][0]) * SIZE[pal.kind][1] * 0.85;
      } else {
        const layer = depth > 2 + noise2(x / 5, z / 5, 95) * 1.5 ? scheme.back : scheme.mid, mix = core > 0.45 && hash2(U, V, 98) < 0.25 ? 1 : 0;
        [pal, h] = layer[(drift + mix) % layer.length];
        if (layer === scheme.mid && hash2(U, V, 99) < 0.1) { pal = FOUNTAIN; h = 0.62; }
      }
      const [W, H] = SIZE[pal.kind], w = Math.min(1.3, (wide * 1.05) / W) * (0.92 + r * 0.16);
      const tall = fit((h * (0.92 + q * 0.16)) / H, w * 0.75, w * 1.25);
      copies.push({ kind: pal.kind, x, y: this.ground(x, z) - 0.02, z, yaw: q * 40, sx: w, sy: tall, sz: w, seed: r, color: pal.colors[drift % pal.colors.length], paint: pal.colors[0] === 0xffffff ? 0 : 1 });
    }
    return { x: cx, y: copies[0]?.y ?? 0, z: cz, copies };
  }
}

type Footprint = Pick<Plant, 'x' | 'z' | 'yaw' | 'sx' | 'sz'>;
function inside(p: Footprint, x: number, z: number, m: number) {
  const dx = x - p.x, dz = z - p.z, most = (p.sx + p.sz) / 2 + m * 1.5;
  if (Math.abs(dx) > most || Math.abs(dz) > most) return false;
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
  return Math.abs(dx * c - dz * s) < p.sx / 2 + m && Math.abs(dx * s + dz * c) < p.sz / 2 + m;
}

function driftAt(x: number, z: number, seed: number): [number, number] {
  const a = (seed % 31) * 0.1, c = Math.cos(a), s = Math.sin(a);
  const u = ((x * c - z * s) + noise2(x / 2, z / 2, 96) * 1.2) / 4.6, v = ((x * s + z * c) + noise2(x / 2, z / 2, 97) * 1.2) / 2.8;
  let best = 9, id = 0;
  for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) {
    const d = Math.hypot(i + 0.15 + hash2(i, j, seed) * 0.7 - u, j + 0.15 + hash2(i, j, seed + 1) * 0.7 - v);
    if (d < best) { best = d; id = Math.floor(hash2(i, j, seed + 2) * 720); }
  }
  return [id, best];
}

export function fillUrn(u: Pot, out: Copy[]) {
  const y = u.y + URN.top;
  const add = (pal: Palette, x: number, z: number, f: number, i: number, k = u.tone) => out.push({ kind: pal.kind, x: u.x + x, y: y - 0.03, z: u.z + z, yaw: i * 2 + u.yaw, sx: f, sy: f, sz: f, seed: hash2(u.tone, i, 2), color: pal.colors[k % pal.colors.length], paint: pal.colors[0] === 0xffffff ? 0 : 1 });
  const ring = S.bloom[u.tone % S.bloom.length];
  add(P('trail'), 0, 0, 1.02, 0);
  add(P('fountain'), 0, 0, 0.6, 1);
  for (let i = 0; i < 5; i++) add(ring, Math.cos(i * 1.257 + u.yaw) * 0.27, Math.sin(i * 1.257 + u.yaw) * 0.27, (0.52 / SIZE[ring.kind][0]) * (0.95 + hash2(u.tone, i, 4) * 0.15), i + 2, i === 2 ? u.tone + 1 : u.tone);
}

export function urnsAt(L: Layout, b: Building, doors: Entrance[], ground: (x: number, z: number) => number): Pot[][] {
  const site = L.site, h = hashStr(b.id), out: Pot[][] = [];
  if (b.landmark || L.dressing.heroes?.has(b.id) || !/^(academic|library|office|dorm|religious|hotel|dining|medical)$/.test(b.kind) || b.facade?.windowStyle === 'curtain' || (b.yearBuilt ?? 0) > 1995) return out;
  const free = (x: number, z: number) => {
    const w = site.wallGap(x, z), y = ground(x, z), surf = site.surface(x, z) ?? '';
    return w > 0.9 && w < 6 && site.inBounds(x, z, 2) && site.keepGap(x, z) >= 0.65 && site.roadGap(x, z) >= 0.8 && site.roadGap(x, z, false, true) > 2.5 && !/blocked|turf|wood/.test(site.ground(x, z))
      && (site.soft(x, z) || /concrete|sidewalk|paver|brick|stone/.test(surf)) && !site.blocked(x, z, 1.6) && !site.covered(x, z, 0.8) && !site.cleared(x, z, 0.8) && !hardGrounds.near(x, z, 0.6) && !site.grounds?.clears('plants', x, z, b.id)
      && Math.abs(ground(x + 0.6, z) - y) + Math.abs(ground(x, z + 0.6) - y) < 0.2 && !L.near(x, z, 1.6).length;
  };
  for (const e of doors) {
    if (!e?.at || e.treatment === 'archway' || e.treatment === 'porch') continue;
    if (site.quadGap(e.at[0], e.at[1]) > 45 && h % 100 > 60) continue;
    const [fx, fz] = yawForward(e.yaw ?? 0), room = doorRoom(b, e) + 0.8;
    for (const fwd of [1.5, 2.3, 3.2]) for (const more of [0, 0.8, 1.6, 2.6]) {
      const at = (side: number): [number, number] => [e.at[0] - fz * (room + more) * side + fx * fwd, e.at[1] + fx * (room + more) * side + fz * fwd];
      const spots = [at(-1), at(1)];
      if (!spots.every((p) => free(...p))) continue;
      const taken = L.plantsNear(e.at[0], e.at[1], room + 6).some((p) => !p.bed && p.kind !== 'leaves' && p.kind !== 'tuft' && spots.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 1.5));
      if (taken) continue;
      if (out.some(([u]) => Math.hypot(u.x - spots[0][0], u.z - spots[0][1]) < 1.5)) continue;
      out.push(spots.map(([x, z]) => ({ x, y: ground(x, z), z, yaw: e.yaw ?? 0, tone: h % 60 })));
      if (out.length >= 5) return out;
    }
    if (out.length) break;
  }
  return out;
}
