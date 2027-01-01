
import { isBedEntry, isRaised, isTree, layBeds, type BedExtras, type BedKit, type RaisedBed, type RaisedPlant } from './building-beds.ts';
import { CARPETED, CRIMSON, RUST, isGardenShrub, trunkFor, type PlantRun } from './building-garden.ts';
import type { ResolvedGrounds } from './building-grounds.ts';
import { onAccess, waived } from './building-door-access.ts';
import { offTerrace } from './building-terraces.ts';
import { objectAt } from './building-yard.ts';
import type { Area, Bounds, Building, Entrance, Polygon, Prop, Road, WorldData, XZ } from './data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, yawForward } from './geo.ts';

export interface SinglePlant { kind: string; at: XZ; width?: number; height?: number;   tone?: string }
export interface PlantBed { ring: XZ[]; mix?: string;   tone?: string;   height?: number; density?: number }
export type PlantEntry = SinglePlant | PlantBed | RaisedPlant | RaisedBed | PlantRun;

export interface LaidPlant extends BedExtras {
    of: string;
    entry: string;
  kind: string; model: string;
  x: number; z: number; width: number; height: number; yaw: number; seed: number;
    color?: number;
    dye?: number;
    fill?: boolean;
}
export interface Door { at: XZ; f: XZ; half: number; reach: number }

export const MAX_PLANTS = 80, MAX_SHRUBS = 24;
const MAX_LEAFY = 24;
const MAX_ENTRIES = 60, MAX_BEDS = 8, MAX_BED = 150;

type Family = 'shrub' | 'grass' | 'leaf' | 'bloom';
const MODELS: Record<string, [number, number, Family]> = {
  boxwood: [1.3, 1.0, 'shrub'], yew: [1.7, 1.2, 'shrub'], viburnum: [1.7, 1.5, 'shrub'], privet: [1.5, 1.25, 'shrub'], stemmed: [2.2, 2.6, 'shrub'], hydrangea: [1.7, 1.4, 'bloom'],
  reed: [0.9, 1.35, 'grass'], fountain: [1.1, 0.9, 'grass'],
  hosta: [1.1, 0.55, 'leaf'], hosta_pale: [1.1, 0.55, 'leaf'], fern: [1.1, 0.6, 'leaf'],
  annual: [0.7, 0.44, 'bloom'], marigold: [0.7, 0.46, 'bloom'], shasta: [0.8, 0.64, 'bloom'], cone: [0.8, 0.68, 'bloom'], salvia: [0.75, 0.6, 'bloom'],
  drift_annual: [1.35, 0.46, 'bloom'], drift_marigold: [1.35, 0.48, 'bloom'], drift_shasta: [1.35, 0.66, 'bloom'], drift_cone: [1.35, 0.72, 'bloom'], drift_salvia: [1.25, 0.7, 'bloom'],
};
export const isShrub = (model: string) => MODELS[model]?.[2] === 'shrub' || model === 'hydrangea' || isGardenShrub(model);
const isLeafy = (model: string) => MODELS[model]?.[2] === 'leaf' || MODELS[model]?.[2] === 'grass';
export const familyOf = (model: string): Family => MODELS[model][2];
export const seenSize = (model: string): [number, number] => (model === 'stemmed' ? [1.7, 1.5] : [MODELS[model][0], MODELS[model][1]]);

const LEAF: Record<string, [number, number]> = {
  dark: [0x26381f, 0.6], light: [0x6a8434, 0.55], gold: [0x8a8434, 0.7], red: [0x5a2420, 0.9], crimson: CRIMSON, rust: RUST, purple: [0x40222c, 0.9], blue: [0x4a6258, 0.55],
};
const BLOOM: Record<string, number> = { white: 0xb4b2a8, red: 0xa02a28, pink: 0xbc7090, purple: 0x7a5ca8, blue: 0x7c8cc8, yellow: 0xc8aa34, orange: 0xc4742c };
const HEAD: Record<string, number> = { white: 0xbcbeae, red: 0xa8343a, pink: 0xc07c98, purple: 0x8c6cb0, blue: 0x94a4d4, yellow: 0xc4b46a, orange: 0xc07a50 };
const BLOOMER: Record<string, string> = { white: 'cone', red: 'annual', pink: 'cone', purple: 'cone', blue: 'annual', yellow: 'cone', orange: 'cone' };
const OWN_BLOOM: Record<string, string> = { hydrangea: 'white', annual: 'red', marigold: 'yellow', shasta: 'white', cone: 'pink', salvia: 'purple' };

interface KindSpec {   models: string[]; width: [number, number]; height: [number, number];   size: [number, number] }
const K = (models: string[], width: [number, number], height: [number, number], size?: [number, number]): KindSpec => ({ models, width, height, size: size ?? [MODELS[models[0]][0], MODELS[models[0]][1]] });
const flower = (m: string) => K([m], [0.4, 1.8], [0.25, 1.1]);
export const PLANT_KINDS: Record<string, KindSpec> = {
  shrub: K(['boxwood'], [0.5, 2.4], [0.4, 2], [1.2, 0.9]),
  evergreen: K(['yew'], [0.7, 3], [0.5, 2.4], [1.5, 1.1]),
  loose: K(['viburnum'], [0.7, 3.2], [0.6, 2.8], [1.6, 1.4]),
  tall: K(['stemmed'], [1.4, 3.6], [1.8, 4]),
  flowering: K(['hydrangea'], [0.7, 2.8], [0.6, 2.2], [1.4, 1.15]),
  grass: K(['fountain', 'reed'], [0.5, 1.8], [0.5, 2], [1, 0.9]),
  flowers: K(['cone', 'annual'], [0.4, 1.8], [0.25, 1.1], [0.8, 0.6]),
  perennial: K(['hosta_pale'], [0.6, 1.7], [0.3, 0.95], [1, 0.5]),
  viburnum: K(['viburnum'], [0.8, 3.2], [0.7, 2.8]),
  privet: K(['privet'], [0.7, 2.8], [0.6, 2.4]),
  reed: K(['reed'], [0.5, 1.5], [0.8, 2]),
  fountain: K(['fountain'], [0.6, 1.8], [0.5, 1.4]),
  hosta: K(['hosta'], [0.6, 1.7], [0.3, 0.9]),
  fern: K(['fern'], [0.6, 1.7], [0.35, 0.95]),
  coneflower: flower('cone'), daisy: flower('shasta'), salvia: flower('salvia'), marigold: flower('marigold'), annual: flower('annual'),
};
const blooms = (k: KindSpec) => MODELS[k.models[0]][2] === 'bloom';
export const tonesOf = (kind: string) => (blooms(PLANT_KINDS[kind]) ? Object.keys(BLOOM) : ['green', ...Object.keys(LEAF)]);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const meet = (a: Bounds, b: Bounds, m = 0) => a.minX - m <= b.maxX && a.maxX + m >= b.minX && a.minZ - m <= b.maxZ && a.maxZ + m >= b.minZ;
const grow = (b: Bounds, m: number): Bounds => ({ minX: b.minX - m, minZ: b.minZ - m, maxX: b.maxX + m, maxZ: b.maxZ + m });
const r2 = (v: number) => Math.round(v * 100) / 100;

function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l, 0, 1) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
function edgeDist(r: XZ[], x: number, z: number) {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(x, z, r[j], r[i]));
  return d;
}
function gapTo(p: Polygon, x: number, z: number) {
  if (inPolygon(p, x, z)) return 0;
  let d = Infinity;
  for (const r of p) d = Math.min(d, edgeDist(r, x, z));
  return d;
}
function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function rng(seed: number) {
  let h = seed | 0;
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

 
export function doorOf(e: Entrance): Door {
  const w = Number.isFinite(e.width) ? e.width! : 1.2, steps = Number.isFinite(e.steps) ? clamp(e.steps!, 0, 12) : 0;
  return { at: [e.at[0], e.at[1]], f: yawForward(e.yaw ?? 0), half: Math.max(0.9, w / 2 + 0.4), reach: 4 + steps * 0.3 };
}
export function crowdsDoor(d: Door, x: number, z: number, r: number) {
  const px = x - d.at[0], pz = z - d.at[1], t = px * d.f[0] + pz * d.f[1];
  if (t < -1 - r * 0.5) return false;
  const s = clamp(t, 0, d.reach);
  return Math.hypot(px - d.f[0] * s, pz - d.f[1] * s) < d.half + r * 0.7;
}
export const room = (model: string, width: number) => (width / 2) * (model === 'stemmed' ? 0.6 : 0.7);

function shellsOf(b: Building): Polygon[] {
  const low = (b.parts ?? []).filter((p) => p?.polygon?.[0]?.length >= 3 && (p.minHeight ?? 0) < 2.5).map((p) => p.polygon);
  if (!low.length) return [b.polygon];
  const area = (p: Polygon) => Math.abs(ringArea(p[0]));
  return low.reduce((s, p) => s + area(p), 0) > area(b.polygon) * 0.5 ? low : [b.polygon, ...low];
}

const SOFT_COVER = new Set(['grass', 'mulch', 'gravel']);
const SHUT = new Set(['water', 'pitch', 'track', 'parking', 'plaza', 'construction', 'sand', 'field']);
const FLAT = /^(crossing|crosswalk|manhole|level_crossing|mural|power_line|tree|tree_row|shrub|bush|flowerbed|flower_bed)$/;
const BIG = /fountain|statue|shelter|memorial|monument|artwork|tower|pylon|installation/;
const WIDE = /bike_rack|bench|picnic|dumpster|bike_share|planter|billboard/;

export interface PlantSite {
  G: ResolvedGrounds; key: string; b: Building; data: WorldData;
  attempt: (label: string, fn: () => string | void) => void;
  no: (why: string) => never;
  spot: (x: number, z: number) => void;
  outline: (v: unknown) => { ring: XZ[]; b: Bounds };
  ways: (q: Bounds) => { r: Road }[];
  shells: (q: Bounds) => { b: Building }[];
  trees: Prop[];
}

interface Plot { a: Area; b: Bounds; size: number; shut: boolean; fixed: boolean }
interface Mapped { props: { p: Prop; b: Bounds }[]; plots: Plot[] }
const indexes = new WeakMap<ResolvedGrounds, Mapped>();
const holds = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function mappedOf(G: ResolvedGrounds, data: WorldData): Mapped {
  let m = indexes.get(G);
  if (m) return m;
  indexes.set(G, (m = { props: [], plots: [] }));
  for (const p of data.props ?? []) {
    if (!p || FLAT.test(p.kind)) continue;
    if ((p.points?.length ?? 0) > 1) m.props.push({ p, b: boundsOf(p.points!) });
    else if (isPt(p.at)) m.props.push({ p, b: { minX: p.at[0], maxX: p.at[0], minZ: p.at[1], maxZ: p.at[1] } });
  }
  for (const a of data.areas ?? []) {
    if (!(a?.polygon?.[0]?.length >= 3)) continue;
    const surf = a.tags?.surface ?? '';
    const shut = !!a.landmark || (SHUT.has(a.kind) && !(a.kind === 'parking' && /underground/.test(a.tags?.parking ?? ''))) || (a.kind === 'other' && !!surf && !/grass|chip|mulch|dirt|soil|ground|earth/.test(surf));
    if (shut || a.kind === 'garden') m.plots.push({ a, b: boundsOf(a.polygon[0]), size: Math.abs(ringArea(a.polygon[0])), shut, fixed: !!a.landmark || a.kind === 'water' || a.kind === 'pitch' || a.kind === 'track' });
  }
  return m;
}

class Ground {
  private S: PlantSite;
  private own: Polygon[];
  private others: { b: Building; p: Polygon; q: Bounds }[] = [];
  private doors: Door[] = [];
  private ways: { a: XZ; b: XZ; half: number; drive: boolean; name: string }[] = [];
  private lines: { a: XZ; b: XZ; half: number; name: string }[] = [];
  private posts: { x: number; z: number; r: number; name: string }[] = [];
  private areas: Plot[];
  private homes: boolean;
  private hard: boolean;

  constructor(S: PlantSite, q: Bounds) {
    this.S = S;
    const { G, b, data } = S, box = grow(q, 4), M = mappedOf(G, data);
    this.own = shellsOf(b);
    this.homes = G.kept.some((h) => meet(box, boundsOf(h.ring)));
    this.hard = G.covers.some((c) => !SOFT_COVER.has(c.surface) && meet(box, boundsOf(c.ring)));
    for (const { b: o } of S.shells(q)) {
      if (o.id !== b.id) for (const p of shellsOf(o)) { const pq = boundsOf(p[0]); if (meet(box, pq)) this.others.push({ b: o, p, q: pq }); }
      for (const e of o.entrances ?? []) if (isPt(e?.at) && holds(box, e.at[0], e.at[1], 8) && !(o.id === b.id && waived(G, b.id, e.at))) this.doors.push(doorOf(e));
    }
    const line = <T>(out: T[], pts: XZ[], make: (a: XZ, c: XZ) => T, m: number) => { for (let i = 1; i < pts.length; i++) if (meet(box, boundsOf([pts[i - 1], pts[i]]), m)) out.push(make(pts[i - 1], pts[i])); };
    for (const { r } of S.ways(q)) {
      const drive = isDrivable(r) || r.kind === 'rail';
      const half = Math.max(drive ? 1.25 : 0.4, (r.width || (drive ? 7 : 2)) / 2) + (r.kind === 'rail' ? 1.5 : r.sidewalk && r.sidewalk !== 'none' && drive && r.kind !== 'service' ? 2.5 : 0);
      line(this.ways, r.points, (a, c) => ({ a, b: c, half, drive, name: r.name || `${r.kind} ${r.id}` }), half);
    }
    for (const h of G.hedges) if (meet(box, h.b)) line(this.lines, h.path, (a, c) => ({ a, b: c, half: h.width / 2, name: 'a hedge' }), 1);
    for (const o of M.props) {
      if (!meet(box, o.b)) continue;
      const e = G.edits.get(o.p.id);
      if (e?.layer === 'props' && !e.to) continue;
      const p = o.p, name = `${p.kind} ${p.id}`;
      if ((p.points?.length ?? 0) > 1) line(this.lines, p.points!, (a, c) => ({ a, b: c, half: p.kind === 'hedge' ? 0.5 : 0.15, name }), 1);
      else this.posts.push({ x: p.at[0], z: p.at[1], r: Math.max(p.radius || 0, BIG.test(p.kind) ? 2 : WIDE.test(p.kind) ? 0.9 : 0.3), name });
    }
    for (const s of data.transit?.stops ?? []) if (isPt(s?.at) && holds(box, s.at[0], s.at[1])) this.posts.push({ x: s.at[0], z: s.at[1], r: 2, name: 'a transit stop' });
    const dense = (data.props?.length ?? 0) > 5000;
    for (const t of S.trees) {
      const [x, z] = G.moved.get(t.id) ?? t.at;
      if (!holds(box, x, z) || G.felled.has(t.id)) continue;
      if (dense && !G.moved.has(t.id) && t.height && !(t.name || t.tags?.species || t.tags?.genus || t.tags?.leaf_type || t.tags?.taxon)) continue;
      this.posts.push({ x, z, r: 0.35, name: `tree ${t.id}` });
    }
    this.areas = M.plots.filter((o) => meet(box, o.b) && !(G.edits.has(o.a.id) && !G.edits.get(o.a.id)!.to));
  }

  wall(x: number, z: number) { let d = Infinity; for (const p of this.own) d = Math.min(d, gapTo(p, x, z)); return d; }

  get openings() { return this.doors; }
  shut(x: number, z: number) {
    for (const o of this.others) if (holds(o.q, x, z) && inPolygon(o.p, x, z)) return `is inside ${o.b.name || o.b.id}`;
    const { G } = this.S;
    if (G.homeAt(x, z)) return 'is on home grounds';
    const r = G.roadAt(x, z);
    return r ? `is on ${r.name}` : '';
  }

  why(x: number, z: number, r: number, keep: number): string {
    const { G, b } = this.S;
    if (this.wall(x, z) < keep * 0.85) return `is inside or against ${b.name || b.id}`;
    for (const o of this.others) if (holds(o.q, x, z, 2) && gapTo(o.p, x, z) < Math.max(0.5, r)) return `is inside or against ${o.b.name || o.b.id}`;
    if (this.homes && (G.homeAt(x, z) || AROUND.some(([u, v]) => G.homeAt(x + u * r, z + v * r)))) return 'is on or against home grounds';
    if (G.mouths.length && G.onApron(x, z)) return 'is on an apron or ramp';
    if (G.terraces.length) { const t = offTerrace(G, x, z, keep); if (t) return t; }
    for (const w of this.ways) if (segDist(x, z, w.a, w.b) < w.half + (w.drive ? Math.max(0.5, r) + 0.3 : keep)) return `is on ${w.name}`;
    if (G.access.length) { const w = onAccess(G, x, z, r * 0.6); if (w) return w; }
    const thing = G.objects.length ? objectAt(G, x, z, keep * 0.8) : undefined;
    if (thing) return `is against the ${thing.kind} of ${thing.entry}`;
    for (const d of this.doors) if (crowdsDoor(d, x, z, r)) return `blocks the door at ${fmt(d.at[0], d.at[1])}`;
    const c = G.coverAt(x, z);
    if (this.hard) {
      if (c && !SOFT_COVER.has(c.surface)) return `is on ${c.surface || 'bare'} cover`;
      for (const [u, v] of AROUND) {
        const o = G.coverAt(x + u * keep * 0.7, z + v * keep * 0.7);
        if (o && !SOFT_COVER.has(o.surface)) return `is against ${o.surface || 'bare'} cover`;
      }
    }
    let top: Plot | undefined;
    for (const a of this.areas) if (holds(a.b, x, z) && (!top || a.fixed || (!top.fixed && a.size < top.size)) && inPolygon(a.a.polygon, x, z)) top = a;
    if (top?.shut && (top.fixed || !c)) return `is on ${top.a.name || `${top.a.kind} ${top.a.id}`}`;
    for (const l of this.lines) if (segDist(x, z, l.a, l.b) < l.half + keep * 0.8) return `is against ${l.name}`;
    for (const p of this.posts) if (Math.hypot(p.x - x, p.z - z) < p.r + keep * 0.8) return `is against ${p.name}`;
    return '';
  }
}

function paint(model: string, tone: string | undefined): Pick<LaidPlant, 'color' | 'dye'> {
  const base = model.replace('drift_', '');
  if (MODELS[model][2] === 'bloom') return { color: (base === 'hydrangea' ? HEAD : BLOOM)[tone ?? OWN_BLOOM[base]] };
  return tone && LEAF[tone] ? { color: LEAF[tone][0], dye: LEAF[tone][1] } : {};
}
const sized = (model: string, w: number) => (w > 1.05 && MODELS[`drift_${model}`] ? `drift_${model}` : model);

function modelFor(kind: string, w: number | undefined, h: number | undefined, tone: string | undefined) {
  const k = PLANT_KINDS[kind];
  if (kind === 'grass') return (w && h ? h / w > 1.2 : (h ?? 0) > 1.15) ? 'reed' : 'fountain';
  if (kind === 'flowers') return h !== undefined ? (h < 0.55 ? 'annual' : 'cone') : tone ? BLOOMER[tone] : 'cone';
  return k.models[0];
}

type Stock = [model: string, tone?: string];
interface Mix { back: Stock[]; mid: Stock[]; edge: Stock[];   every: number }
const MIXES: Record<string, Mix> = {
  mixed: { back: [['viburnum'], ['hydrangea', 'white'], ['boxwood']], mid: [['cone', 'pink'], ['fountain'], ['cone', 'white']], edge: [['hosta_pale'], ['annual', 'white']], every: 2.4 },
  shrubs: { back: [['viburnum'], ['yew']], mid: [['boxwood'], ['yew']], edge: [['hosta_pale']], every: 2.2 },
  flowers: { back: [['hydrangea', 'white']], mid: [['cone', 'pink'], ['cone', 'white'], ['cone', 'purple']], edge: [['annual', 'white'], ['annual', 'purple']], every: 4 },
  grasses: { back: [['reed']], mid: [['fountain'], ['reed'], ['fountain']], edge: [['hosta_pale']], every: 0 },
  prairie: { back: [['reed']], mid: [['cone', 'yellow'], ['fountain'], ['cone', 'pink']], edge: [['fountain'], ['cone', 'purple']], every: 0 },
  shade: { back: [['yew'], ['hydrangea', 'white']], mid: [['fern'], ['hosta_pale'], ['annual', 'white']], edge: [['hosta_pale'], ['annual', 'white']], every: 3.4 },
};
export const BED_MIXES = Object.keys(MIXES);
MIXES.woodland = { back: [['fern']], mid: [['fern'], ['hosta'], ['fern', 'dark'], ['hosta_pale']], edge: [['hosta_pale'], ['fern'], ['hosta']], every: 0 };

function toned(name: string, tone: string | undefined): Mix {
  const m = MIXES[name];
  if (!tone) return m;
  if (CARPETED.includes(name)) { const t = (l: Stock[]) => l.map(([k]): Stock => [k, tone]); return { ...m, back: t(m.back), mid: t(m.mid), edge: t(m.edge) }; }
  if (name === 'shrubs') return { ...m, back: [['viburnum', tone], m.back[1]] };
  const main = 'cone', low: Stock = ['annual', tone], other: Stock = ['cone', tone === 'white' ? 'purple' : 'white'];
  return { ...m, back: m.back.map(([k, t]): Stock => (k === 'hydrangea' ? [k, tone] : [k, t])), mid: [[main, tone], m.mid.find(([k]) => MODELS[k][2] !== 'bloom') ?? other, [main, tone]], edge: [low, ['hosta_pale']] };
}

interface Cand { x: number; z: number;   deep: number; open: number; r: number; drift: number }
interface Plotting { cands: Cand[]; deepest: number; area: number }

function plotBed(g: Ground, ring: XZ[], q: Bounds, seed: number): Plotting {
  const R = rng(seed ^ 0x51ed), area = Math.abs(ringArea(ring));
  const rim: XZ[] = [];
  ring.forEach((a, i) => {
    const c = ring[(i + 1) % ring.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.ceil(len / 0.6));
    for (let k = 0; k < n; k++) {
      const x = a[0] + ((c[0] - a[0]) * (k + 0.5)) / n, z = a[1] + ((c[1] - a[1]) * (k + 0.5)) / n;
      if (g.wall(x, z) > 0.9) rim.push([x, z]);
    }
  });
  const step = Math.max(0.35, Math.sqrt(area / 400)), cands: Cand[] = [];
  let deepest = 0.5;
  for (let x = q.minX + step / 2; x < q.maxX; x += step) for (let z = q.minZ + step / 2; z < q.maxZ; z += step) {
    const u = x + (R() - 0.5) * step * 0.9, v = z + (R() - 0.5) * step * 0.9, r = R();
    if (!inPolygon([ring], u, v) || g.why(u, v, 0.3, 0.2)) continue;
    let o2 = 64;
    for (const p of rim) { const d = (p[0] - u) ** 2 + (p[1] - v) ** 2; if (d < o2) o2 = d; }
    const open = Math.sqrt(o2);
    if (open < 0.2) continue;
    deepest = Math.max(deepest, open);
    cands.push({ x: u, z: v, deep: 0, open, r, drift: 0 });
  }

  const cells: { x: number; z: number; i: number }[] = [], nCells = Math.max(3, Math.round(area / 4));
  for (let i = 0; i < nCells && cands.length; i++) { const c = cands[Math.floor(R() * cands.length)]; cells.push({ x: c.x, z: c.z, i: i + (seed % 7) }); }
  for (const c of cands) {
    c.deep = clamp(c.open / Math.min(deepest, 2.5), 0, 1);
    let best = Infinity;
    for (const k of cells) { const d = (k.x - c.x) ** 2 + (k.z - c.z) ** 2; if (d < best) { best = d; c.drift = k.i; } }
  }
  return { cands, deepest, area };
}

function fillBed(g: Ground, ring: XZ[], q: Bounds, { cands, deepest, area }: Plotting, mix: Mix, top: number, density: number, seed: number, taken: LaidPlant[], most: number, shrubs: number, leafy: number) {
  const R = rng(seed);

  const out: { model: string; tone?: string; x: number; z: number; w: number; h: number }[] = [];
  const near = taken.filter((p) => !p.level && p.model !== 'bed' && meet(q, { minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z }, 3)).map((p) => (isTree(p.model) || trunkFor(p.model) ? { ...p, width: 0.8 } : p));
  let woody = 0, leaves = 0;
  const spare = [...mix.edge, ...mix.mid].find(([m]) => MODELS[`drift_${m}`]);
  const apart = (x: number, z: number, p: { x: number; z: number }, d: number) => (p.x - x) ** 2 + (p.z - z) ** 2 >= d * d;
  const free = (x: number, z: number, w: number, k: number) => out.every((p) => apart(x, z, p, ((p.w + w) / 2) * k)) && near.every((p) => apart(x, z, p, ((p.width + w) / 2) * k * (p.model === 'stemmed' ? 0.75 : 1)));
  const put = (c: Cand, [m, tone]: Stock, want: number, k: number) => {
    if (out.length >= most || (isShrub(m) && woody >= shrubs)) return false;
    if (isLeafy(m) && leaves >= leafy) { if (!spare) return false; [m, tone] = spare; }
    const model = MODELS[`drift_${m}`] ? `drift_${m}` : m;
    const [W, H] = MODELS[model], f = clamp((want / H) * (0.88 + R() * 0.24), isShrub(m) ? 0.6 : 0.72, isShrub(m) ? 1.6 : 1.3);
    const h = H * f, w = W * f * (0.94 + R() * 0.14);
    if (c.open < Math.min(w * 0.33, deepest * 0.75) || !free(c.x, c.z, w, k) || g.why(c.x, c.z, w / 2, room(model, w))) return false;
    out.push({ model, tone, x: c.x, z: c.z, w, h });
    if (isShrub(model)) woody++; else if (isLeafy(model)) leaves++;
    return true;
  };
  const gap = 0.82 / Math.sqrt(density);

  if (mix.every && top >= 0.85) {
    const held = near.filter((p) => isShrub(p.model) && inPolygon([ring], p.x, p.z)).length;
    const anchors: Cand[] = [], order = cands.filter((c) => c.deep > 0.5).sort((a, b) => b.deep + b.r * 0.8 - (a.deep + a.r * 0.8));
    const want = Math.max(1, Math.round(area / (mix.every * 2))) - held;
    for (const c of order) {
      if (anchors.length >= want) break;
      if (anchors.some((a) => Math.hypot(a.x - c.x, a.z - c.z) < mix.every * (0.8 + c.r * 0.6))) continue;
      if (put(c, mix.back[anchors.length % mix.back.length], top * (anchors.length ? 0.85 : 1), gap)) anchors.push(c);
    }
  }
  const order = [...cands].sort((a, b) => b.deep + b.r * 0.5 - (a.deep + a.r * 0.5)), front = deepest < 1.2 ? 0.3 : 0.38;
  let n = 0;
  for (const c of order) {
    if (out.length >= most) break;
    const d = c.deep + (c.r - 0.5) * 0.3;
    if (d < front) continue;
    const list = !mix.every && d > 0.75 && c.r > 0.4 ? mix.back : mix.mid;
    let s = list[(isShrub(list[0][0]) ? n : c.drift) % list.length];
    if (isShrub(s[0]) && woody >= shrubs) s = mix.edge[0];
    const [m] = s, h = isShrub(m) ? top * 0.65 : Math.min(Math.max(top, 0.45), MODELS[m][1] * (0.9 + 0.3 * c.deep));
    if (put(c, s, h, gap)) n++;
  }
  for (const c of order) {
    if (out.length >= most) break;
    const s = mix.edge[(c.drift + 1) % mix.edge.length];
    put(c, s, MODELS[s[0]][1] * 0.85, gap);
  }
  return out;
}

export function layPlants(list: unknown, S: PlantSite) {
  const { G, key, b, attempt, no } = S;
  if (!Array.isArray(list)) return no('"plants" must be a list');
  if (list.length > MAX_ENTRIES) no(`"plants" has more than ${MAX_ENTRIES} entries`);
  if (list.filter((v) => isObj(v) && v.ring !== undefined && !isRaised(v)).length > MAX_BEDS) no(`"plants" has more than ${MAX_BEDS} beds`);
  const pts = list.flatMap((v) => (!isObj(v) ? [] : isPt(v.at) ? [v.at] : Array.isArray(v.ring) ? v.ring.filter(isPt) : Array.isArray(v.path) ? v.path.filter(isPt) : []));
  const reach = grow(boundsOf(b.polygon[0]), 30), all = pts.length ? boundsOf(pts) : boundsOf(b.polygon[0]);
  const g = new Ground(S, { minX: Math.max(all.minX, reach.minX), minZ: Math.max(all.minZ, reach.minZ), maxX: Math.min(all.maxX, reach.maxX), maxZ: Math.min(all.maxZ, reach.maxZ) });
  const mine: LaidPlant[] = [];
  const only = (o: Record<string, unknown>, keys: string[]) => { for (const k of Object.keys(o)) if (!keys.includes(k)) no(`unknown field "${k}"`); };
  const num = (v: unknown, name: string, [lo, hi]: [number, number]) => (v === undefined ? undefined : typeof v === 'number' && v >= lo && v <= hi ? v : no(`"${name}" is ${lo} to ${hi}`));
  const tone = (v: unknown, ok: string[]) => (v === undefined ? undefined : typeof v === 'string' && ok.includes(v) ? v : no(`"tone" here is one of ${ok.join(', ')}`));
  const woody = () => mine.filter((p) => isShrub(p.model)).length;
  const add = (p: Omit<LaidPlant, 'of'>) => {
    const l: LaidPlant = { ...p, x: r2(p.x), z: r2(p.z), width: r2(p.width), height: r2(p.height), of: b.id };
    mine.push(l); G.plants.push(l);
    return l;
  };
  const clear = (ring: XZ[]) => G.addClearing({ ring, b: boundsOf(ring) });

  const kit: BedKit | undefined = list.some((v) => isBedEntry(v) || (isObj(v) && v.ring !== undefined && (v.mulch !== undefined || v.edge !== undefined || v.carpet !== undefined || v.border !== undefined || CARPETED.includes(v.mix as string)))) ? { S, mine, add, max: MAX_PLANTS, maxShrubs: MAX_SHRUBS, models: MODELS, kinds: PLANT_KINDS, leaf: LEAF, bloom: BLOOM, isShrub, tonesOf, modelFor, sized, paint, wall: (x, z) => g.wall(x, z), shut: (x, z) => g.shut(x, z), ground: (x, z, r, keep) => g.why(x, z, r, keep), doors: g.openings, doorways: G.access.length ? [...g.openings, ...(b.entrances ?? []).filter((e) => isPt(e?.at) && waived(G, b.id, e.at)).map(doorOf)] : undefined, hash: hashStr, rng } : undefined;

  list.forEach((v, i) => {
    if ((isObj(v) && v.ring !== undefined) || isBedEntry(v)) return;
    attempt(`plants[${i}]`, () => {
      if (!isObj(v) || !isPt(v.at)) return no('expected {"kind": ..., "at": [x, z]} or {"ring": [[x, z], ...]}');
      only(v, ['kind', 'at', 'width', 'height', 'tone']);
      const kind = v.kind;
      if (typeof kind !== 'string' || !Object.hasOwn(PLANT_KINDS, kind)) return no(`"kind" is one of ${Object.keys(PLANT_KINDS).join(', ')}`);
      const k = PLANT_KINDS[kind], [x, z] = v.at, R = rng(hashStr(`${key}:${x}:${z}`)), seed = R();
      const t = tone(v.tone, tonesOf(kind));
      let w = num(v.width, 'width', k.width), h = num(v.height, 'height', k.height);
      const base = modelFor(kind, w, h, t), [W, H] = MODELS[base];
      if (w === undefined && h === undefined) [w, h] = base === k.models[0] ? k.size : [W, H];
      else if (w === undefined) w = clamp((h! / H) * W, ...k.width);
      else if (h === undefined) h = clamp((w / W) * H, ...k.height);
      const model = sized(base, w), [MW, MH] = MODELS[model], stretch = (h! / MH) / (w / MW);
      if (stretch < 0.62 || stretch > 1.6) no(`${w} m wide and ${h} m tall stretches ${kind} too far; near ${w} m wide it stands ${r2((w / MW) * MH)}} m tall`);
      if (mine.length >= MAX_PLANTS) no(`plants around one building are limited to ${MAX_PLANTS}`);
      if (isShrub(model) && woody() >= MAX_SHRUBS) no(`shrubs around one building are limited to ${MAX_SHRUBS}`);
      S.spot(x, z);
      const why = g.why(x, z, w / 2, room(model, w));
      if (why) no(`${fmt(x, z)} ${why}`);
      const twin = G.plants.find((p) => !p.level && p.model !== 'bed' && Math.hypot(p.x - x, p.z - z) < (p.width + w!) * 0.2);
      if (twin) no(`${fmt(x, z)} stands inside the ${twin.kind} at ${fmt(twin.x, twin.z)}`);
      add({ entry: `plants[${i}]`, kind, model, x, z, width: w, height: h!, yaw: R() * 6.28, seed, ...paint(model, t) });
      const e = w / 2 + 0.6;
      clear(Array.from({ length: 8 }, (_, j): XZ => [x + Math.cos(j * 0.785) * e, z + Math.sin(j * 0.785) * e]));
      return `plants ${t ? `${t} ` : ''}${kind} ${r2(w)} x ${r2(h!)} m at ${fmt(x, z)}`;
    });
  });

  const dress = kit && layBeds(list, kit, false);

  list.forEach((v, i) => {
    if (!isObj(v) || v.ring === undefined || isBedEntry(v)) return;
    attempt(`plants[${i}]`, () => {
      only(v, ['ring', 'mix', 'tone', 'height', 'density', 'mulch', 'edge', 'carpet', 'border']);
      const name = v.mix ?? 'mixed';
      if (typeof name !== 'string' || !Object.hasOwn(MIXES, name)) return no(`"mix" is one of ${[...BED_MIXES, ...CARPETED].join(', ')}`);
      const green = CARPETED.includes(name), t = tone(v.tone, name === 'shrubs' || green ? ['green', ...Object.keys(LEAF)] : Object.keys(BLOOM));
      const top = num(v.height, 'height', [0.5, 2.5]) ?? (name === 'shrubs' ? 1.3 : 1.2), density = num(v.density, 'density', [0.5, 1.5]) ?? 1;
      const q = S.outline(v.ring), area = Math.abs(ringArea(q.ring));
      if (area > MAX_BED) no(`a bed covers at most ${MAX_BED} m²`);
      const left = MAX_PLANTS - mine.length;
      if (left <= 0) no(`plants around one building are limited to ${MAX_PLANTS}`);
      const seed = hashStr(`${key}/${i}`), mix = toned(name, t), room4 = MAX_SHRUBS - woody(), room5 = Math.max(0, MAX_LEAFY - mine.filter((p) => isLeafy(p.model)).length);
      const plot = plotBed(g, q.ring, q.b, seed);
      let grown = fillBed(g, q.ring, q.b, plot, mix, top, density, seed, G.plants, 400, 400, MAX_LEAFY);
      if (!grown.length) no('no open ground for plants in the ring');
      const natural = grown.length;
      if (natural > left * 2.5) no(`the bed needs about ${natural} plants and ${left} of ${MAX_PLANTS} are left; make it smaller or sparser`);
      if (natural > left || grown.filter((p) => isShrub(p.model)).length > room4 || grown.filter((p) => isLeafy(p.model)).length > room5) grown = fillBed(g, q.ring, q.b, plot, mix, top, density * Math.min(1, (left / natural) * 1.15), seed, G.plants, left, room4, green ? Math.max(room5, 6) : room5);
      if (!grown.length) no(`no room left under the limit of ${MAX_PLANTS} plants`);
      const R = rng(seed ^ 0x9e37), dressed = dress ? dress(v, q.ring, `plants[${i}]`) : '';
      for (const p of grown) add({ entry: `plants[${i}]`, kind: p.model.replace('drift_', ''), model: p.model, x: p.x, z: p.z, width: p.w, height: p.h, yaw: R() * 6.28, seed: R(), fill: true, ...paint(p.model, p.tone) });
      clear(q.ring);
      return `fills a ${Math.round(area)} m² ${name} bed with ${grown.length} plants${natural > left ? ` (thinned from ${natural} to stay within ${MAX_PLANTS})` : ''}${dressed}`;
    });
  });
  if (kit) layBeds(list, kit, true);
}
