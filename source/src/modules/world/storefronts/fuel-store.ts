import type { Building, Business, TerrainGrid, WorldData, XZ } from '../../../core/data.ts';
import { sampleTerrain, yawFromDir } from '../../../core/geo.ts';
import type { Detail } from '../../signage/style.ts';
import { hex } from '../fuel/brands.ts';
import type { Look } from '../fuel/look.ts';
import type { Station } from '../fuel/plan.ts';
import { clamp, inRing, segDist } from '../util.ts';
import { cutWings, onWing, type LeanTo, type LeanToSpec } from './fuel-leanto.ts';
import { letterStoreSign } from './fuel-store-lettering.ts';
import { STORES } from './fuel-stores.ts';

export type Fitting = 'door' | 'meter' | 'gas' | 'vent' | 'ladder' | 'spout' | 'camera' | 'lamp' | 'bollard' | 'condenser' | 'wood' | 'board';
export interface Piece { kind: Fitting; s: number; w?: number; h?: number; y?: number; o?: number; color?: number; text?: string }
export interface Clad { material: string; color: number }

export interface Crown { s: number; w: number; peak: number }

export interface SideSpec {
  at: XZ;
  band?: boolean;
  out?: number;
  shop?: { from?: number; to?: number; bays: string };
  sign?: { s: number; h?: number; text?: string };
  crown?: Crown;
  pieces?: Piece[];
}
export interface Yard {
  runs?: { kind: 'fence' | 'block'; line: XZ[]; h: number; color?: number; bed?: number }[];
  shrubs?: { at: XZ[]; r: number; h: number; y?: number };
  poles?: { at: XZ; facing: XZ; h: number; color?: number; sign?: string }[];
  dish?: { at: XZ; facing: XZ };
  bins?: { at: XZ; facing: XZ; w?: number; d?: number; kind?: 'wood' | 'block'; color?: number }[];
  sheds?: { at: XZ; facing: XZ; w: number; d: number; h: number; color?: number }[];
}
export interface StoreSpec {
  building: string;
  height: number;
  wall: Clad;
  base?: Clad & { h: number };
  trim?: number;
  frame?: number;
  roof?: number;
  units?: XZ[];
  band: { y: number; out?: number };
  sides: SideSpec[];
  leanTos?: LeanToSpec[];
  annex?: boolean;
  yard?: Yard;
}

export interface Side extends Omit<SideSpec, 'at' | 'out' | 'shop' | 'sign' | 'crown' | 'pieces'> {
  a: XZ; len: number; tx: number; tz: number; nx: number; nz: number;
  ground: number[];
  out: number;
  bandY?: number;
  shop?: { from: number; to: number; bays: string; main: boolean };
  sign?: { s: number; h: number; w: number; y: number; text?: string; lettered?: boolean };
  crown?: Crown;
  pieces: Piece[];
}
export interface Store {
  station: string; building: string;
  base: number; height: number;
  wall: Clad; plinth: Clad & { h: number }; trim: number;
  band: { y: number; color: number; stripe: number; pin: number };
  sides: Side[];
  leanTos?: LeanTo[];
  footprint?: { whole: XZ[]; main: XZ[] };
  yard: Yard;
  runGround: number[][][]; binGround: number[]; shrubGround: number[]; poleGround: number[];
  annexes?: Store[];
}
type Dressed = Building & { fuelStore?: Store };
export const storeOf = (b: Building | undefined): Store | undefined => (b as Dressed | undefined)?.fuelStore;

export const SHOP_OUT = 0.45;
export const STRIPE = 0.14, LINE = 0.06;
export const onSide = (q: Side, s: number, o = 0): XZ => [q.a[0] + q.tx * s + q.nx * o, q.a[1] + q.tz * s + q.nz * o];
export const groundAlong = (ground: number[], len: number, s: number) => {
  const n = ground.length - 1, t = clamp(s / len, 0, 1) * n, i = Math.min(n - 1, Math.floor(t));
  return ground[i] + (ground[i + 1] - ground[i]) * (t - i);
};
export const bandOn = (st: Store, q: Side) => q.bandY ?? st.band.y;
export const groundOn = (q: Side, s: number) => groundAlong(q.ground, q.len, s);

function sidesOf(ring: XZ[]): Side[] {
  const out: Side[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.05) return;
    let a = p, tx = (q[0] - p[0]) / len, tz = (q[1] - p[1]) / len;
    if (inRing(ring, (p[0] + q[0]) / 2 - tz * 0.05, (p[1] + q[1]) / 2 + tx * 0.05)) { a = q; tx = -tx; tz = -tz; }
    out.push({ a, len, tx, tz, nx: -tz, nz: tx, ground: [0, 0], out: 0, pieces: [] });
  });
  return out;
}
const gap = (q: Side, [x, z]: XZ) => segDist(x, z, q.a, onSide(q, q.len));
const nearest = (sides: Side[], p: XZ) => sides.reduce((m, q) => (gap(q, p) < gap(m, p) ? q : m));
const along = (q: Side, [x, z]: XZ) => clamp((x - q.a[0]) * q.tx + (z - q.a[1]) * q.tz, 0, q.len);

export function planStore(spec: StoreSpec, b: Building, st: Station, terrain: TerrainGrid | undefined): Store {
  const base = b.baseY ?? 0, g = ([x, z]: XZ) => (terrain ? sampleTerrain(terrain, x, z) - base : 0);
  const whole = storeOf(b)?.footprint?.whole ?? b.polygon[0];
  const { ring, wings } = cutWings(whole, spec.leanTos ?? [], b.entrances ?? [], spec.height, spec.wall, spec.roof ?? 0x6a6c6e, g);
  const sides = sidesOf(ring), look: Look = st.look;
  for (const q of sides) { const n = Math.max(1, Math.ceil(q.len / 3)); q.ground = Array.from({ length: n + 1 }, (_, i) => g(onSide(q, (q.len * i) / n, 0.8))); }
  const door = b.entrances?.find((e) => e.main) ?? b.entrances?.[0], entry = door && nearest(sides, door.at);
  for (const sp of spec.sides) {
    const q = nearest(sides, sp.at), S = (s: number) => clamp(s < 0 ? q.len + s : s, 0, q.len);
    q.band = sp.band ?? !!(sp.shop || sp.sign);
    const over = wings.filter((w) => w.nx * q.nx + w.nz * q.nz > 0.99 && gap(q, onWing(w, w.len / 2)) < 0.2).map((w) => w.high);
    const bandY = Math.max(spec.band.y, ...over);
    if (q.band && bandY !== spec.band.y) q.bandY = bandY;
    if (sp.shop) q.shop = { from: S(sp.shop.from ?? 0), to: S(sp.shop.to ?? q.len), bays: sp.shop.bays, main: q === entry };
    q.out = q.shop ? Math.max(sp.out ?? 0, SHOP_OUT + 0.1) : sp.out ?? spec.band.out ?? 0.18;
    if (sp.crown) q.crown = { ...sp.crown, s: S(sp.crown.s) };
    if (sp.sign) {
      const s = S(sp.sign.s), lo = bandY + STRIPE + LINE + 0.06, hi = spec.height - 0.14;
      const h = Math.min(sp.sign.h ?? 0.95, hi - lo), w = Math.min(h * 4.6, (sp.crown?.w ?? q.len) - 0.6);
      q.sign = letterStoreSign({ s: clamp(s, w / 2 + 0.2, q.len - w / 2 - 0.2), h, w, y: (lo + hi - h) / 2, text: sp.sign.text }, q, look, bandY + STRIPE + LINE, spec.height);
    }
    q.pieces = (sp.pieces ?? []).map((p) => ({ ...p, s: S(p.s) }));
  }
  for (const q of sides) {
    q.out ||= spec.band.out ?? 0.18;
    if (!q.band && q.len > 6 && !q.pieces.some((p) => p.kind === 'spout')) for (const s of q.len > 14 ? [0.6, q.len - 0.6] : [0.6]) if (!q.pieces.some((p) => Math.abs(p.s - s) < 1) && !wings.some((w) => inRing(w.ring, ...onSide(q, s, 0.3)))) q.pieces.push({ kind: 'spout', s });
  }
  const yard = spec.yard ?? {};
  return {
    station: st.id, building: b.id, base, height: spec.height, wall: spec.wall,
    plinth: spec.base ?? { material: 'concrete', color: 0xa9a69e, h: spec.annex ? 0 : 0.3 }, trim: spec.trim ?? 0xd8d6d0,
    band: { y: spec.band.y, color: look.fascia, stripe: look.stripe, pin: look.pinline ?? 0xf0efea },
    sides, ...(wings.length ? { leanTos: wings, footprint: { whole, main: ring } } : {}), yard, runGround: (yard.runs ?? []).map((r) => r.line.slice(1).map((c, i) => {
      const a = r.line[i], n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 3));
      return Array.from({ length: n + 1 }, (_, k) => g([a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n]));
    })), binGround: [...(yard.bins ?? []), ...(yard.sheds ?? [])].map((r) => g(r.at)),
    shrubGround: (yard.shrubs?.at ?? []).map(g), poleGround: (yard.poles ?? []).map((r) => g(r.at)),
  };
}

const seg = (q: Side) => [...onSide(q, q.shop!.from), ...onSide(q, q.shop!.to)];

export function dressStores(data: WorldData, list: Station[], taken: (building: string, business: string) => boolean) {
  const byId = new Map((data.buildings ?? []).map((b) => [b?.id, b]));
  for (const st of list) for (const spec of [...(STORES[st.id] ?? [])].sort((m, n) => +!!m.annex - +!!n.annex)) {
    const b = byId.get(spec.building) as Dressed | undefined;
    if (!b || b.landmark || b.parts?.length || !(b.polygon?.[0]?.length >= 3) || taken(b.id, st.id)) continue;
    if ((data.businesses ?? []).some((o) => o?.buildingId === b.id && o.id !== st.id)) continue;
    const store = planStore(spec, b, st, data.terrain);
    const main = store.sides.find((q) => q.shop?.main);
    if (store.footprint) b.polygon = [store.footprint.main, ...b.polygon.slice(1)];
    b.height = spec.height - 0.4;
    b.levels = 1;
    b.floorHeight = b.groundFloorHeight = b.height;
    b.roof = { shape: 'flat', material: b.roof?.material ?? 'roof_membrane', color: spec.roof !== undefined ? hex(spec.roof) : b.roof?.color, parapet: 0.4, elements: spec.units ? spec.units.map((at) => ({ kind: 'hvac', at })) : b.roof?.elements };
    b.facade = { material: spec.wall.material, color: hex(spec.wall.color), trimMaterial: 'paint', trimColor: hex(store.trim), windowStyle: 'none', plinth: { height: 0 }, features: ['no_sign', 'no_cornice', 'no_porch', 'no_clutter'] };
    b.entrances = (b.entrances ?? []).map((e) => (e.kind === 'garage' ? { ...e, height: Math.min(e.height ?? 3, spec.band.y - 0.3) } : { ...e, treatment: 'flush', canopy: undefined, steps: 0 }));
    b.signs = [];
    b.absent = [...new Set([...(b.absent ?? []), 'signage', 'chimney'])];
    delete b.panels; delete b.bands; delete b.canopies; delete b.parapets;
    if (main) b.front = yawFromDir(main.nx, main.nz);
    b.fuelStore = store;
    if (spec.annex) { const host = shellOf(st); if (host) (host.annexes ??= []).push(store); continue; }
    (st as Station & { shell?: Store; keep?: Keep[] }).shell = store;
    (st as Station & { keep?: Keep[] }).keep = clearings(store);
    const biz = data.businesses?.find((o) => o?.id === st.id) as (Business & { detail?: Detail }) | undefined;
    if (!biz || !main) continue;
    const door = b.entrances.find((e) => e.main) ?? b.entrances[0];
    biz.at = onSide(main, along(main, door.at));
    biz.yaw = b.front;
    biz.frontageWidth = main.shop!.to - main.shop!.from;
    biz.awning = 'none';
    const more = store.sides.filter((q) => q.shop && q !== main).slice(0, 2);
    biz.detail = {
      form: 'shop', front: seg(main), exact: true, openings: main.shop!.bays, fascia: false, mount: 'wall', h: spec.band.y,
      wall: /^(brick|painted)/.test(spec.wall.material) ? spec.wall.material : /block/.test(spec.wall.material) ? 'painted_block' : 'stucco', wallColor: hex(spec.wall.color), base: hex(spec.base?.color ?? spec.wall.color),
      frame: hex(spec.frame ?? 0x2c2e31), band: hex(store.band.color), awning: 'none', blade: 'none', feats: [], posters: true, neon: true, observed: true, skipFixtures: ['fascia_band', 'cornice'],
      ...(more.length ? { sides: more.map(seg), sideDetail: more.map((q) => ({ openings: q.shop!.bays, mount: 'hidden' as const, fascia: false, exact: true })) } : {}),
    };
  }
}
export const shellOf = (s: Station): Store | undefined => (s as Station & { shell?: Store }).shell;

type Keep = { x: number; z: number; r: number };
function clearings(st: Store): Keep[] {
  const out: Keep[] = [], add = ([x, z]: XZ, r: number) => out.push({ x, z, r });
  for (const q of st.sides) for (const p of q.pieces) if (p.kind === 'door' || p.kind === 'wood' || p.kind === 'condenser' || p.kind === 'meter' || p.kind === 'gas' || p.kind === 'bollard') add(onSide(q, p.s, 0.8), p.kind === 'door' ? 1.8 : 1);
  for (const r of st.yard.runs ?? []) for (let i = 1; i < r.line.length; i++) {
    const [a, b] = [r.line[i - 1], r.line[i]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let j = 0; j <= n; j++) add([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n], 1.3 + (r.bed ?? 0) / 2);
  }
  for (const w of st.leanTos ?? []) {
    const n = Math.max(1, Math.ceil(w.len / 2)), m = Math.max(1, Math.ceil(w.depth / 2));
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) add(onWing(w, (w.len * (i + 0.5)) / n, (w.depth * (j + 0.5)) / m), 1.6);
  }
  for (const p of st.yard.shrubs?.at ?? []) add(p, st.yard.shrubs!.r + 0.8);
  for (const r of st.yard.poles ?? []) add(r.at, 1);
  for (const r of [...(st.yard.bins ?? []), ...(st.yard.sheds ?? [])]) add(r.at, Math.max(r.w ?? 4, r.d ?? 3) / 2 + 1);
  return out;
}
