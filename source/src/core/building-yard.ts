
import type { ResolvedGrounds } from './building-grounds.ts';
import { doorOf, type Door, type PlantSite } from './building-plants.ts';
import { offTerrace } from './building-terraces.ts';
import type { Area, Bounds, Building, Entrance, Polygon, Prop, WorldData, XZ } from './data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, yawForward, yawFromDir } from './geo.ts';

export interface YardEntry {
  kind: string;
  at?: XZ; from?: XZ; to?: XZ;
  count?: number; spacing?: number;
  face?: string | number | XZ;
  style?: string; color?: string;
  hoops?: number;
  stops?: boolean;
  covered?: boolean;
  lift?: number;
}

export interface LaidObject {
  id: string; of: string; entry: string;
  kind: string;
  x: number; z: number; yaw: number;
  w: number; d: number;
  style?: string; color?: number;
  hoops?: number;
  lift: number; covered: boolean;
  last?: boolean;
}

export const MAX_OBJECTS = 60, MAX_STALLS = 24, MAX_TRIANGLES = 15000;
const MAX_ENTRIES = 40, MAX_ROW = 24;
const HEADROOM = 2.1;
const STALL_W = 2.7, STALL_D = 5.2;

interface KindSpec {
    size: [number, number, number];
    every: number;
  styles?: string[]; colors?: string[]; color?: string;
    open?: boolean;
    drive?: boolean;
    inward?: boolean;
    cost?: number[];
}
const PAINT = ['black', 'grey', 'silver', 'white', 'green', 'blue', 'red', 'yellow', 'orange', 'brown'];
export const COLORS: Record<string, number> = { black: 0x28292b, grey: 0x6c7074, silver: 0xa9adb0, white: 0xd4d4cc, green: 0x31553c, blue: 0x2a5596, red: 0x9a2a22, yellow: 0xd9a91c, orange: 0xc8601e, brown: 0x5e4432 };
export const YARD_KINDS: Record<string, KindSpec> = {
  parking: { size: [STALL_W, STALL_D, 0], every: STALL_W, colors: ['white', 'yellow', 'blue'], drive: true, inward: true },
  wheel_stop: { size: [1.8, 0.24, 0.14], every: STALL_W, colors: ['grey', 'yellow', 'white', 'blue'], color: 'grey', drive: true, cost: [110] },
  bollard: { size: [0.24, 0.24, 1], every: 1.5, colors: PAINT, color: 'black', open: true, drive: true, cost: [310] },
  bin: { size: [0.66, 0.66, 1], every: 0.8, styles: ['metal', 'concrete', 'pair'], colors: PAINT, color: 'black', cost: [1940, 760, 3920] },
  recycling: { size: [0.66, 0.66, 1], every: 0.8, colors: PAINT, color: 'blue', cost: [1980] },
  cart: { size: [0.7, 0.8, 1.1], every: 0.85, colors: PAINT, color: 'green', drive: true, cost: [650] },
  dumpster: { size: [2.1, 1.35, 1.4], every: 2.6, colors: PAINT, color: 'green', drive: true, cost: [1430] },
  bike_rack: { size: [3.6, 0.7, 0.9], every: 0, styles: ['hoop', 'wave', 'grid', 'post'], colors: PAINT, color: 'black', cost: [60, 210, 420, 0] },
  bench: { size: [1.85, 0.62, 0.9], every: 3, styles: ['metal', 'wood', 'concrete', 'backless'], colors: PAINT, color: 'black', cost: [1700, 2290, 210, 810] },
  picnic: { size: [1.85, 1.6, 0.8], every: 3.5, styles: ['wood', 'metal', 'concrete'], colors: PAINT, cost: [1480, 1030, 400] },
  transformer: { size: [1.5, 0.9, 1.2], every: 2.5, drive: true, cost: [510] },
  charger: { size: [0.7, 1.3, 1.9], every: STALL_W, drive: true, cost: [1330] },
  mailbox: { size: [0.55, 0.55, 1.3], every: 1, cost: [930] },
  meter: { size: [0.24, 0.2, 1.4], every: STALL_W, drive: true, cost: [660] },
  flagpole: { size: [0.4, 0.4, 10], every: 4, cost: [2570] },
};
const PER_HOOP = [515, 280, 160, 460];
const FIELDS: Record<string, string[]> = { bike_rack: ['hoops'], parking: ['stops'] };

export function costOf(o: Pick<LaidObject, 'kind' | 'style' | 'hoops'>) {
  const k = YARD_KINDS[o.kind];
  if (!k?.cost) return 0;
  const i = Math.max(0, k.styles?.indexOf(o.style ?? '') ?? 0);
  return k.cost[i] + (o.kind === 'bike_rack' ? PER_HOOP[i] * (o.hoops ?? 4) : 0);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const meet = (a: Bounds, b: Bounds, m = 0) => a.minX - m <= b.maxX && a.maxX + m >= b.minX && a.minZ - m <= b.maxZ && a.maxZ + m >= b.minZ;
const grow = (b: Bounds, m: number): Bounds => ({ minX: b.minX - m, minZ: b.minZ - m, maxX: b.maxX + m, maxZ: b.maxZ + m });
const holds = (b: Bounds, x: number, z: number, m = 0) => x >= b.minX - m && x <= b.maxX + m && z >= b.minZ - m && z <= b.maxZ + m;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function segDist(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l, 0, 1) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
type Foot = Pick<LaidObject, 'x' | 'z' | 'yaw' | 'w' | 'd'>;
export function onFoot(o: Foot, u: number, v: number): XZ {
  const [fx, fz] = yawForward(o.yaw);
  return [o.x - fz * u + fx * v, o.z + fx * u + fz * v];
}
export const footRing = (o: Foot, pad = 0): XZ[] => { const w = o.w / 2 + pad, d = o.d / 2 + pad; return [onFoot(o, -w, -d), onFoot(o, w, -d), onFoot(o, w, d), onFoot(o, -w, d)]; };
export function footGap(o: Foot, x: number, z: number) {
  const [fx, fz] = yawForward(o.yaw), px = x - o.x, pz = z - o.z;
  return Math.hypot(Math.max(0, Math.abs(pz * fx - px * fz) - o.w / 2), Math.max(0, Math.abs(px * fx + pz * fz) - o.d / 2));
}
export function feetMeet(a: Foot, b: Foot, pad = 0) {
  if (Math.hypot(a.x - b.x, a.z - b.z) > (Math.hypot(a.w, a.d) + Math.hypot(b.w, b.d)) / 2 + pad) return false;
  const reach = (o: Foot, dx: number, dz: number) => { const [fx, fz] = yawForward(o.yaw), c = dx * fx + dz * fz; return (Math.abs(c) * o.d + Math.sqrt(Math.max(0, 1 - c * c)) * o.w) / 2; };
  for (const o of [a, b]) {
    const [fx, fz] = yawForward(o.yaw);
    for (const [dx, dz] of [[fx, fz], [-fz, fx]]) if (Math.abs((b.x - a.x) * dx + (b.z - a.z) * dz) >= reach(a, dx, dz) + reach(b, dx, dz) + pad) return false;
  }
  return true;
}
function lineGap(o: Foot, a: XZ, b: XZ) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!l) return footGap(o, a[0], a[1]);
  const t = clamp(((o.x - a[0]) * (b[0] - a[0]) + (o.z - a[1]) * (b[1] - a[1])) / l, 0, l), e = (o.w + o.d) / 2;
  const t0 = Math.max(0, t - e), t1 = Math.min(l, t + e), n = Math.max(1, Math.ceil((t1 - t0) / 0.25));
  let g = Infinity;
  for (let i = 0; i <= n; i++) { const s = (t0 + ((t1 - t0) * i) / n) / l; g = Math.min(g, footGap(o, a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)); }
  return g;
}
function samples(o: Foot): XZ[] {
  const out: XZ[] = [], nu = Math.max(2, Math.ceil(o.w / 0.8)), nv = Math.max(2, Math.ceil(o.d / 0.8));
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) out.push(onFoot(o, (i / nu - 0.5) * o.w * 0.96, (j / nv - 0.5) * o.d * 0.96));
  return out;
}

const SHUT = new Set(['water', 'pitch', 'track']);
const SOFT = new Set(['grass', 'mulch']);
const FLAT = /^(crossing|crosswalk|manhole|level_crossing|mural|power_line|tree|tree_row|shrub|bush|flowerbed|flower_bed|parking_entrance|stop_sign|signal|traffic_signal)$/;
const BIG = /fountain|statue|shelter|memorial|monument|artwork|tower|pylon|installation/;
const WIDE = /bike_rack|bench|picnic|dumpster|bike_share|planter|billboard/;
const isGarage = (e: Entrance) => e.door === 'overhead' || /garage|loading|vehicle|parking/.test(e.kind ?? '');

interface Mapped { props: { p: Prop; b: Bounds }[]; areas: { a: Area; b: Bounds }[] }
const indexes = new WeakMap<ResolvedGrounds, Mapped>();
function mappedOf(G: ResolvedGrounds, data: WorldData): Mapped {
  let m = indexes.get(G);
  if (m) return m;
  indexes.set(G, (m = { props: [], areas: [] }));
  for (const p of data.props ?? []) {
    if (!p || FLAT.test(p.kind)) continue;
    if ((p.points?.length ?? 0) > 1) m.props.push({ p, b: boundsOf(p.points!) });
    else if (isPt(p.at)) m.props.push({ p, b: { minX: p.at[0], maxX: p.at[0], minZ: p.at[1], maxZ: p.at[1] } });
  }
  for (const a of data.areas ?? []) if (a?.polygon?.[0]?.length >= 3 && (a.landmark || SHUT.has(a.kind) || a.kind === 'parking')) m.areas.push({ a, b: boundsOf(a.polygon[0]) });
  return m;
}

interface Shell { name: string; p: Polygon; q: Bounds; own: boolean;   under: number }
function shellsOf(b: Building, own: boolean): Shell[] {
  const name = b.name || b.id, parts = (b.parts ?? []).filter((p) => p?.polygon?.[0]?.length >= 3);
  const make = (p: Polygon, under = 0): Shell => ({ name, p, q: boundsOf(p[0]), own, under });
  const area = (p: Polygon) => Math.abs(ringArea(p[0]));
  const list = parts.map((p) => make(p.polygon, p.minHeight ?? 0));
  return parts.reduce((s, p) => s + area(p.polygon), 0) > area(b.polygon) * 0.5 ? list : [make(b.polygon), ...list];
}

interface Line { a: XZ; b: XZ; half: number; name: string; kind: 'drive' | 'walk' | 'hard' | 'fence' }

class Yard {
  private S: PlantSite;
  private shells: Shell[] = [];
  private doors: Door[] = [];
  private lines: Line[] = [];
  private posts: { x: number; z: number; r: number; name: string }[] = [];
  private areas: Area[];

  constructor(S: PlantSite, q: Bounds) {
    this.S = S;
    const { G, b, data } = S, box = grow(q, 8), M = mappedOf(G, data);
    this.shells.push(...shellsOf(b, true));
    for (const { b: o } of S.shells(box)) {
      if (o.id !== b.id) this.shells.push(...shellsOf(o, false).filter((s) => meet(box, s.q)));
      for (const e of o.entrances ?? []) if (isPt(e?.at) && holds(box, e.at[0], e.at[1], 8) && !isGarage(e)) this.doors.push(doorOf(e));
    }
    const line = (pts: XZ[], half: number, name: string, kind: Line['kind']) => { for (let i = 1; i < pts.length; i++) if (meet(box, boundsOf([pts[i - 1], pts[i]]), half)) this.lines.push({ a: pts[i - 1], b: pts[i], half, name, kind }); };
    for (const { r } of S.ways(box)) {
      const drive = isDrivable(r), half = Math.max(drive ? 1.25 : 0.4, (r.width || (drive ? 7 : 2)) / 2);
      const kind = r.kind === 'service' ? 'drive' : drive || r.kind === 'rail' || r.kind === 'steps' ? 'hard' : 'walk';
      line(r.points, r.kind === 'rail' ? half + 1.5 : half, r.name || `${r.kind} ${r.id}`, kind);
    }
    for (const h of G.hedges) if (meet(box, h.b)) line(h.path, h.width / 2, 'a hedge', 'fence');
    for (const o of M.props) {
      if (!meet(box, o.b)) continue;
      const e = G.edits.get(o.p.id);
      if (e?.layer === 'props' && !e.to) continue;
      const p = o.p, name = `${p.kind} ${p.id}`;
      if ((p.points?.length ?? 0) > 1) line(p.points!, p.kind === 'hedge' ? 0.4 : 0.1, name, 'fence');
      else this.posts.push({ x: p.at[0], z: p.at[1], r: Math.max(p.radius || 0, BIG.test(p.kind) ? 2 : WIDE.test(p.kind) ? 0.8 : 0.25), name });
    }
    for (const s of data.transit?.stops ?? []) if (isPt(s?.at) && holds(box, s.at[0], s.at[1])) this.posts.push({ x: s.at[0], z: s.at[1], r: 1.5, name: 'a transit stop' });
    const dense = (data.props?.length ?? 0) > 5000;
    for (const t of S.trees) {
      const [x, z] = G.moved.get(t.id) ?? t.at;
      if (!holds(box, x, z) || G.felled.has(t.id)) continue;
      if (dense && !G.moved.has(t.id) && t.height && !(t.name || t.tags?.species || t.tags?.genus || t.tags?.leaf_type || t.tags?.taxon)) continue;
      this.posts.push({ x, z, r: 0.35, name: `tree ${t.id}` });
    }
    this.areas = M.areas.filter((o) => meet(box, o.b) && !(G.edits.has(o.a.id) && !G.edits.get(o.a.id)!.to)).map((o) => o.a);
  }

  outward(x: number, z: number): XZ {
    let best = Infinity, n: XZ = [0, 1];
    const low = this.shells.filter((s) => s.own && s.under < HEADROOM);
    for (const s of low.length ? low : this.shells.filter((s) => s.own)) {
      const r = s.p[0], g = ringArea(r) > 0 ? 1 : -1;
      r.forEach((a, i) => {
        const c = r[(i + 1) % r.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (l < 1) return;
        const d = segDist(x, z, a, c);
        if (d < best) { best = d; n = [((c[1] - a[1]) / l) * g, (-(c[0] - a[0]) / l) * g]; }
      });
    }
    return n;
  }

  why(o: Foot, k: KindSpec, h: number, covered: boolean, lift: number, paved: boolean): string {
    const { G } = this.S, pts = samples(o), q = boundsOf(pts);
    for (const [x, z] of pts) if (!G.open(x, z)) return 'reaches onto a public road or home grounds';
    for (const s of this.shells) {
      if (!meet(q, s.q) || !pts.some(([x, z]) => inPolygon(s.p, x, z))) continue;
      if (s.own && covered) continue;
      if (s.under >= HEADROOM) { if (s.under < lift + h + 0.2) return `is too tall for the ${s.under} m under ${s.name}`; continue; }
      return s.own ? `is inside ${s.name}; add "covered": true if its model leaves an opening there` : `is inside ${s.name}`;
    }
    if (!covered) {
      for (const a of this.areas) if ((a.landmark || SHUT.has(a.kind)) && pts.some(([x, z]) => inPolygon(a.polygon, x, z))) return `is on ${a.name || `${a.kind} ${a.id}`}`;
      if (G.terraces.length) for (const [x, z] of pts) {
        const t = offTerrace(G, x, z, 0.2) || (paved && G.terraces.some((q) => holds(q.b, x, z) && inPolygon([q.ring], x, z)) ? 'is on a terrace' : '');
        if (t) return t;
      }
      if (G.mouths.length && !k.drive && pts.some(([x, z]) => G.onApron(x, z))) return 'is on an apron or ramp';
      for (const l of this.lines) {
        if ((l.kind === 'drive' && k.drive) || (l.kind === 'walk' && k.open)) continue;
        const keep = l.kind === 'walk' ? Math.max(0.3, l.half - 0.4) : l.kind === 'drive' ? l.half - 0.3 : l.half;
        if (lineGap(o, l.a, l.b) < keep) return `is on ${l.name}`;
      }
      for (const p of this.posts) if (footGap(o, p.x, p.z) < p.r) return `is against ${p.name}`;
      if (paved) {
        const c = G.coverAt(o.x, o.z);
        if (c && SOFT.has(c.surface)) return `is on ${c.surface === 'grass' ? 'lawn' : c.surface} cover`;
      }
    }
    for (const d of this.doors) {
      const r = k.open ? 2 : d.reach, end: XZ = [d.at[0] + d.f[0] * r, d.at[1] + d.f[1] * r];
      if (lineGap(o, d.at, end) < d.half - (k.open ? 0.4 : 0.2)) return `blocks the door at ${fmt(d.at[0], d.at[1])}`;
    }
    return '';
  }
}

export function layObjects(list: unknown, S: PlantSite) {
  const { G, key, b, attempt, no } = S;
  if (!Array.isArray(list)) return no('"objects" must be a list');
  if (list.length > MAX_ENTRIES) no(`"objects" has more than ${MAX_ENTRIES} entries`);
  const pts = list.flatMap((v) => (isObj(v) ? [v.at, v.from, v.to].filter(isPt) : []));
  if (!list.length) return;
  const reach = grow(boundsOf(b.polygon[0]), 30), all = pts.length ? boundsOf(pts) : boundsOf(b.polygon[0]);
  const yard = new Yard(S, { minX: Math.max(all.minX, reach.minX), minZ: Math.max(all.minZ, reach.minZ), maxX: Math.min(all.maxX, reach.maxX), maxZ: Math.min(all.maxZ, reach.maxZ) });
  const used = { objects: 0, stalls: 0, cost: 0 };
  const num = (v: unknown, name: string, lo: number, hi: number, whole = false) => (v === undefined ? undefined : typeof v === 'number' && v >= lo && v <= hi && (!whole || Number.isInteger(v)) ? v : no(`"${name}" is ${whole ? 'a whole number from ' : ''}${lo} to ${hi}`));
  const pick = (v: unknown, name: string, ok: string[] | undefined) => (v === undefined ? undefined : !ok ? no(`this kind takes no "${name}"`) : typeof v === 'string' && ok.includes(v) ? v : no(`"${name}" here is one of ${ok.join(', ')}`));
  const flag = (v: unknown, name: string, def: boolean) => (v === undefined ? def : typeof v === 'boolean' ? v : no(`"${name}" is true or false`));

  list.forEach((v, i) => attempt(`objects[${i}]`, () => {
    if (!isObj(v)) return no('expected {"kind": ..., "at": [x, z]} or {"kind": ..., "from": [x, z], "to": [x, z]}');
    const kind = v.kind;
    if (kind === 'car') return no('cars cannot be placed; "parking" lays marked stalls');
    if (typeof kind !== 'string' || !Object.hasOwn(YARD_KINDS, kind)) return no(`"kind" is one of ${Object.keys(YARD_KINDS).join(', ')}`);
    const k = YARD_KINDS[kind], lot = kind === 'parking', row = v.from !== undefined || v.to !== undefined;
    const fields = ['kind', 'at', 'from', 'to', 'count', 'spacing', 'face', 'style', 'color', 'covered', 'lift', ...(FIELDS[kind] ?? [])];
    for (const f of Object.keys(v)) if (!fields.includes(f)) no(`unknown field "${f}"`);
    if (row ? v.at !== undefined || !isPt(v.from) || !isPt(v.to) : !isPt(v.at)) no('give either "at": [x, z] or both "from" and "to"');
    if (lot && !row) no('a parking row runs "from" the middle of its first stall "to" the middle of its last');
    if (!row && (v.count !== undefined || v.spacing !== undefined)) no('"count" and "spacing" belong to a row with "from" and "to"');
    const style = pick(v.style, 'style', k.styles), color = pick(v.color, 'color', k.colors);
    if (color && style === 'concrete') no('concrete takes no "color"');
    const covered = flag(v.covered, 'covered', false), lift = num(v.lift, 'lift', 0, 3) ?? 0;
    const A = (row ? v.from : v.at) as XZ, B = (row ? v.to : v.at) as XZ;
    S.spot(A[0], A[1]); S.spot(B[0], B[1]);

    let [w, d, h] = k.size, hoops: number | undefined;
    if (kind === 'bike_rack') { hoops = num(v.hoops, 'hoops', 1, 10, true) ?? 4; w = hoops * 0.9; }
    if (kind === 'bin' && style === 'pair') w = 1.4;
    const every = k.every || w + 1;
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let n = 1;
    if (row) {
      if (len < 0.3) no('"from" and "to" are the same spot');
      const gap = num(v.spacing, 'spacing', lot ? 2.6 : 0.5, lot ? 4 : 20) ?? every;
      n = num(v.count, 'count', 2, MAX_ROW, true) ?? Math.round(len / gap) + 1;
      if (n > MAX_ROW) no(`a row holds at most ${MAX_ROW}`);
      if (lot) { w = len / (n - 1); if (w < 2.6 || w > 4.5) no(`stalls ${w.toFixed(2)} m apart; keep them 2.6 to 4.5 m apart`); }
    }

    const mid: XZ = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], out = yard.outward(mid[0], mid[1]), s = k.inward ? -1 : 1;
    let dir: XZ = [out[0] * s, out[1] * s];
    const f = v.face;
    if (f === undefined) {
      if (row) {
        const nx = -(B[1] - A[1]) / len, nz = (B[0] - A[0]) / len, t = nx * dir[0] + nz * dir[1] < 0 ? -1 : 1;
        dir = [nx * t, nz * t];
      }
    } else if (typeof f === 'number' && Number.isFinite(f)) dir = [Math.sin((f * Math.PI) / 180), -Math.cos((f * Math.PI) / 180)];
    else if (typeof f === 'string' && COMPASS.includes(f.toUpperCase())) { const t = (COMPASS.indexOf(f.toUpperCase()) * Math.PI) / 4; dir = [Math.sin(t), -Math.cos(t)]; }
    else if (isPt(f) && Math.hypot(f[0] - mid[0], f[1] - mid[1]) > 0.1) dir = [f[0] - mid[0], f[1] - mid[1]];
    else no('"face" is a compass side, degrees clockwise from north, or an [x, z] point');
    const yaw = yawFromDir(dir[0], dir[1]);

    const made: LaidObject[] = [];
    const put = (what: string, o: Foot, more: Partial<LaidObject> = {}) => {
      const l: LaidObject = { id: `yard:${key}:${i}:${made.length}`, of: b.id, entry: `objects[${i}]`, kind: what, x: r2(o.x), z: r2(o.z), yaw: r3(o.yaw), w: r2(o.w), d: r2(o.d), lift, covered, ...more };
      made.push(l);
      return l;
    };
    const stand = (o: Foot, spec: KindSpec, tall: number, paved = false) => {
      const why = yard.why(o, spec, tall, covered, lift, paved);
      if (why) no(`${fmt(o.x, o.z)} ${why}`);
      const hit = [...G.objects, ...made].find((q) => q.kind !== 'stall' && !(lot && q.entry === `objects[${i}]` && q.of === b.id) && Math.abs(q.lift - lift) < 2 && feetMeet(o, q));
      if (hit) no(`${fmt(o.x, o.z)} overlaps the ${hit.kind} of ${hit.entry}`);
    };
    const stops = flag(v.stops, 'stops', true);
    const rightward = (B[0] - A[0]) * Math.cos(yaw) - (B[1] - A[1]) * Math.sin(yaw) > 0;
    for (let j = 0; j < n; j++) {
      const t = n > 1 ? j / (n - 1) : 0, o: Foot = { x: A[0] + (B[0] - A[0]) * t, z: A[1] + (B[1] - A[1]) * t, yaw, w, d };
      if (lot) {
        stand(o, k, 1.8, true);
        put('stall', o, { color: COLORS[color ?? 'white'], ...(j === (rightward ? n - 1 : 0) ? { last: true } : {}) });
        if (stops) { const [x, z] = onFoot(o, 0, d / 2 - 0.45); put('wheel_stop', { x, z, yaw, w: 1.8, d: 0.24 }, { color: COLORS.grey }); }
        continue;
      }
      stand(o, k, h);
      const tone = color ?? (style === 'wood' || style === 'concrete' ? undefined : k.color);
      put(kind, o, { ...(style ?? k.styles?.[0] ? { style: style ?? k.styles![0] } : {}), ...(tone ? { color: COLORS[tone] } : {}), ...(hoops ? { hoops } : {}) });
    }
    let objects = 0, stalls = 0, cost = 0;
    for (const o of made) { if (o.kind === 'stall') stalls++; else { objects++; cost += costOf(o); } }
    if (used.objects + objects > MAX_OBJECTS) no(`objects around one building are limited to ${MAX_OBJECTS}`);
    if (used.stalls + stalls > MAX_STALLS) no(`stalls around one building are limited to ${MAX_STALLS}`);
    if (used.cost + cost > MAX_TRIANGLES) no(`needs ${cost} of the ${MAX_TRIANGLES} triangles of furniture around one building and ${MAX_TRIANGLES - used.cost} are left; place fewer or pick a plainer style`);
    used.objects += objects; used.stalls += stalls; used.cost += cost;
    for (const o of made) {
      G.objects.push(o);
      if (o.kind === 'wheel_stop' && lot) continue;
      const ring = footRing(o, 0.6);
      G.addClearing({ ring, b: boundsOf(ring) });
    }
    const where = row ? `from ${fmt(A[0], A[1])} to ${fmt(B[0], B[1])}` : `at ${fmt(A[0], A[1])}`;
    if (lot) return `lays ${n} stalls ${where}${cost ? ` (${cost} triangles, ${MAX_TRIANGLES - used.cost} left)` : ''}`;
    return `places ${n > 1 ? `${n} x ` : ''}${color ? `${color} ` : ''}${style ? `${style} ` : ''}${kind} ${where} (${cost} triangles, ${MAX_TRIANGLES - used.cost} left)`;
  }));
}

export const objectAt = (G: ResolvedGrounds, x: number, z: number, r: number) => G.objects.find((o) => Math.abs(o.x - x) < 8 && Math.abs(o.z - z) < 8 && footGap(o, x, z) < r);
