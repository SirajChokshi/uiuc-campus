
import { GARDEN_KINDS, STONES, bedCarpet, carpetOf, carpetUnder, countCarpet, isGardenTree, isGarden, layGarden, trunkFor } from './building-garden.ts';
import { borderOf, isRun, layRun, type Run } from './building-runs.ts';
import type { Door, LaidPlant, PlantSite } from './building-plants.ts';
import type { Bounds, XZ } from './data.ts';
import { boundsOf, centroid, inPolygon, ringArea } from './geo.ts';

export interface Raised { raise?: number; y?: number }
export interface RaisedPlant extends Raised { kind: string; at: XZ; width?: number; height?: number; tone?: string;   leaves?: string;   centre?: boolean;   drop?: number;   mulch?: boolean | string; edge?: string }
export interface RaisedBed extends Raised {
  ring: XZ[]; mix?: string; tone?: string; height?: number; density?: number;
    spill?: boolean | string;
    drop?: number;
    sides?: string[];
    rim?: number;
    mulch?: boolean | string;
    edge?: string;
    carpet?: boolean | string;
    border?: boolean | string;
}

export interface Level { raise?: number; y?: number; at: XZ }
export interface Vines { drop?: number; pied?: boolean; bare?: boolean }
export interface Spill { x: number; z: number; nx: number; nz: number; len: number; drop: number; rim: number }
export interface BedExtras {
  level?: Level;
    leaves?: { color: number; dye: number };
  spill?: Vines & { runs: Spill[]; color?: number; dye?: number };
    vines?: Vines;
  soil?: Soil;
}
export interface Soil { ring: XZ[]; tone: string; edge: string; runs?: [XZ, XZ][];   carpet?: { color?: number; dye?: number; kind?: string };   run?: Run }

export const MAX_POTS = 16, MAX_SPILL = 40, MAX_RAISED_BEDS = 16, MAX_TREES = 8, MAX_EDGING = 80;
const MAX_SOIL = 300;
export const TREES: Record<string, { width: [number, number]; height: [number, number]; size: [number, number] }> = {
  tree: { width: [1.6, 4.5], height: [2.2, 6], size: [3, 4] },
  blossom: { width: [1.6, 4.5], height: [2, 5.5], size: [3, 3.6] },
};
export const isTree = (m: string) => Object.hasOwn(TREES, m);
export const MULCHES = ['brown', 'dark', 'red', 'tan', 'grey'];
export const EDGES = ['soft', 'cut', 'steel', 'stone', 'brick', 'timber'];
const built = (e: string) => EDGES.indexOf(e) >= 2;
const DROP: [number, number] = [0.25, 1.8], PIED = 'variegated';
const MAX_RAISED = 60, POT = { width: [0.4, 1.4] as [number, number], height: [0.3, 1.2] as [number, number] };

type Stock = [model: string, tone?: string];
interface Mix { tall: Stock[]; mid: Stock[]; low: Stock[]; top: number }
export const RAISED_MIXES: Record<string, Mix> = {
  mixed: { tall: [['viburnum'], ['hydrangea', 'white']], mid: [['cone', 'pink'], ['fountain'], ['cone', 'white']], low: [['annual', 'white'], ['hosta_pale']], top: 0.8 },
  shrubs: { tall: [['viburnum'], ['boxwood'], ['viburnum'], ['hydrangea', 'white']], mid: [['annual', 'white'], ['hosta_pale'], ['boxwood']], low: [['annual', 'white'], ['hosta_pale']], top: 0.85 },
  flowers: { tall: [['cone', 'pink'], ['cone', 'purple']], mid: [['cone', 'white'], ['cone', 'pink']], low: [['annual', 'white'], ['annual', 'purple']], top: 0.6 },
  grasses: { tall: [['reed']], mid: [['fountain']], low: [['fountain'], ['hosta_pale']], top: 1.1 },
  prairie: { tall: [['reed']], mid: [['cone', 'yellow'], ['fountain']], low: [['cone', 'pink'], ['cone', 'purple']], top: 1.0 },
  shade: { tall: [['hosta_pale'], ['hydrangea', 'white'], ['hosta_pale']], mid: [['hosta_pale']], low: [['annual', 'white'], ['hosta_pale']], top: 0.65 },
};
const SIDES: Record<string, XZ> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

export interface BedKit {
  S: PlantSite; mine: LaidPlant[];
  add: (p: Omit<LaidPlant, 'of'>) => LaidPlant;
  max: number; maxShrubs: number;
  models: Record<string, [number, number, string]>;
  kinds: Record<string, { models: string[]; width: [number, number]; height: [number, number]; size: [number, number] }>;
  leaf: Record<string, [number, number]>; bloom: Record<string, number>;
  isShrub: (m: string) => boolean;
  tonesOf: (kind: string) => string[];
  modelFor: (kind: string, w: number | undefined, h: number | undefined, tone: string | undefined) => string;
  sized: (m: string, w: number) => string;
  paint: (m: string, tone: string | undefined) => Pick<LaidPlant, 'color' | 'dye'>;
    wall: (x: number, z: number) => number;
    shut: (x: number, z: number) => string;
    ground: (x: number, z: number, r: number, keep: number) => string;
  doors: Door[];
    doorways?: Door[];
  hash: (s: string) => number; rng: (seed: number) => () => number;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const r2 = (v: number) => Math.round(v * 100) / 100;

export const isRaised = (v: unknown): boolean => isObj(v) && (v.raise !== undefined || v.y !== undefined);
export const isBedEntry = (v: unknown): boolean => isObj(v) && (isRaised(v) || (v.ring !== undefined ? v.mix === 'none' : v.kind === 'pot' || isGarden(v.kind) || isRun(v.kind) || (typeof v.kind === 'string' && isTree(v.kind))));

export function blocksWay(d: Door, x: number, z: number, r: number) {
  const px = x - d.at[0], pz = z - d.at[1], t = px * d.f[0] + pz * d.f[1];
  if (t < -0.5 || t > 3) return false;
  return Math.abs(px * d.f[1] - pz * d.f[0]) < d.half - 0.4 + Math.min(0.2, r * 0.4);
}

function segGap(a: XZ, b: XZ, x: number, z: number) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l, 0, 1) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
export function edgeGap(r: XZ[], x: number, z: number) {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) best = Math.min(best, segGap(r[j], r[i], x, z));
  return best;
}
function edgesOf(ring: XZ[], wall: (x: number, z: number) => number, heart?: XZ) {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    let n: XZ = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
    if (inPolygon([ring], mx + n[0] * 0.02, mz + n[1] * 0.02)) n = [-n[0], -n[1]];
    const far = heart && wall(mx, mz) === 0 ? (x: number, z: number) => Math.hypot(x - heart[0], z - heart[1]) : wall;
    const here = far(mx, mz), ahead = far(mx + n[0] * 1.5, mz + n[1] * 1.5), free = far === wall ? here === 0 || here > 8 : here < 3;
    return { a, b, len, n, back: !free && ahead < here - 0.5, front: free || ahead > here + 0.5 };
  });
}
const crosses = (a: XZ, b: XZ, c: XZ, d: XZ) => {
  const s = (p: XZ, q: XZ, r: XZ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};

export function sameLevel(a: Level | undefined, b: Level | undefined) {
  if (!a || !b) return !a && !b;
  if (a.y !== undefined && b.y !== undefined) return Math.abs(a.y - b.y) < 1;
  if (a.raise !== undefined && b.raise !== undefined) return Math.abs(a.raise - b.raise) < 1;
  return true;
}

interface Frame { o: XZ; u: XZ; len: number; wide: number; to: (a: number, b: number) => XZ }
function frameOf(ring: XZ[]): Frame {
  let best = 0, u: XZ = [1, 0];
  ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > best + 1e-6) { best = l; u = [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; } });
  const A = ring.map(([x, z]) => x * u[0] + z * u[1]), B = ring.map(([x, z]) => -x * u[1] + z * u[0]);
  const a0 = Math.min(...A), b0 = Math.min(...B), o: XZ = [u[0] * a0 - u[1] * b0, u[1] * a0 + u[0] * b0];
  return { o, u, len: Math.max(...A) - a0, wide: Math.max(...B) - b0, to: (a, b) => [o[0] + u[0] * a - u[1] * b, o[1] + u[1] * a + u[0] * b] };
}

const soiled = new WeakMap<object, { area: number; edge: number; n: number }>();

export function layBeds(list: unknown[], K: BedKit, beds: boolean) {
  const { S, mine, models } = K, { G, b, key, no } = S;
  const only = (o: Record<string, unknown>, keys: string[]) => { for (const k of Object.keys(o)) if (!keys.includes(k)) no(`unknown field "${k}"`); };
  const num = (v: unknown, name: string, [lo, hi]: [number, number]) => (v === undefined ? undefined : typeof v === 'number' && v >= lo && v <= hi ? v : no(`"${name}" is ${lo} to ${hi}`));
  const pick = (v: unknown, name: string, ok: string[]) => (v === undefined ? undefined : typeof v === 'string' && ok.includes(v) ? v : no(`"${name}" here is one of ${ok.join(', ')}`));
  const leaves = ['green', ...Object.keys(K.leaf)], blooms = Object.keys(K.bloom);
  const dye = (t: string | undefined) => (t && K.leaf[t] ? { color: K.leaf[t][0], dye: K.leaf[t][1] } : undefined);
  const woody = () => mine.filter((p) => K.isShrub(p.model)).length;
  const level = (v: Record<string, unknown>, at: XZ): Level | undefined => {
    if (v.raise !== undefined && v.y !== undefined) no('give "raise" or "y", not both');
    const raise = num(v.raise, 'raise', [0.05, 40]);
    if (raise !== undefined) return { raise, at };
    if (v.y === undefined) return undefined;
    const base = Number.isFinite(b.baseY) ? b.baseY : 0;
    return { y: num(v.y, 'y', [r2(base - 8), r2(base + Math.max(b.height || 0, 10) + 3)]), at };
  };
  const said = (l: Level | undefined) => (!l ? '' : l.raise !== undefined ? ` ${l.raise} m up` : ` at y ${l.y}`);
  const why = (x: number, z: number, r: number) => {
    const s = K.shut(x, z);
    if (s) return s;
    const d = K.doors.find((q) => blocksWay(q, x, z, r));
    return d ? `blocks the door at ${fmt(d.at[0], d.at[1])}` : '';
  };
  const runKit = { ...K, level, raised: why };
  const near = (x: number, z: number) => (inPolygon(b.polygon, x, z) ? 0 : Math.min(K.wall(x, z), edgeGap(b.polygon[0], x, z)));
  const clear = (ring: XZ[]) => G.addClearing({ ring, b: boundsOf(ring) });
  const mulchOf = (v: unknown, dflt: string) => (v === undefined ? dflt : v === false ? '' : v === true ? 'brown' : pick(v, 'mulch', MULCHES)!);
  const vinesOf = (v: Record<string, unknown>, tone: unknown): Vines | undefined => {
    const drop = num(v.drop, 'drop', DROP);
    if (v.centre !== undefined && typeof v.centre !== 'boolean') no('"centre" is true or false');
    const o: Vines = { ...(drop ? { drop } : {}), ...(tone === PIED ? { pied: true } : {}), ...(v.centre === false ? { bare: true } : {}) };
    return Object.keys(o).length ? o : undefined;
  };
  const carrier = (entry: string, at: XZ, soil: Soil, l?: Level) => G.plants.push({ of: b.id, entry, kind: 'bed', model: 'bed', x: r2(at[0]), z: r2(at[1]), width: 0, height: 0, yaw: 0, seed: (K.hash(`${key}${entry}`) % 1000) / 1000, fill: true, soil, ...(l ? { level: l } : {}) });

  const dress = (v: Record<string, unknown>, ring: XZ[], entry: string) => {
    const run = borderOf(v.border, v.border ? edgesOf(ring, K.wall) : [], runKit);
    const carpet = bedCarpet(v, K.leaf, no), stone = typeof v.mulch === 'string' && STONES.includes(v.mulch) ? v.mulch : '';
    const edge = pick(v.edge, 'edge', EDGES) ?? 'soft', tone = stone ? '' : v.mulch === undefined ? 'brown' : typeof v.mulch === 'string' ? pick(v.mulch, 'mulch', [...MULCHES, ...STONES])! : mulchOf(v.mulch, 'brown');
    if (!tone && !built(edge) && !carpet && !stone && !run) no(`"${edge}" edges need mulch; built edging is one of ${EDGES.slice(2).join(', ')}`);
    const used = soiled.get(K.mine) ?? { area: 0, edge: 0, n: 0 }, area = tone || stone ? Math.abs(ringArea(ring)) : 0;
    if (used.area + area > MAX_SOIL) no(`mulched beds around one building are limited to ${MAX_SOIL} m²`);
    const c = centroid(ring), below = G.coverAt(c[0], c[1]);
    if ((tone || stone || carpet) && below && below.surface !== 'grass' && below.surface !== 'mulch' && below.surface !== 'gravel') no(`mulch cannot lie on ${below.surface || 'bare'} cover`);
    const runs: [XZ, XZ][] = [];
    let len = 0;
    if (built(edge)) for (const e of edgesOf(ring, K.wall)) {
      const n = Math.max(1, Math.ceil(e.len / 0.5)), at = (k: number): XZ => [r2(e.a[0] + ((e.b[0] - e.a[0]) * k) / n), r2(e.a[1] + ((e.b[1] - e.a[1]) * k) / n)];
      let from = -1;
      for (let k = 0; k <= n; k++) {
        let ok = false;
        if (k < n) {
          const x = e.a[0] + ((e.b[0] - e.a[0]) * (k + 0.5)) / n, z = e.a[1] + ((e.b[1] - e.a[1]) * (k + 0.5)) / n;
          ok = K.wall(x, z) > 0.4 && !K.ground(x - e.n[0] * 0.2, z - e.n[1] * 0.2, 0.1, 0.05) && !K.ground(x + e.n[0] * 0.15, z + e.n[1] * 0.15, 0.1, 0.05);
        }
        if (ok && from < 0) from = k;
        if (!ok && from >= 0) { runs.push([at(from), at(k)]); len += ((k - from) * e.len) / n; from = -1; }
      }
    }
    if (!tone && !runs.length && !carpet && !stone && !run) no('no open edge for edging');
    if (used.edge + len > MAX_EDGING) no(`edging around one building is limited to ${MAX_EDGING} m`);
    if (carpet) countCarpet(K.mine, ring, no);
    soiled.set(K.mine, { area: used.area + area, edge: used.edge + len, n: used.n + 1 });
    const q = boundsOf(ring), lays = stone ? below?.finish !== stone : (!!tone || !!carpet) && below?.surface !== 'mulch';
    let whole = true;
    if (lays) for (let i = 0; i < 8 && whole; i++) for (let j = 0; j < 8 && whole; j++) {
      const x = q.minX + ((q.maxX - q.minX) * (i + 0.5)) / 8, z = q.minZ + ((q.maxZ - q.minZ) * (j + 0.5)) / 8;
      if (inPolygon([ring], x, z) && K.wall(x, z) > 0 && K.ground(x, z, 0.05, 0.05)) whole = false;
    }
    if (stone && !whole) whole = !G.covers.some((o) => o !== below && o.surface !== 'grass' && o.surface !== 'mulch' && o.surface !== 'gravel' && o.ring.some(([x, z]) => inPolygon([ring], x, z)));
    if (lays && whole) {
      const order = below ? below.order + 1 : 0;
      if (order < 3) G.addCover({ id: `grounds:${key}#bed${used.n}`, ring, holes: [], surface: stone ? 'gravel' : 'mulch', border: 0, order, of: b.id, ...(stone ? { finish: stone } : {}) });
    }
    carrier(entry, c, { ring, tone, edge, ...(runs.length ? { runs } : {}), ...(carpet ? { carpet } : {}), ...(run ? { run } : {}) });
    if (stone || carpet || run) return [stone || (run && tone && `${tone} mulch`), carpet && 'a carpet of ground cover', run && 'a border of flowers', runs.length && `${len.toFixed(1)} m of ${edge} edging`].filter(Boolean).join(' and ');
    return `${tone ? `${tone} mulch` : ''}${tone && runs.length ? ' and ' : ''}${runs.length ? `${len.toFixed(1)} m of ${edge} edging` : tone ? ` with a ${edge} edge` : ''}`;
  };

  if (!beds) {
    if (list.filter((v) => isObj(v) && isRaised(v) && v.ring !== undefined).length > MAX_RAISED_BEDS) no(`"plants" has more than ${MAX_RAISED_BEDS} raised beds`);
    list.forEach((v, i) => {
      if (!isObj(v) || !isBedEntry(v) || v.ring !== undefined) return;
      S.attempt(`plants[${i}]`, () => {
        if (isRun(v.kind)) return layRun(v, `plants[${i}]`, runKit);
        if (!isPt(v.at)) return no('expected {"kind": ..., "at": [x, z]} or {"ring": [[x, z], ...]}');
        if (isGarden(v.kind)) return layGarden(v, `plants[${i}]`, { ...K, maxTrees: MAX_TREES, isTree, level, raised: why, same: sameLevel });
        const kind = v.kind, pot = kind === 'pot', tree = typeof kind === 'string' && isTree(kind), [x, z] = v.at;
        only(v, ['kind', 'at', 'width', 'height', 'tone', 'raise', 'y', ...(pot ? ['leaves', 'centre', 'drop'] : []), ...(tree && !isRaised(v) ? ['mulch', 'edge'] : [])]);
        if (!pot && !tree && (typeof kind !== 'string' || !Object.hasOwn(K.kinds, kind))) return no(`"kind" is one of ${[...Object.keys(K.kinds), 'pot', ...Object.keys(TREES), ...Object.keys(GARDEN_KINDS), 'border', 'ivy'].join(', ')}`);
        const l = level(v, [x, z]), R = K.rng(K.hash(`${key}:${x}:${z}:${l?.raise ?? l?.y}`)), seed = R();
        if (mine.length >= K.max) no(`plants around one building are limited to ${K.max}`);
        S.spot(x, z);
        let p: Omit<LaidPlant, 'of'>, t: string | undefined;
        if (pot) {
          t = pick(v.tone, 'tone', blooms);
          const lf = dye(pick(v.leaves, 'leaves', [...leaves, PIED])), vines = vinesOf(v, v.leaves), w = num(v.width, 'width', POT.width) ?? 0.7, h = num(v.height, 'height', POT.height) ?? r2(clamp(w * 0.85, ...POT.height));
          if (mine.filter((q) => q.model === 'pot').length >= MAX_POTS) no(`pots around one building are limited to ${MAX_POTS}`);
          p = { entry: `plants[${i}]`, kind: 'pot', model: 'pot', x, z, width: w, height: h, yaw: R() * 6.28, seed, color: K.bloom[t ?? 'red'], ...(lf ? { leaves: lf } : {}), ...(vines ? { vines } : {}) };
        } else if (tree) {
          const name = kind as string, k = TREES[name], [W, H] = k.size, inBloom = name === 'blossom';
          t = pick(v.tone, 'tone', inBloom ? blooms : leaves);
          let w = num(v.width, 'width', k.width), h = num(v.height, 'height', k.height);
          if (w === undefined && h === undefined) [w, h] = k.size;
          else if (w === undefined) w = clamp((h! / H) * W, ...k.width);
          else if (h === undefined) h = clamp((w / W) * H, ...k.height);
          const stretch = (h! / H) / (w / W);
          if (stretch < 0.7 || stretch > 1.45) no(`${w} m wide and ${h} m tall stretches ${name} too far; near ${w} m wide it stands ${r2((w / W) * H)}} m tall`);
          if (mine.filter((q) => isTree(q.model) || isGardenTree(q.model)).length >= MAX_TREES) no(`small trees around one building are limited to ${MAX_TREES}`);
          p = { entry: `plants[${i}]`, kind: name, model: name, x, z, width: w, height: h!, yaw: R() * 6.28, seed, ...(inBloom ? { color: K.bloom[t ?? 'pink'] } : dye(t)) };
        } else {
          const name = kind as string, k = K.kinds[name];
          t = pick(v.tone, 'tone', K.tonesOf(name));
          const W0: [number, number] = [r2(k.width[0] * 0.75), k.width[1]], H0: [number, number] = [r2(k.height[0] * 0.75), k.height[1]];
          let w = num(v.width, 'width', W0), h = num(v.height, 'height', H0);
          const base = K.modelFor(name, w, h, t), [W, H] = models[base];
          if (w === undefined && h === undefined) [w, h] = base === k.models[0] ? k.size : [W, H];
          else if (w === undefined) w = clamp((h! / H) * W, ...W0);
          else if (h === undefined) h = clamp((w / W) * H, ...H0);
          const model = K.sized(base, w), [MW, MH] = models[model], stretch = (h! / MH) / (w / MW);
          if (stretch < 0.62 || stretch > 1.6) no(`${w} m wide and ${h} m tall stretches ${name} too far; near ${w} m wide it stands ${r2((w / MW) * MH)}} m tall`);
          if (K.isShrub(model) && woody() >= K.maxShrubs) no(`shrubs around one building are limited to ${K.maxShrubs}`);
          p = { entry: `plants[${i}]`, kind: name, model, x, z, width: w, height: h!, yaw: R() * 6.28, seed, ...K.paint(model, t) };
        }
        const r = p.width / 2;
        const bad = l ? why(x, z, tree ? 0.3 : r) || (tree && K.wall(x, z) > 0 && K.wall(x, z) < r * 0.7 ? `is too close to ${b.name || b.id} for a crown ${r2(p.width)} m wide` : '') : tree ? K.ground(x, z, r * 0.8, 0.35) || (K.wall(x, z) < r * 0.75 ? `is too close to ${b.name || b.id} for a crown ${r2(p.width)} m wide` : '') : K.ground(x, z, r, r * 0.7);
        if (bad) no(`${fmt(x, z)} ${bad}`);
        const span = (m: string, w: number, o: string) => ((isTree(m) || trunkFor(m)) && !isTree(o) ? 0.6 : w);
        const twin = G.plants.find((q) => q.model !== 'bed' && sameLevel(q.level, l) && Math.hypot(q.x - x, q.z - z) < (span(q.model, q.width, p.model) + span(p.model, p.width, q.model)) * (tree && isTree(q.model) ? 0.3 : 0.2));
        if (twin) no(`${fmt(x, z)} stands inside the ${twin.kind} at ${fmt(twin.x, twin.z)}`);
        const circle = (e: number, n: number) => Array.from({ length: n }, (_, j): XZ => [r2(x + Math.cos((j / n) * 6.2832) * e), r2(z + Math.sin((j / n) * 6.2832) * e)]);
        const more = tree && (v.mulch || v.edge !== undefined) ? ` in ${dress(v, circle(clamp(r * 0.6, 0.6, 1.1), 12), p.entry)}` : '';
        K.add(l ? { ...p, level: l } : p);
        clear(circle((tree ? 0.6 : r) + 0.4, 8));
        return `plants ${t ? `${t} ` : ''}${p.kind} ${r2(p.width)} x ${r2(p.height)} m at ${fmt(x, z)}${said(l)}${more}`;
      });
    });
    return (v: Record<string, unknown>, ring: XZ[], entry: string) => !carpetUnder(v) && !v.border && ((v.mulch === undefined && v.edge === undefined) || (v.mulch === false && v.edge === undefined)) ? '' : `, ${dress(v, ring, entry)}`;
  }

  let spilled = mine.reduce((s, p) => s + (p.spill?.runs.length ?? 0), 0);
  list.forEach((v, i) => {
    if (!isObj(v) || !isBedEntry(v) || v.ring === undefined) return;
    S.attempt(`plants[${i}]`, () => {
      if (!isRaised(v)) {
        only(v, ['ring', 'mix', 'mulch', 'edge', 'carpet', 'border']);
        const q = S.outline(v.ring), area = Math.abs(ringArea(q.ring));
        if (area > 150) no('a bed covers at most 150 m²');
        const what = dress(v, q.ring, `plants[${i}]`);
        clear(q.ring);
        return `lays ${what} over ${Math.round(area)} m²`;
      }
      only(v, ['ring', 'mix', 'tone', 'height', 'density', 'raise', 'y', 'spill', 'drop', 'sides', 'rim', 'mulch', 'carpet', 'border']);
      const name = pick(v.mix ?? 'mixed', 'mix', [...Object.keys(RAISED_MIXES), 'none'])!, t = pick(v.tone, 'tone', blooms), bare = name === 'none';
      const stock = RAISED_MIXES[bare ? 'mixed' : name], top = num(v.height, 'height', [0.3, 2]) ?? stock.top, density = num(v.density, 'density', [0.5, 1.5]) ?? 1;
      if (!Array.isArray(v.ring) || !v.ring.every(isPt)) return no('a ring is a list of [x, z] points');
      let ring: XZ[] = v.ring.map(([x, z]) => [x, z]);
      if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring = ring.slice(0, -1);
      if (ring.length < 3 || ring.length > 64) no('a ring needs 3 to 64 points');
      for (let m = 0; m < ring.length; m++) for (let n = m + 2; n < ring.length; n++) if ((m || n < ring.length - 1) && crosses(ring[m], ring[m + 1], ring[n], ring[(n + 1) % ring.length])) no('the ring crosses itself');
      const area = Math.abs(ringArea(ring));
      if (area < 0.2 || area > MAX_RAISED) no(`a raised bed covers 0.2 to ${MAX_RAISED} m²`);
      for (const [x, z] of ring) S.spot(x, z);
      const c = centroid(ring), l = level(v, c)!;
      const mulch = mulchOf(v.mulch, 'brown'), carpet = carpetOf(v.carpet, K.leaf, no);
      const run = borderOf(v.border, v.border ? edgesOf(ring, near, centroid(b.polygon[0])) : [], runKit, l);
      if (bare && !mulch && !carpet && !run) no('a bed with "mix": "none" needs mulch');
      const vine = v.spill === undefined || v.spill === false ? undefined : v.spill === true ? 'green' : pick(v.spill, 'spill', [...leaves, PIED]);
      if (v.drop !== undefined && !vine) no('"drop" goes with "spill"');
      const vines = vinesOf(v, vine);
      if (bare && vine) no('"spill" goes with a planted bed');
      const rim = num(v.rim, 'rim', [0, 0.5]) ?? 0.1;
      let sides: XZ[] | undefined;
      if (v.sides !== undefined) {
        if (!vine) no('"sides" goes with "spill"');
        sides = Array.isArray(v.sides) && v.sides.length && v.sides.every((s) => typeof s === 'string' && Object.hasOwn(SIDES, s)) ? (v.sides as string[]).map((s) => SIDES[s]) : no('"sides" is a list of N, E, S, W');
      }
      const left = K.max - mine.length;
      if (left <= 0 && !bare) no(`plants around one building are limited to ${K.max}`);

      const tone = ([m, o]: Stock): Stock => [m, t && models[m][2] === 'bloom' ? t : o];
      const tall = stock.tall.map(tone), mid = stock.mid.map(tone), low = stock.low.map(tone);
      const F = frameOf(ring), seed = K.hash(`${key}/${i}`), R = K.rng(seed), q: Bounds = boundsOf(ring);
      if (t) {
        const i = low.findIndex(([m]) => models[m][2] === 'bloom');
        low[0] = low[1] = i < 0 ? ['annual', t] : low[i];
        if (F.wide < 1.3 && !mid.some(([m]) => models[m][2] === 'bloom')) mid.push(['annual', t]);
      }
      const taken = G.plants.filter((p) => p.model !== 'bed' && sameLevel(p.level, l) && p.x > q.minX - 3 && p.x < q.maxX + 3 && p.z > q.minZ - 3 && p.z < q.maxZ + 3);
      const out: { model: string; tone?: string; x: number; z: number; w: number; h: number }[] = [];
      let shrubs = Math.min(K.maxShrubs - woody(), Math.max(2, Math.ceil(area / (name === 'shrubs' ? 0.6 : 2.5)))), blocked = '';
      const leafy = (m: string) => models[m][2] === 'leaf' || models[m][2] === 'grass';
      const leafyBed = mid.every(([m]) => leafy(m));
      let leavesLeft = Math.max(leafyBed ? 16 : 8, 32 - mine.filter((p) => p.level && models[p.model] && leafy(p.model)).length);
      const spare = leafyBed ? undefined : [...mid, ...low, ...tall].find(([m]) => !K.isShrub(m) && !leafy(m));
      const put = (x: number, z: number, [m, tn]: Stock, want: number, room: number, gap = 0.36) => {
        if ((K.isShrub(m) && (shrubs <= 0 || top < 0.5)) || (leafy(m) && leavesLeft <= 0)) {
          const alt = spare ?? [...mid, ...low].find(([k]) => !K.isShrub(k) && (leavesLeft > 0 || (!leafy(k) && !leafyBed)));
          if (!alt) return;
          [m, tn] = alt;
        }
        if (room > 1.0 && models[`drift_${m}`]) m = `drift_${m}`;
        const [W, H] = models[m], f = clamp(want / H, K.isShrub(m) ? 0.45 : 0.62, K.isShrub(m) ? 1.3 : 1.25);
        const h = H * f * (0.9 + R() * 0.2), w = clamp(room, W * f * 0.8, W * f * 1.25) * (0.95 + R() * 0.1);
        const bad = why(x, z, w / 2);
        if (bad) { blocked = bad; return; }
        if (taken.some((p) => Math.hypot(p.x - x, p.z - z) < ((isTree(p.model) || trunkFor(p.model) ? 0.6 : p.width) + w) * 0.36) || out.some((p) => Math.hypot(p.x - x, p.z - z) < (p.w + w) * gap)) return;
        if (K.isShrub(m)) shrubs--; else if (leafy(m)) leavesLeft--;
        out.push({ model: m, tone: tn, x, z, w, h });
      };
      const edges = edgesOf(ring, near, centroid(b.polygon[0]));
      if (!bare && F.wide < 1.3) {
        const pitch = clamp(0.45 + top * 0.4, 0.5, 1.1) / Math.sqrt(density), n = Math.max(1, Math.round(F.len / pitch));
        let nh = seed % 12, nl = seed % 6;
        for (let k = 0; k < n; k++) {
          const [x, z] = F.to(((k + 0.5 + (R() - 0.5) * 0.35) / n) * F.len, F.wide * (0.5 + (R() - 0.5) * 0.2));
          if (!inPolygon([ring], x, z)) continue;
          const high = (k + seed) % 3 !== 1, list2 = high ? tall : mid;
          put(x, z, list2[(high ? nh++ : nl++) % list2.length], high ? top : top * 0.7, Math.max(F.wide + 0.3, (F.len / n) * 1.3), 0.28);
        }
      } else if (!bare) {
        const open = edges.filter((e) => !e.back), rimOf = open.length ? open : edges;
        const depth = (x: number, z: number) => Math.min(...rimOf.map((e) => segGap(e.a, e.b, x, z)));
        const step = Math.max(0.8, Math.sqrt(area / (leafyBed ? 22 : 26))) / Math.sqrt(density), cands: { x: number; z: number; d: number; r: number; g: number }[] = [];
        for (let u = step / 2; u < F.len; u += step) for (let v = step / 2; v < F.wide; v += step) {
          const [x, z] = F.to(u + (R() - 0.5) * step * 0.6, v + (R() - 0.5) * step * 0.6), r = R();
          if (inPolygon([ring], x, z) && edgeGap(ring, x, z) > 0.3) cands.push({ x, z, d: depth(x, z), r, g: Math.floor(u / 2.2) + Math.floor(v / 1.6) * 2 + (seed % 7) });
        }
        const deepest = Math.max(0.5, ...cands.map((o) => o.d));
        cands.sort((m, n) => n.d + n.r * 0.6 - (m.d + m.r * 0.6));
        let anchors = 0;
        for (const o of cands) {
          if (o.d < deepest * 0.55 || anchors >= Math.ceil(area / 3)) break;
          const was = out.length, st = tall[(anchors + seed) % tall.length];
          if (K.isShrub(st[0]) && (shrubs <= 0 || top < 0.5)) continue;
          put(o.x, o.z, st, top, Math.min(1.3, step * 1.4), 0.6);
          if (out.length > was) anchors++;
        }
        let run = seed % 7;
        const perimeter = rimOf.reduce((s, e) => s + e.len, 0);
        for (const e of rimOf) {
          const n = Math.max(1, Math.round(e.len / (Math.max(0.85, perimeter / 14) / Math.sqrt(density))));
          for (let k = 0; k < n; k++, run++) {
            const f = (k + 0.5 + (R() - 0.5) * 0.3) / n, inset = (leafyBed ? 0.22 : 0.3) + R() * 0.1;
            const x = e.a[0] + (e.b[0] - e.a[0]) * f - e.n[0] * inset, z = e.a[1] + (e.b[1] - e.a[1]) * f - e.n[1] * inset;
            if (inPolygon([ring], x, z)) put(x, z, low[Math.floor(run / 3) % low.length], Math.min(leafyBed ? 0.36 : 0.5, top * 0.7), 1.1);
          }
        }
        for (const o of cands) put(o.x, o.z, mid[o.g % mid.length], top * (0.7 + 0.25 * (o.d / deepest)), leafyBed ? 1.1 : step * 1.35, leafyBed ? 0.3 : 0.36);
      }
      if (out.length > left * 2.5) no(`the bed needs about ${out.length} plants and ${left} of ${K.max} are left; make it smaller or sparser`);
      if (out.length > left) { const k = out.length / left, kept = Array.from({ length: left }, (_, n) => out[Math.floor(n * k)]); out.splice(0, out.length, ...kept); }
      if (!out.length && !bare) no(blocked ? `no room in the ring: it ${blocked}` : 'no room for plants in the ring');

      const runs: Spill[] = [];
      if (vine) {
        const drop = vines?.drop ?? clamp((l.raise ?? 0.6) * 0.75, 0.25, 0.55);
        for (const { a, b: e, len, n: [nx, nz], front } of edges) {
          if (len < 0.5 || !(sides ? sides.some(([sx, sz]) => sx * nx + sz * nz > 0.7) : front)) continue;
          const count = Math.max(1, Math.round(len / 1.1));
          for (let k = 0; k < count && spilled + runs.length < MAX_SPILL; k++) {
            const f = (k + 0.5) / count, x = a[0] + (e[0] - a[0]) * f, z = a[1] + (e[1] - a[1]) * f;
            if (why(x + nx * 0.3, z + nz * 0.3, 0.2)) continue;
            runs.push({ x: r2(x), z: r2(z), nx: +nx.toFixed(3), nz: +nz.toFixed(3), len: r2(len / count), drop: r2(drop * (vines?.drop ? 0.9 + R() * 0.15 : 0.8 + R() * 0.3)), rim });
          }
        }
        spilled += runs.length;
      }
      out.forEach((p, n) => K.add({
        entry: `plants[${i}]`, kind: p.model.replace('drift_', ''), model: p.model, x: p.x, z: p.z, width: p.w, height: p.h, yaw: R() * 6.28, seed: R(), fill: true, level: l, ...K.paint(p.model, p.tone),
        ...(n || !runs.length ? {} : { spill: { runs, ...vines, ...dye(vine) } }),
      }));
      if (carpet) countCarpet(K.mine, ring, no);
      if (mulch || carpet || run) carrier(`plants[${i}]`, c, { ring, tone: mulch, edge: 'none', ...(carpet ? { carpet } : {}), ...(run ? { run } : {}) }, l);
      clear(ring);
      if (bare) return `lays ${area.toFixed(1)} m² of ${carpet ? 'ground cover' : mulch ? `${mulch} mulch` : 'a border of flowers'}${said(l)}`;
      return `fills a ${area.toFixed(1)} m² ${name} bed${said(l)} with ${out.length} plants${runs.length ? ' and vines over the rim' : ''}`;
    });
  });
}
