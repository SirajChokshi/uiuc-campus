import type { Level } from './building-beds.ts';
import type { Door, LaidPlant, PlantSite } from './building-plants.ts';
import type { XZ } from './data.ts';
import { boundsOf, centroid, inPolygon } from './geo.ts';

export interface PlantRun { kind: 'border' | 'ivy'; path: XZ[]; height?: number; tone?: string;   face?: string; raise?: number; y?: number }
export interface Piece { x: number; z: number; nx: number; nz: number; len: number }
export interface Run { kind: 'border' | 'ivy'; pieces: Piece[]; height: number; color?: number; dye?: number }

export const MAX_BORDER = 80, MAX_IVY = 600;
export const CARPETS = ['hosta', 'woodland'];
const BORDER: [number, number, number] = [0.15, 0.4, 0.25], IVY: [number, number, number] = [1, 15, 4];
const SIDES: Record<string, XZ> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

export interface RunKit {
  S: PlantSite; mine: LaidPlant[];
  leaf: Record<string, [number, number]>; bloom: Record<string, number>;
  doors: Door[];
  doorways?: Door[];
  wall: (x: number, z: number) => number;
  shut: (x: number, z: number) => string;
  ground: (x: number, z: number, r: number, keep: number) => string;
  hash: (s: string) => number;
  level: (v: Record<string, unknown>, at: XZ) => Level | undefined;
  raised: (x: number, z: number, r: number) => string;
}

export const isRun = (kind: unknown) => kind === 'border' || kind === 'ivy';
const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const fmt = (x: number, z: number) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;

const used = new WeakMap<object, { border: number; ivy: number }>();
function spend(K: RunKit, kind: Run['kind'], amount: number) {
  const u = used.get(K.mine) ?? { border: 0, ivy: 0 };
  if (kind === 'border' && u.border + amount > MAX_BORDER) K.S.no(`borders around one building are limited to ${MAX_BORDER} m`);
  if (kind === 'ivy' && u.ivy + amount > MAX_IVY) K.S.no(`ivy around one building is limited to ${MAX_IVY} m²`);
  u[kind] += amount;
  used.set(K.mine, u);
}

function split(a: XZ, b: XZ, n: XZ, pitch: number, bad: (x: number, z: number) => string, out: Piece[]) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 0.2) return '';
  const count = Math.max(1, Math.round(len / pitch));
  let why = '';
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count, x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f, w = bad(x, z);
    if (w) why ||= `${fmt(x, z)} ${w}`;
    else out.push({ x: r2(x), z: r2(z), nx: r3(n[0]), nz: r3(n[1]), len: r2(len / count) });
  }
  return why;
}

function bloomOf(K: RunKit, t: unknown, name: string) {
  if (t === undefined || (t === true && name === 'border') || t === 'mixed') return {};
  if (typeof t === 'string' && Object.hasOwn(K.bloom, t)) return { color: K.bloom[t] };
  return K.S.no(`"${name}" here is one of mixed, ${Object.keys(K.bloom).join(', ')}`);
}
const across = (a: XZ, b: XZ): XZ => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
const total = (p: Piece[]) => p.reduce((s, q) => s + q.len, 0);
const blocked = (K: RunKit, l: Level | undefined) => (x: number, z: number) => (l ? K.raised(x, z, 0.15) : K.ground(x, z, 0.15, 0.1));

export function borderOf(v: unknown, edges: { a: XZ; b: XZ; n: XZ; front: boolean; back: boolean }[], K: RunKit, l?: Level): Run | undefined {
  if (v === undefined || v === false) return undefined;
  const look = bloomOf(K, v, 'border'), pieces: Piece[] = [];
  const front = edges.filter((e) => e.front), open = front.length ? front : edges.filter((e) => !e.back);
  for (const e of open.length ? open : edges) {
    const inset = ([x, z]: XZ): XZ => [x - e.n[0] * 0.18, z - e.n[1] * 0.18];
    split(inset(e.a), inset(e.b), e.n, 1, blocked(K, l), pieces);
  }
  if (!pieces.length) K.S.no('no open edge for a border');
  spend(K, 'border', total(pieces));
  return { kind: 'border', pieces, height: BORDER[2], ...look };
}

function outward(K: RunKit, a: XZ, b: XZ): XZ {
  const n = across(a, b), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, poly = K.S.b.polygon;
  for (const d of [0.6, 1.5]) {
    const p = K.wall(x + n[0] * d, z + n[1] * d), q = K.wall(x - n[0] * d, z - n[1] * d);
    if (Math.abs(p - q) > 0.2) return p > q ? n : [-n[0], -n[1]];
    const i = inPolygon(poly, x + n[0] * d, z + n[1] * d), j = inPolygon(poly, x - n[0] * d, z - n[1] * d);
    if (i !== j) return j ? n : [-n[0], -n[1]];
  }
  const c = centroid(poly[0]);
  return (x - c[0]) * n[0] + (z - c[1]) * n[1] >= 0 ? n : [-n[0], -n[1]];
}

export function layRun(v: Record<string, unknown>, entry: string, K: RunKit): string {
  const { S } = K, { G, b, key, no } = S, ivy = v.kind === 'ivy';
  for (const f of Object.keys(v)) if (!['kind', 'path', 'height', 'tone', 'raise', 'y', ...(ivy ? ['face'] : [])].includes(f)) no(`unknown field "${f}"`);
  if (!Array.isArray(v.path) || v.path.length < 2 || v.path.length > 32 || !v.path.every(isPt)) return no('"path" is a list of 2 to 32 [x, z] points');
  const path = v.path as XZ[], [lo, hi, dflt] = ivy ? IVY : BORDER;
  const height = v.height === undefined ? dflt : typeof v.height === 'number' && v.height >= lo && v.height <= hi ? v.height : no(`"height" is ${lo} to ${hi}`);
  for (const [x, z] of path) S.spot(x, z);
  const mid: XZ = [(path[0][0] + path[path.length - 1][0]) / 2, (path[0][1] + path[path.length - 1][1]) / 2], l = K.level(v, mid);
  let look: Pick<Run, 'color' | 'dye'> = {}, face: XZ | undefined;
  if (ivy) {
    const t = v.tone;
    if (t !== undefined && t !== 'green') look = typeof t === 'string' && Object.hasOwn(K.leaf, t) ? { color: K.leaf[t][0], dye: K.leaf[t][1] } : no(`"tone" here is one of green, ${Object.keys(K.leaf).join(', ')}`);
    if (v.face !== undefined) face = typeof v.face === 'string' && Object.hasOwn(SIDES, v.face) ? SIDES[v.face] : no('"face" is one of N, E, S, W');
  } else look = bloomOf(K, v.tone, 'tone');
  const pieces: Piece[] = [];
  let why = '';
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], c = path[i];
    let n = ivy ? outward(K, a, c) : across(a, c);
    if (face) { const m = across(a, c); n = m[0] * face[0] + m[1] * face[1] >= 0 ? m : [-m[0], -m[1]]; }
    const bad = !ivy ? blocked(K, l) : (x: number, z: number) => {
      const s = K.shut(x + n[0] * 0.5, z + n[1] * 0.5);
      if (s) return s;
      const d = !l && (K.doorways ?? K.doors).find((q) => Math.hypot(q.at[0] - x, q.at[1] - z) < q.half + 0.3);
      return d ? `blocks the door at ${fmt(d.at[0], d.at[1])}` : '';
    };
    why = split(a, c, n, ivy ? 2 : 1, bad, pieces) || why;
  }
  if (!pieces.length) no(why || '"path" is too short');
  const len = total(pieces), kind = ivy ? 'ivy' : 'border';
  spend(K, kind, ivy ? len * height : len);
  G.plants.push({ of: b.id, entry, kind: 'bed', model: 'bed', x: r2(mid[0]), z: r2(mid[1]), width: 0, height: 0, yaw: 0, seed: (K.hash(`${key}${entry}`) % 1000) / 1000, fill: true, soil: { ring: path, tone: '', edge: 'none', run: { kind, pieces, height, ...look } }, ...(l ? { level: l } : {}) });
  if (!ivy) for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], c = path[i], [nx, nz] = across(a, c), e = 0.4;
    const ring: XZ[] = [[a[0] + nx * e, a[1] + nz * e], [c[0] + nx * e, c[1] + nz * e], [c[0] - nx * e, c[1] - nz * e], [a[0] - nx * e, a[1] - nz * e]];
    G.addClearing({ ring, b: boundsOf(ring) });
  }
  return `${ivy ? `grows ivy ${height} m up` : 'plants a border of flowers along'} ${len.toFixed(1)} m${why ? `, leaving out where ${why}` : ''}`;
}
