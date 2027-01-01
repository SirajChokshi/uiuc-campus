
import type { XZ } from '../../../../core/data.ts';
import { capOf, type Kit, type V } from '../../infra/kit.ts';
import type { Sink } from '../../infra/types.ts';
import { clamp, hash2, lerp, noise } from '../../util.ts';
import type { Bridge, Creek, Run as CreekRun, V3 } from '../build.ts';
import type { Finish, Side } from '../types.ts';

export type RailFinish = Finish;

export type RailStyle =
  | 'picket'
  | 'prairie'
  | 'bars'
  | 'pipe'
  | 'cable'
  | 'timber'
  | 'balustrade'
  | 'parapet'
  | 'truss'
  | 'fence'
  | 'guardrail';

export type RailPreset = 'campus' | 'black' | 'stonearch' | 'piers' | 'modern' | 'dark' | 'parapet' | 'utility' | 'cable' | 'boardwalk' | 'crossbuck' | 'veranda' | 'ledge' | 'ashlar' | 'concrete' | 'brick'
  | 'truss' | 'xtruss' | 'chainlink' | 'guardrail' | 'handrail' | 'rustpipe' | 'trestle' | 'scott' | 'basin';

export type RailTarget = Pick<Sink, 'lod' | 'quality' | 'big' | 'mid' | 'flat' | 'fine' | 'near'> | Kit;

export interface RailOptions {
  preset?: RailPreset;
  style?: RailStyle;
  height?: number;
  bay?: number;
  finish?: RailFinish;
  color?: number;
  trim?: RailFinish;
  masonry?: RailFinish;
  inside?: 1 | -1;
  kerb?: number;
  thick?: number;
  drop?: number;
  gap?: number;
  rows?: number;
  handrail?: boolean;
  band?: boolean;
  arch?: number;
  piers?: number;
  pier?: number;
  pierHeight?: number;
  pierLamp?: boolean;
  infill?: 'boards' | 'cross' | 'pickets';
  bond?: 'ledge' | 'ashlar' | 'cast' | 'brick';
  ends?: 'post' | 'join' | ['post' | 'join', 'post' | 'join'];
  glow?: boolean;
  ground?: (x: number, z: number) => number;
  range?: [number, number];
  lean?: boolean;
  seed?: number;
}

export interface RailSolid { a: XZ; b: XZ; y0: number; y1: number; thick: number }

type Look = Required<Pick<RailOptions, 'style' | 'height' | 'bay' | 'finish' | 'trim' | 'masonry' | 'kerb' | 'thick' | 'drop' | 'gap' | 'rows' | 'handrail' | 'band' | 'arch' | 'piers' | 'pier' | 'pierHeight' | 'pierLamp' | 'infill' | 'bond'>>;

const F = (layer: string, tint = 0xffffff, k = 1, wear = 0.3): RailFinish => ({ layer, tint, k, wear });
const BLACK = F('painted', 0x2a2b2c, 1.3, 0.1);
const STAINLESS = F('steel', 0xb4b6b6, 1.15, 0.05);
const GALV = F('steel', 0xa4a7a6, 1.1, 0.25);
const LIME = F('tinted', 0xc8bca4, 1.02, 0.35);
const LIME_TOP = F('tinted', 0xcfc4ae, 1.1, 0.3);
const CAST = F('concrete', 0xffffff, 1.15, 0.3);
const WOOD = F('timber', 0xa8a8a8, 0.95, 0.55);
const IRON = F('steel', 0x55524e, 1.2, 0.5);

interface PrairieLook { layer: string; tint: number; k: number; wear: number }
interface PrairieOpts {
  q: number; mid: Kit; fine: (x: number, z: number) => Kit;
  look: PrairieLook; trim: PrairieLook;
  inside: number; height: number; bay: number; gap: number; drop: number; base: number;
  range?: [number, number]; ends?: [boolean, boolean]; lean?: boolean;
}
const PRAIRIE_PAINT: PrairieLook = { layer: 'painted', tint: 0x7a8474, k: 1.35, wear: 0.12 };

function prairieRun(path: readonly (readonly number[])[], o: PrairieOpts) {
  const P: number[][] = [], S: number[] = [];
  for (const p of path) {
    const l = P[P.length - 1], d = l ? Math.hypot(p[0] - l[0], p[2] - l[2]) : 0;
    if (l && d < 0.03) continue;
    S.push(l ? S[S.length - 1] + d : 0); P.push([p[0], p[1], p[2]]);
  }
  const L = S[S.length - 1] ?? 0;
  if (P.length < 2 || L < 0.25) return;
  const dir = P.slice(1).map((p, i) => [(p[0] - P[i][0]) / (S[i + 1] - S[i]), (p[2] - P[i][2]) / (S[i + 1] - S[i])]);
  const corners = [0];
  const M = P.map((_, i) => {
    const a = dir[Math.max(0, i - 1)], b = dir[Math.min(dir.length - 1, i)];
    let mx = -(a[1] + b[1]), mz = a[0] + b[0];
    const l = Math.hypot(mx, mz) || 1;
    mx /= l; mz /= l;
    const k = Math.min(2, 1 / Math.max(0.3, mz * a[0] - mx * a[1]));
    if (i > 0 && i < P.length - 1 && a[0] * b[0] + a[1] * b[1] < 0.94) corners.push(S[i]);
    return [mx * k, mz * k];
  });
  corners.push(L);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const seg = (s: number) => { let i = 0; while (i < P.length - 2 && S[i + 1] <= s) i++; return i; };
  const at = (s: number) => {
    const i = seg(s), t = Math.max(0, Math.min(1, (s - S[i]) / (S[i + 1] - S[i])));
    return [mix(P[i][0], P[i + 1][0], t), mix(P[i][1], P[i + 1][1], t), mix(P[i][2], P[i + 1][2], t), mix(M[i][0], M[i + 1][0], t), mix(M[i][1], M[i + 1][1], t)];
  };
  const H = (s: number, off: number, h: number) => { const a = at(s); return [a[0] + a[3] * off, a[1] + h, a[2] + a[4] * off]; };
  const paint = (k: Kit, f: PrairieLook, m = 1) => k.paint(f.layer, f.tint, f.k * m, f.wear);
  const { q, mid, inside: ins } = o, close = q === 2 && !o.lean;
  const near = (s: number) => { const a = at(s); return q === 2 ? o.fine(a[0], a[2]) : mid; };

  const posts = [0];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1], b = corners[i], n = Math.max(1, Math.round((b - a) / o.bay));
    for (let j = 1; j <= n; j++) posts.push(mix(a, b, j / n));
  }
  const [r0, r1] = o.range ?? [0, L], mine = (s: number) => s >= r0 - 1e-6 && (s < r1 - 1e-6 || r1 >= L - 1e-6);
  const bays: number[] = [];
  for (let i = 0; i < posts.length - 1; i++) if (mine(posts[i])) bays.push(i);

  const top = o.height - 0.15, bot = o.base + 0.08, hoff = ins * 0.07;
  const box = (w: number, h0: number, h1: number, c = 0) => [[c - w, h0], [c + w, h0], [c + w, h1], [c - w, h1]];
  if (bays.length) {
    const a = posts[bays[0]], b = posts[bays[bays.length - 1] + 1], gap = q === 2 ? 0.8 : q ? 1.2 : 3, ss = [a];
    for (const s of S) if (s > a && s < b - gap * 0.5 && (s - ss[ss.length - 1] >= gap || corners.includes(s))) ss.push(s);
    ss.push(b);
    const line = (off: number, h = 0) => ss.map((s) => H(s, off, h));
    paint(mid, o.trim);
    if (q) mid.pipe(line(hoff, o.height - 0.028), 0.028, close ? 6 : 4, true);
    else mid.sweep(box(0.03, o.height - 0.06, o.height), line(hoff));
    paint(mid, o.look);
    if (q) for (const h of [top, bot]) mid.sweep(box(0.022, h, h + 0.03), line(0), { caps: true });
    else mid.sweep(box(0.02, bot, bot + 0.05), line(0));
  }

  const post = (k: Kit, s: number, off: number, h0: number, h1: number, l: number, w = l, sides = 4, cap = false) => {
    const a = at(s), ml = Math.hypot(a[3], a[4]) || 1, wx = a[3] / ml, wz = a[4] / ml, fx = wz, fz = -wx;
    const x = a[0] + a[3] * off, z = a[2] + a[4] * off, y = a[1];
    const C = (sides === 3 ? [[-0.5, -0.4], [0.5, -0.4], [0, 0.6]] : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]])
      .map(([i, j]) => [fx * i * l + wx * j * w, fz * i * l + wz * j * w]);
    const c = k.c;
    for (let i = 0; i < C.length; i++) {
      const p = C[i], e = C[(i + 1) % C.length], ex = e[0] - p[0], ez = e[1] - p[1], el = Math.hypot(ex, ez) || 1, v = k.n;
      const put = (r: number[], h: number, m: number, u: number) => {
        const id = k.v(x + r[0], y + h, z + r[1], ez / el, 0, -ex / el, h, u + s) * 4;
        for (let j = 0; j < 3; j++) k.col[id + j] = Math.min(255, c[j] * m);
      };
      put(p, h0, 0.8, 0); put(p, h1, 1.1, 0); put(e, h1, 1.1, el); put(e, h0, 0.8, el);
      k.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    }
    if (cap) k.poly(C.map((p) => [x + p[0], y + h1, z + p[1]]).reverse(), [0, 1, 0]);
  };

  posts.forEach((s, i) => {
    if (!mine(s) || (i === 0 && o.ends?.[0] === false) || (i === posts.length - 1 && o.ends?.[1] === false)) return;
    if (!q && i % 3) return;
    paint(mid, o.look);
    post(mid, s, 0, o.base - o.drop, top + 0.03, 0.06, 0.06, 4, true);
    if (!q) return;
    mid.tube(H(s, 0, top + 0.01), H(s, hoff, o.height - 0.03), 0.022, 4);
    if (q < 2) return;
    const k = paint(near(s), o.look, 0.85);
    if (o.drop > 0.05) {
      post(k, s, ins * 0.03, -o.drop, -0.03, 0.15, 0.02);
      if (close) for (const d of [-0.055, 0.055]) for (const h of [-o.drop + 0.05, -0.08]) {
        const a = at(s), p = H(s, ins * 0.018, h), ml = Math.hypot(a[3], a[4]) || 1, fx = a[4] / ml, fz = -a[3] / ml;
        paint(k, o.look, 1.5).block([p[0] + fx * d, p[1], p[2] + fz * d], [fx, 0, fz], [0, 1, 0], [a[3] / ml, 0, a[4] / ml], 0.01, 0.01, 0.008, 0, false);
      }
    } else post(k, s, 0, o.base - 0.01, o.base + 0.014, 0.15, 0.15, 4, true);
  });
  if (!q) return;
  const t = close ? 0.022 : 0.03, sides = close ? 4 : 3, lo = bot + 0.17, hi = top - 0.15;
  for (const i of bays) {
    const a = posts[i], len = posts[i + 1] - a, groups = Math.max(1, Math.round(len / (Math.max(0.08, o.gap) * 5.2)));
    const cells = groups * 5 + 1, u = (j: number) => a + (len * j) / cells;
    for (let g = 0; g < groups; g++) {
      const j0 = 1 + g * 5, j1 = j0 + 4, k = paint(near(u(j0 + 2)), o.look);
      post(paint(mid, o.look), u(j0), 0, bot + 0.02, top + 0.01, t * 1.2, t * 1.2, 3);
      if (q === 2) post(k, u(j1), 0, bot + 0.02, top + 0.01, t, t, sides);
      for (const h of [lo, hi]) k.sweep(box(0.014, h, h + 0.022), [H(u(j0), 0, 0), H(u(j1), 0, 0)]);
      post(mid, u(j0 + 2), 0, lo + 0.01, hi + 0.01, t * 1.2, t * 1.2, 3);
      if (close) for (const j of [1, 3]) post(k, u(j0 + j), 0, lo + 0.01, hi + 0.01, t, t, sides);
    }
  }
}

const SAGE = F(PRAIRIE_PAINT.layer, PRAIRIE_PAINT.tint, PRAIRIE_PAINT.k, PRAIRIE_PAINT.wear);

const GREEN = F('painted', 0x7d8c80, 1.3, 0.2), OXIDE = F('painted', 0x7a4434, 1.3, 0.45), GREYWOOD = F('tinted', 0xa9a89c, 1, 0.5);
const BUFF = F('tinted', 0xc9b48c, 1.02, 0.35), CREAM = F('tinted', 0xd9cfb8, 1.08, 0.25);

const BASE: Record<RailStyle, Look> = {
  prairie: { style: 'prairie', height: 1.07, bay: 1.8, finish: SAGE, trim: SAGE, masonry: LIME, kerb: 0, thick: 0.1, drop: 0.24, gap: 0.11, rows: 0, handrail: true, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'ledge' },
  picket: { style: 'picket', height: 1.07, bay: 2, finish: BLACK, trim: BLACK, masonry: LIME, kerb: 0, thick: 0.08, drop: 0, gap: 0.12, rows: 0, handrail: false, band: true, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'ashlar' },
  bars: { style: 'bars', height: 1.07, bay: 1.8, finish: STAINLESS, trim: STAINLESS, masonry: CAST, kerb: 0, thick: 0.1, drop: 0, gap: 0, rows: 5, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'cast' },
  pipe: { style: 'pipe', height: 1.07, bay: 2, finish: GALV, trim: GALV, masonry: CAST, kerb: 0, thick: 0.08, drop: 0, gap: 0, rows: 2, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'cast' },
  cable: { style: 'cable', height: 1.07, bay: 1.5, finish: STAINLESS, trim: F('steel', 0xc8c8c8, 1.2, 0.05), masonry: CAST, kerb: 0, thick: 0.08, drop: 0, gap: 0.09, rows: 0, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'cast' },
  timber: { style: 'timber', height: 1.07, bay: 2, finish: WOOD, trim: F('timber', 0xb4b2ae, 1.05, 0.5), masonry: CAST, kerb: 0, thick: 0.16, drop: 0.3, gap: 0.16, rows: 2, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'cast' },
  balustrade: { style: 'balustrade', height: 0.95, bay: 3.6, finish: LIME, trim: LIME_TOP, masonry: LIME, kerb: 0.16, thick: 0.3, drop: 0.15, gap: 0.3, rows: 0, handrail: false, band: false, arch: 0, piers: 1, pier: 0.46, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'ashlar' },
  parapet: { style: 'parapet', height: 0.9, bay: 5, finish: LIME, trim: LIME_TOP, masonry: LIME, kerb: 0, thick: 0.4, drop: 0.3, gap: 0, rows: 0, handrail: false, band: false, arch: 0, piers: 0, pier: 0.56, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'ledge' },
  truss: { style: 'truss', height: 1.3, bay: 1.6, finish: GREEN, trim: GREYWOOD, masonry: CAST, kerb: 0, thick: 0.16, drop: 0.15, gap: 0.12, rows: 2, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'pickets', bond: 'cast' },
  fence: { style: 'fence', height: 1.8, bay: 3, finish: GALV, trim: F('steel', 0x8e9290, 1.05, 0.3), masonry: CAST, kerb: 0, thick: 0.08, drop: 0.1, gap: 0.2, rows: 0, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'cast' },
  guardrail: { style: 'guardrail', height: 0.75, bay: 1.9, finish: F('painted', 0x4a4c4a, 1.1, 0.5), trim: F('timber', 0x6a625a, 0.9, 0.6), masonry: CAST, kerb: 0, thick: 0.3, drop: 0.2, gap: 0, rows: 0, handrail: false, band: false, arch: 0, piers: 0, pier: 0.5, pierHeight: 0, pierLamp: false, infill: 'boards', bond: 'cast' },
};

const PRESETS: Record<RailPreset, Partial<Look>> = {
  campus: { style: 'prairie' },
  black: { style: 'picket' },
  stonearch: { style: 'picket', arch: 0.4, bay: 4, band: true, gap: 0.12 },
  piers: { style: 'picket', piers: 3, bay: 2, pier: 0.55, kerb: 0.12 },
  modern: { style: 'bars' },
  dark: { style: 'bars', finish: BLACK, trim: BLACK, rows: 4 },
  utility: { style: 'pipe' },
  cable: { style: 'cable' },
  boardwalk: { style: 'timber' },
  crossbuck: { style: 'timber', infill: 'cross' },
  veranda: { style: 'balustrade' },
  ledge: { style: 'parapet', bond: 'ledge', thick: 0.5, height: 0.85 },
  parapet: { style: 'parapet', bond: 'ashlar' },
  ashlar: { style: 'parapet', bond: 'ashlar', piers: 1 },
  concrete: { style: 'parapet', bond: 'cast', finish: CAST, trim: F('concrete', 0xffffff, 1.22, 0.25), masonry: CAST, thick: 0.3, piers: 1 },
  truss: { style: 'truss' },
  xtruss: { style: 'truss', infill: 'cross', finish: OXIDE, trim: OXIDE, height: 1.1, bay: 1.3, rows: 0 },
  chainlink: { style: 'fence' },
  guardrail: { style: 'guardrail' },
  handrail: { style: 'pipe', finish: STAINLESS, trim: STAINLESS, height: 0.9, rows: 1 },
  rustpipe: { style: 'pipe', finish: F('steel', 0x6a4a3a, 1.2, 0.8), trim: F('steel', 0x6a4a3a, 1.2, 0.8) },
  trestle: { style: 'cable', finish: F('painted', 0x3c3a38, 1.3, 0.3), height: 1.1, gap: 0.1, band: true },
  scott: { style: 'picket', height: 1.15, kerb: 0.4, thick: 0.4, drop: 0.2, piers: 1000, pier: 0.8, pierHeight: 1.7, pierLamp: true, masonry: BUFF, bond: 'ledge', bay: 2.2 },
  basin: { style: 'picket', height: 1.1, gap: 0.11, bay: 2.6, piers: 4, pier: 0.8, pierHeight: 1.35, masonry: BUFF, bond: 'ledge', kerb: 0.2, thick: 0.35 },
  brick: { style: 'parapet', bond: 'brick', finish: F('brick', 0xffffff, 1, 0.35), masonry: F('brick', 0xffffff, 1, 0.35), thick: 0.36, piers: 1 },
};

export const RAIL_PRESETS = Object.keys(PRESETS) as RailPreset[];

function lookOf(o: RailOptions): Look {
  const pre = o.preset ? PRESETS[o.preset] ?? {} : {};
  const style = o.style ?? pre.style ?? 'picket';
  const L: Look = { ...BASE[style] ?? BASE.picket, ...pre };
  for (const key of Object.keys(L) as (keyof Look)[]) if (o[key] !== undefined) (L as unknown as Record<string, unknown>)[key] = o[key];
  if (o.color !== undefined) {
    const same = L.trim === L.finish;
    L.finish = { ...L.finish, tint: o.color };
    if (same && !o.trim) L.trim = L.finish;
  }
  if (o.finish && !o.trim && BASE[L.style].trim === BASE[L.style].finish && !pre.trim) L.trim = L.finish;
  if (o.finish && !o.masonry && (L.style === 'parapet' || L.style === 'balustrade')) L.masonry = L.finish;
  if (o.finish && !o.trim && !pre.trim && (L.style === 'parapet' || L.style === 'balustrade')) L.trim = { ...L.finish, k: (L.finish.k ?? 1) * 1.08 };
  L.height = clamp(L.height, 0.3, 3);
  L.bay = Math.max(0.6, L.bay);
  return L;
}


class Run {
  p: XZ[]; y: number[]; s: number[]; m: XZ[]; len: number;
  corners: number[];
  constructor(p: XZ[], y: number[]) {
    this.p = p; this.y = y; this.s = [0];
    for (let i = 1; i < p.length; i++) this.s.push(this.s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.len = this.s[p.length - 1];
    const d: XZ[] = [];
    for (let i = 0; i < p.length - 1; i++) { const l = this.s[i + 1] - this.s[i]; d.push([(p[i + 1][0] - p[i][0]) / l, (p[i + 1][1] - p[i][1]) / l]); }
    this.corners = [0];
    this.m = p.map((_, i) => {
      const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i)];
      let mx = -(a[1] + b[1]), mz = a[0] + b[0];
      const l = Math.hypot(mx, mz) || 1;
      mx /= l; mz /= l;
      const k = Math.min(2, 1 / Math.max(0.3, mx * -a[1] + mz * a[0]));
      if (i > 0 && i < p.length - 1 && a[0] * b[0] + a[1] * b[1] < 0.94) this.corners.push(this.s[i]);
      return [mx * k, mz * k] as XZ;
    });
    this.corners.push(this.len);
  }
  seg(s: number) {
    let lo = 0, hi = this.p.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.s[mid] <= s) lo = mid; else hi = mid - 1; }
    return lo;
  }
  at(s: number): [number, number, number, number] {
    const i = this.seg(s), a = this.p[i], b = this.p[i + 1], l = this.s[i + 1] - this.s[i], dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, t = s - this.s[i];
    return [a[0] + dx * t, a[1] + dz * t, dx, dz];
  }
  Y(s: number) { const i = this.seg(s); return lerp(this.y[i], this.y[i + 1], clamp((s - this.s[i]) / (this.s[i + 1] - this.s[i]), 0, 1)); }
  side(s: number): XZ {
    const i = this.seg(s), u = clamp((s - this.s[i]) / (this.s[i + 1] - this.s[i]), 0, 1), a = this.m[i], b = this.m[i + 1];
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  }
  P(s: number, o: number, y: number): V { const a = this.at(s), m = this.side(s); return [a[0] + m[0] * o, y, a[1] + m[1] * o]; }
  H(s: number, o: number, h: number): V { return this.P(s, o, this.Y(s) + h); }
  cuts(a: number, b: number, step = 1e9): number[] {
    const c = [a];
    for (let i = this.seg(a) + 1; i < this.s.length && this.s[i] < b - 0.02; i++) if (this.s[i] > a + 0.02) c.push(this.s[i]);
    c.push(b);
    if (step > 1e8) return c;
    const out = [a];
    for (let i = 1; i < c.length; i++) { const n = Math.max(1, Math.ceil((c[i] - c[i - 1]) / step - 1e-6)); for (let j = 1; j <= n; j++) out.push(lerp(c[i - 1], c[i], j / n)); }
    return out;
  }
}

function runOf(path: readonly ArrayLike<number>[], ground?: (x: number, z: number) => number): Run | null {
  const p: XZ[] = [], y: number[] = [];
  const push = (x: number, h: number, z: number) => {
    if (!Number.isFinite(x + h + z)) return;
    const l = p[p.length - 1];
    if (l && Math.hypot(l[0] - x, l[1] - z) < 0.03) return;
    p.push([x, z]); y.push(h);
  };
  for (let i = 0; i < path.length; i++) {
    const q = path[i];
    if (q.length >= 3) { push(q[0], q[1], q[2]); continue; }
    const g = ground ?? (() => 0);
    if (i > 0 && ground) {
      const r = path[i - 1], n = Math.ceil(Math.hypot(q[0] - r[0], q[1] - r[1]) / 1.5);
      for (let j = 1; j < n; j++) { const x = lerp(r[0], q[0], j / n), z = lerp(r[1], q[1], j / n); push(x, g(x, z), z); }
    }
    push(q[0], g(q[0], q[1]), q[1]);
  }
  if (p.length < 2) return null;
  const P: XZ[] = [p[0]], Y: number[] = [y[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = P[P.length - 1], b = p[i], c = p[i + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const off = Math.abs(((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / l);
    const t = Math.hypot(b[0] - a[0], b[1] - a[1]) / l, dy = Math.abs(y[i] - lerp(Y[Y.length - 1], y[i + 1], t));
    if (off > 0.01 || dy > 0.015) { P.push(b); Y.push(y[i]); }
  }
  P.push(p[p.length - 1]); Y.push(y[y.length - 1]);
  const r = new Run(P, Y);
  return r.len >= 0.25 ? r : null;
}

function baysOf(r: Run, bay: number): number[] {
  const out = [0];
  for (let i = 1; i < r.corners.length; i++) {
    const a = r.corners[i - 1], b = r.corners[i], n = Math.max(1, Math.round((b - a) / bay));
    for (let j = 1; j <= n; j++) out.push(lerp(a, b, j / n));
  }
  return out;
}


function paint(k: Kit, f: RailFinish, mul = 1) { return k.paint(f.layer, f.tint ?? 0xffffff, (f.k ?? 1) * mul, f.wear ?? 0.3); }

function vert(k: Kit, p: V, n: V, u: number, v: number, m: number) {
  const i = k.v(p[0], p[1], p[2], n[0], n[1], n[2], u, v), c = k.c, o = i * 4;
  k.col[o] = Math.min(255, c[0] * m); k.col[o + 1] = Math.min(255, c[1] * m); k.col[o + 2] = Math.min(255, c[2] * m);
  return i;
}

function quad(k: Kit, a: V, b: V, c: V, d: V, n: V, ka = 1, kb = ka, kc = ka, kd = kc, swap = false) {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-10) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * n[0] + ny * n[1] + nz * n[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const N = [nx, ny, nz];
  let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
  const tl = Math.hypot(tx, ty, tz) || 1;
  tx /= tl; ty /= tl; tz /= tl;
  const sx = ny * tz - nz * ty, sy = nz * tx - nx * tz, sz = nx * ty - ny * tx;
  const ks = [ka, kb, kc, kd], i = k.n;
  [a, b, c, d].forEach((p, j) => {
    const u = p[0] * tx + p[1] * ty + p[2] * tz, v = p[0] * sx + p[1] * sy + p[2] * sz;
    vert(k, p, N, swap ? v : u, swap ? u : v, ks[j]);
  });
  if (flip) k.idx.push(i, i + 3, i + 2, i, i + 2, i + 1); else k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

const UP: V = [0, 1, 0], DOWN: V = [0, -1, 0];

function rect(o0: number, o1: number, h0: number, h1: number, c = 0, lo = 0.8, hi = 1.08): number[][] {
  const a = Math.min(o0, o1), b = Math.max(o0, o1);
  c = Math.min(c, (b - a) / 3, (h1 - h0) / 3);
  if (c <= 0) return [[a, h0, lo], [b, h0, lo], [b, h1, hi], [a, h1, hi]];
  return [[a + c, h0, lo], [b - c, h0, lo], [b, h0 + c, lo], [b, h1 - c, hi], [b - c, h1, hi * 1.05], [a + c, h1, hi * 1.05], [a, h1 - c, hi], [a, h0 + c, lo]];
}
const circle = (o: number, h: number, r: number, n: number) => Array.from({ length: n }, (_, i) => { const t = ((i + 0.5) / n) * Math.PI * 2; return [o + Math.cos(t) * r, h + Math.sin(t) * r, 0.95 + 0.15 * Math.sin(t)]; });

class Pen {
  r: Run; t: Exclude<RailTarget, Kit> | null; one: Kit | null;
  q: number;
  big: Kit; mid: Kit; seed: number; L: Look; ins: number; lean: boolean;
  touched = new Set<Kit>();
  constructor(target: RailTarget, r: Run, L: Look, o: RailOptions) {
    this.r = r; this.L = L; this.ins = o.inside ?? 1; this.lean = !!o.lean;
    this.seed = o.seed ?? Math.round(r.p[0][0] * 7 + r.p[0][1] * 13);
    if ('idx' in target) { this.t = null; this.one = target; this.q = 2; this.big = this.mid = target; }
    else { this.t = target; this.one = null; this.q = target.lod ? 0 : target.near ? 2 : 1; this.big = target.big; this.mid = target.mid; }
    this.use(this.big); this.use(this.mid);
  }
  use(k: Kit) { if (!this.touched.has(k)) { this.touched.add(k); k.frame(0, 0, 0, 0); k.u0 = (this.seed % 31) * 0.71; k.v0 = 0; } return k; }
  fine(s: number): Kit | null { const a = this.r.at(s); return this.fineXZ(a[0], a[1]); }
  fineXZ(x: number, z: number): Kit | null {
    if (this.q < 2) return null;
    return this.one ?? this.use(this.t!.fine(x, z));
  }
  done() { for (const k of this.touched) { k.u0 = 0; k.v0 = 0; k.frame(0, 0, 0, 0); } }
  rnd(i: number, j = 0) { return hash2(i, j, this.seed); }

  sweep(k: Kit, ss: number[], sec: number[][], o: { caps?: boolean; smooth?: boolean; lift?: (s: number) => number; base?: (s: number) => number } = {}) {
    if (ss.length < 2 || ss[ss.length - 1] - ss[0] < 1e-3) return;
    const r = this.r, n = sec.length;
    let turn = 0;
    for (let i = 0; i < n; i++) { const p = sec[i], q = sec[(i + 1) % n]; turn += p[0] * q[1] - q[0] * p[1]; }
    const S = turn < 0 ? [...sec].reverse() : sec;
    const around = [0], E: number[][] = [];
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const p = S[i], q = S[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
      around.push(around[i] + l); E.push([dy / l, -dx / l]); cx += p[0] / n; cy += p[1] / n;
    }
    let prev = -1;
    const ends: V[][] = [];
    ss.forEach((s, j) => {
      const y0 = (o.base ? o.base(s) : r.Y(s)) + (o.lift ? o.lift(s) : 0);
      const W = S.map((q) => r.P(s, q[0], y0 + q[1]));
      if (j === 0 || j === ss.length - 1) ends.push(W);
      const m = r.side(s), ml = Math.hypot(m[0], m[1]) || 1, mx = m[0] / ml, mz = m[1] / ml, i0 = k.n;
      if (o.smooth) for (let i = 0; i <= n; i++) {
        const q = S[i % n], dx = q[0] - cx, dy = q[1] - cy, l = Math.hypot(dx, dy) || 1;
        vert(k, W[i % n], [(mx * dx) / l, dy / l, (mz * dx) / l], s, around[i], q[2] ?? 1);
      } else for (let i = 0; i < n; i++) {
        const N = [mx * E[i][0], E[i][1], mz * E[i][0]], a = S[i], b = S[(i + 1) % n];
        vert(k, W[i], N, s, around[i], a[2] ?? 1); vert(k, W[(i + 1) % n], N, s, around[i + 1], b[2] ?? 1);
      }
      if (prev >= 0) for (let i = 0; i < n; i++) {
        const e = o.smooth ? i : i * 2, a = prev + e, b = i0 + e;
        k.idx.push(a, b + 1, a + 1, a, b, b + 1);
      }
      prev = i0;
    });
    if (o.caps ?? this.q > 0) {
      const tris = capOf(S);
      ends.forEach((W, e) => {
        const a = r.at(e ? ss[ss.length - 1] : ss[0]), g = e ? 1 : -1, i0 = k.n;
        S.forEach((q, i) => vert(k, W[i], [a[2] * g, 0, a[3] * g], q[0], q[1], q[2] ?? 1));
        for (const [x, y, z] of tris) if (e) k.idx.push(i0 + x, i0 + z, i0 + y); else k.idx.push(i0 + x, i0 + y, i0 + z);
      });
    }
  }

  frame(s: number, o = 0) {
    const a = this.r.at(s), m = this.r.side(s), ml = Math.hypot(m[0], m[1]) || 1;
    const rx = m[0] / ml, rz = m[1] / ml;
    return { x: a[0] + m[0] * o, z: a[1] + m[1] * o, f: [rz, 0, -rx] as V, w: [rx, 0, rz] as V };
  }
  box(k: Kit, s: number, o: number, y0: number, y1: number, l: number, w: number, bev = 0, bottom = false) {
    if (y1 - y0 < 1e-4) return;
    const f = this.frame(s, o);
    k.block([f.x, (y0 + y1) / 2, f.z], f.w, UP, f.f, w / 2, (y1 - y0) / 2, l / 2, this.q === 2 ? bev : 0, bottom);
  }
  post(k: Kit, s: number, o: number, y0: number, y1: number, l: number, w: number, lo = 0.75, hi = 1.05, top = true, sides = 4) {
    if (y1 - y0 < 1e-4) return;
    const f = this.frame(s, o);
    const C: number[][] = sides === 3 ? [[-l / 2, -w / 2], [l / 2, -w / 2], [0, w / 2]] : [[-l / 2, -w / 2], [l / 2, -w / 2], [l / 2, w / 2], [-l / 2, w / 2]];
    const P = (c: number[], y: number): V => [f.x + f.f[0] * c[0] + f.w[0] * c[1], y, f.z + f.f[2] * c[0] + f.w[2] * c[1]];
    for (let i = 0; i < C.length; i++) {
      const a = C[i], b = C[(i + 1) % C.length], u = (a[0] + b[0]) / 2, v = (a[1] + b[1]) / 2;
      const n = [f.f[0] * u + f.w[0] * v, 0, f.f[2] * u + f.w[2] * v];
      quad(k, P(a, y0), P(b, y0), P(b, y1), P(a, y1), n, lo, lo, hi, hi, true);
    }
    if (top) { if (C.length === 4) quad(k, P(C[0], y1), P(C[1], y1), P(C[2], y1), P(C[3], y1), UP, hi); else k.tri(P(C[0], y1), P(C[1], y1), P(C[2], y1), UP); }
  }
  turn(k: Kit, s: number, o: number, y: number, prof: number[][], seg: number, lo = 0.8, hi = 1.05) {
    const f = this.frame(s, o), H = prof[prof.length - 1][1] || 1;
    const E = prof.slice(1).map((q, i) => { const dr = q[0] - prof[i][0], dy = q[1] - prof[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    const i0 = k.n;
    prof.forEach((q, i) => {
      const a = E[Math.max(0, i - 1)], b = E[Math.min(E.length - 1, i)], nr = a[0] + b[0], ny = a[1] + b[1], l = Math.hypot(nr, ny) || 1;
      const m = q[2] ?? lerp(lo, hi, q[1] / H);
      for (let j = 0; j <= seg; j++) {
        const t = ((j + 0.5) / seg) * Math.PI * 2, c = Math.cos(t), d = Math.sin(t), nx = f.f[0] * c + f.w[0] * d, nz = f.f[2] * c + f.w[2] * d;
        vert(k, [f.x + nx * q[0], y + q[1], f.z + nz * q[0]], [(nx * nr) / l, ny / l, (nz * nr) / l], t * 0.1, q[1], m);
      }
    });
    const p = (i: number) => [k.pos[i * 3] - f.x, k.pos[i * 3 + 2] - f.z];
    const A = p(i0), B = p(i0 + 1), flip = A[0] * B[1] - A[1] * B[0] > 0;
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < seg; j++) {
      const a = i0 + i * (seg + 1) + j, b = a + seg + 1;
      if (flip) k.idx.push(a, b, b + 1, a, b + 1, a + 1); else k.idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  bolt(k: Kit, p: V, n: V, r = 0.012) {
    const l = Math.hypot(n[0], n[2]), ax = l < 0.3 ? [1, 0, 0] : [n[2] / l, 0, -n[0] / l], ay = [n[1] * ax[2] - n[2] * ax[1], n[2] * ax[0] - n[0] * ax[2], n[0] * ax[1] - n[1] * ax[0]];
    const i0 = k.n;
    const add = (u: number, v: number, h: number, m: number) => {
      const dx = ax[0] * u + ay[0] * v, dy = ax[1] * u + ay[1] * v, dz = ax[2] * u + ay[2] * v, q = Math.hypot(dx + n[0] * 0.7, dy + n[1] * 0.7, dz + n[2] * 0.7);
      vert(k, [p[0] + dx * r + n[0] * h, p[1] + dy * r + n[1] * h, p[2] + dz * r + n[2] * h], [(dx + n[0] * 0.7) / q, (dy + n[1] * 0.7) / q, (dz + n[2] * 0.7) / q], u * r, v * r, m);
    };
    add(0, 0, r * 0.8, 1.8); add(0, -1.15, 0, 0.6); add(1, 0.6, 0, 1); add(-1, 0.6, 0, 1);
    k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3, i0, i0 + 3, i0 + 1);
  }
  plate(s: number, o: number, y: number, size: number, f: RailFinish) {
    const k = this.fine(s);
    if (!k) return;
    paint(k, f, 0.9);
    this.post(k, s, o, y - 0.01, y + 0.014, size, size, 0.7, 1);
    if (this.lean) return;
    const fr = this.frame(s, o), e = size * 0.36;
    paint(k, f, 1.3);
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.bolt(k, [fr.x + (fr.f[0] * i + fr.w[0] * j) * e, y + 0.014, fr.z + (fr.f[2] * i + fr.w[2] * j) * e], UP, 0.011);
  }
}


interface Job { pen: Pen; r: Run; L: Look; posts: number[]; a: number; b: number; endPost: [boolean, boolean]; glow: boolean }

const hasPost = (J: Job, i: number) => (i === 0 ? J.endPost[0] : i === J.posts.length - 1 ? J.endPost[1] : true);
const isPier = (J: Job, i: number) => J.L.piers > 0 && (i % J.L.piers === 0 || i === J.posts.length - 1);
const mine = (J: Job, s: number) => s >= J.a - 1e-6 && (s < J.b - 1e-6 || J.b >= J.r.len - 1e-6);
const eachPost = (J: Job, f: (s: number, i: number, y: number) => void) => J.posts.forEach((s, i) => { if (hasPost(J, i) && mine(J, s)) f(s, i, J.r.Y(s)); });
const eachBay = (J: Job, f: (a: number, b: number, i: number) => void) => { for (let i = 0; i < J.posts.length - 1; i++) if (mine(J, J.posts[i])) f(J.posts[i], J.posts[i + 1], i); };
function span(J: Job, step?: number): number[] {
  let a = -1, b = -1;
  eachBay(J, (s0, s1) => { if (a < 0) a = s0; b = s1; });
  if (a < 0) return [];
  const cs = J.r.cuts(a, b, step);
  if (J.pen.q === 2 || cs.length < 4) return cs;
  const gap = J.pen.q ? 1 : 3;
  return cs.filter((s, i) => i === 0 || i === cs.length - 1 || J.r.corners.includes(s) || Math.floor(s / gap) !== Math.floor(cs[i - 1] / gap));
}

function pier(J: Job, s: number, i: number, top: number) {
  const { pen, L, r } = J, y = r.Y(s), w = L.pier, k = pen.big;
  if (L.pierHeight > 0) top = L.pierHeight - 0.14;
  const foot = y - Math.max(L.drop, 0.15);
  const cap = L.style === 'balustrade' || L.style === 'parapet' ? L.trim : L.masonry === BUFF ? CREAM : LIME_TOP;
  paint(k, L.masonry, 0.97 + pen.rnd(i, 1) * 0.08);
  if (pen.q === 0) { pen.post(k, s, 0, foot, y + top + 0.1, w, w, 0.75, 1.05); return; }
  const coursed = L.bond === 'ledge' || (L.style === 'picket' && L.masonry === LIME);
  if (coursed && pen.q === 2) {
    const plinth = y + (L.pierHeight > 0 ? Math.max(0.3, L.kerb + 0.1) : 0.22);
    const ck = L.pierHeight > 0 && !pen.one ? pen.fine(s)! : k;
    if (ck !== k) pen.post(paint(k, F('stone', 0xffe2b8, 1.2, 0.4)), s, 0, foot, y + top, w - 0.03, w - 0.03, 0.8, 1, false);
    else pen.post(k, s, 0, foot, y + top, w - 0.03, w - 0.03, 0.55, 0.6, false);
    paint(k, cap, 0.95); pen.box(k, s, 0, foot, plinth, w + 0.06, w + 0.06, 0.015);
    const n = Math.max(2, Math.round((y + top - plinth) / 0.16));
    if (L.masonry === BUFF) {
      const f = pen.frame(s), h = w / 2 - 0.015;
      let y0 = plinth, c = 0;
      while (y0 < y + top - 0.04) {
        let ch = 0.1 + pen.rnd(i * 31 + c, 2) * 0.12;
        if (y + top - y0 - ch < 0.08) ch = y + top - y0;
        for (let side = 0; side < 4; side++) {
          const N = side < 2 ? f.f : f.w, T = side < 2 ? f.w : f.f, g = side % 2 ? -1 : 1, nx = N[0] * g, nz = N[2] * g;
          const P = (u: number, yy: number, e: number): V => [f.x + T[0] * u + nx * (h + e), yy, f.z + T[2] * u + nz * (h + e)];
          for (let u = -h, j = 0; u < h - 0.03; j++) {
            const key = i * 977 + c * 37 + side * 11 + j;
            let l = 0.22 + pen.rnd(key, 3) * 0.35;
            if (h - u - l < 0.15) l = h - u;
            const e = 0.012 + pen.rnd(key, 4) * 0.015, a = u + 0.005, b = u + l - 0.005, lo = y0 + 0.005, hi = y0 + ch - 0.005;
            const tone = pen.rnd(key, 5);
            paint(ck, tone < 0.25 ? F('tinted', 0xb39c74, 1.02, 0.35) : tone > 0.8 ? F('tinted', 0xd8c7a3, 1.02, 0.3) : BUFF, 0.92 + pen.rnd(key, 6) * 0.16);
            const I = [P(a + 0.015, lo + 0.015, e), P(b - 0.015, lo + 0.015, e), P(b - 0.015, hi - 0.015, e), P(a + 0.015, hi - 0.015, e)], O = [P(a, lo, -0.01), P(b, lo, -0.01), P(b, hi, -0.01), P(a, hi, -0.01)];
            quad(ck, I[0], I[1], I[2], I[3], [nx, 0, nz], 0.92, 0.92, 1.06, 1.06);
            const D: V[] = [DOWN, T, UP, [-T[0], 0, -T[2]]];
            for (let d = 0; d < 4; d++) { const d1 = (d + 1) % 4; quad(ck, O[d], O[d1], I[d1], I[d], [nx + D[d][0], D[d][1], nz + D[d][2]], 0.65, 0.65, 0.95, 0.95); }
            u += l;
          }
        }
        y0 += ch; c++;
      }
    } else for (let c = 0; c < n; c++) {
      const y0 = lerp(plinth, y + top, c / n), y1 = lerp(plinth, y + top, (c + 1) / n), e = (pen.rnd(i * 31 + c, 2) - 0.5) * 0.03;
      paint(ck, L.masonry, 0.86 + pen.rnd(i * 31 + c, 3) * 0.26);
      pen.post(ck, s, 0, y0 + 0.006, y1 - 0.006, w + e, w - e * 0.5, 0.85, 1.08);
    }
  } else {
    pen.post(k, s, 0, foot, y + top, w, w, 0.72, 1.02, false);
    paint(k, L.bond === 'brick' ? L.masonry : cap, 0.92); pen.box(k, s, 0, foot, y + 0.2, w + 0.06, w + 0.06, 0.015);
  }
  paint(k, cap);
  pen.box(k, s, 0, y + top, y + top + 0.1, w + 0.1, w + 0.1, 0.02, true);
  if (L.pierLamp) {
    const f = pen.frame(s), lk = pen.t ? pen.use(pen.t.flat) : pen.mid, h = y + Math.min(top - 0.3, 1.05);
    for (const [nx, nz] of [[f.f[0], f.f[2]], [-f.f[0], -f.f[2]], [f.w[0], f.w[2]], [-f.w[0], -f.w[2]]]) {
      const at = (e: number): V => [f.x + nx * (w / 2 + e), h, f.z + nz * (w / 2 + e)];
      paint(pen.mid, BLACK).tube(at(-0.02), at(0.035), 0.09, 8);
      lk.paint('lamp', 0xffd9a0, 1.2, 0).tube(at(0.02), at(0.05), 0.07, 8, 0.01);
    }
  }
  if (L.pierHeight > 0) { paint(k, cap, 1.05); pen.box(k, s, 0, y + top + 0.1, y + top + 0.16, w - 0.04, w - 0.04, 0.02); }
  else if (pen.q === 2 && L.style === 'picket') {
    const f = pen.frame(s), h = (w + 0.06) / 2, y0 = y + top + 0.1, tip: V = [f.x, y0 + 0.06, f.z];
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [f.x + (f.f[0] * u + f.w[0] * v) * h, y0, f.z + (f.f[2] * u + f.w[2] * v) * h]);
    for (let c = 0; c < 4; c++) k.tri(C[c], C[(c + 1) % 4], tip, UP);
  }
}

function kerb(J: Job, w: number) {
  const { pen, L } = J;
  if (L.kerb <= 0) return;
  if (L.masonry === BUFF) {
    const ss = span(J), hw = Math.max(w, L.thick) / 2, capH = Math.min(0.16, L.kerb * 0.6);
    paint(pen.big, F('stone', 0xffe2b8, 1.2, 0.4));
    pen.sweep(pen.big, ss, rect(-hw, hw, -Math.max(0.1, L.drop), L.kerb - capH, 0, 0.75, 1));
    if (pen.q === 2 && !pen.lean && L.kerb - capH > 0.12) {
      const J2: Job = { ...J, L: { ...L, finish: BUFF } };
      eachBay(J, (a, b, i) => { for (const d of [-1, 1]) courses(J2, a + (isPier(J, i) ? L.pier / 2 : 0), b - (isPier(J, i + 1) ? L.pier / 2 : 0), hw, d, 0, L.kerb - capH, true, d + 3); });
    }
    paint(pen.big, CREAM);
    pen.sweep(pen.big, ss, rect(-hw - 0.06, hw + 0.06, L.kerb - capH, L.kerb, pen.q === 2 ? 0.025 : 0, 0.72, 1.1));
    return;
  }
  paint(pen.big, L.masonry === LIME ? LIME_TOP : L.masonry, 0.95);
  pen.sweep(pen.big, span(J), rect(-w / 2, w / 2, -Math.max(0.1, L.drop), L.kerb, pen.q === 2 ? 0.02 : 0, 0.75, 1.05));
}

function glow(J: Job, ss: number[], o: number, h: number, lift?: (s: number) => number) {
  if (!J.glow || J.pen.q === 0) return;
  const k = J.pen.t ? J.pen.use(J.pen.t.flat) : J.pen.mid;
  k.paint('lamp', 0xffd9a0, 1.2, 0);
  J.pen.sweep(k, ss, rect(o - 0.012, o + 0.012, h - 0.012, h, 0, 1, 1), { caps: false, lift });
}

function thin(J: Job, s: number, i: number, every = 2): Kit | null {
  const pen = J.pen;
  if (pen.q === 0) return null;
  if (pen.q === 1) return i % 2 === 0 ? pen.mid : null;
  if (pen.lean) return i % 4 === 0 ? pen.mid : i % 2 === 0 ? pen.fine(s) : null;
  return i % every === 0 ? pen.mid : pen.fine(s);
}

function picket(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, k0 = L.kerb;
  const top = L.handrail ? H - 0.13 : H - 0.05, bot = k0 + 0.08;
  kerb(J, 0.3);
  const postTop = L.handrail ? H - 0.03 : H + 0.03;
  eachPost(J, (s, i, y) => {
    if (isPier(J, i)) { pier(J, s, i, H + 0.12); return; }
    if (q === 0 && i % 3) return;
    paint(pen.mid, L.finish);
    pen.post(pen.mid, s, 0, y + k0 - (k0 > 0 ? 0 : L.drop), y + postTop, 0.065, 0.065, 0.75, 1.1);
    if (q === 2 && !L.handrail) pen.post(paint(pen.mid, L.finish, 1.15), s, 0, y + postTop, y + postTop + 0.025, 0.085, 0.085, 0.8, 1.1);
    if (L.drop <= 0 || k0 > 0) pen.plate(s, 0, y + k0, 0.15, L.finish);
  });
  const liftOf = (a: number, b: number) => (L.arch > 0 ? (s: number) => {
    const t = Math.abs((s - a) / (b - a) - 0.5) * 2, u = clamp((0.85 - t) / 0.85, 0, 1);
    return L.arch * Math.sin(u * Math.PI * 0.5) ** 1.5;
  } : undefined);
  const rails = (ss: number[], lift?: (s: number) => number) => {
    if (ss.length < 2) return;
    const k = pen.mid, c = q === 2 ? 0.008 : 0;
    paint(k, L.finish, 1.05);
    if (L.handrail) {
      pen.sweep(k, ss, rect(-0.025, 0.025, top, top + 0.035, 0, 0.8, 1.1), { lift });
      paint(k, L.trim);
      if (q) pen.sweep(k, ss, circle(0, H - 0.025, 0.025, q === 2 ? 8 : 5), { smooth: true, lift }); else pen.sweep(k, ss, rect(-0.03, 0.03, H - 0.06, H), { lift });
      paint(k, L.finish);
    } else pen.sweep(k, ss, rect(-0.032, 0.032, top, H, c, 0.8, 1.15), { lift });
    glow(J, ss, pen.ins * 0.01, top, lift);
    if (!q) return;
    pen.sweep(k, ss, rect(-0.022, 0.022, bot, bot + 0.035, 0, 0.8, 1.1), { lift: lift && ((s) => lift(s) * 0.5) });
    if (L.band) pen.sweep(k, ss, rect(-0.02, 0.02, top - 0.16, top - 0.13, 0, 0.8, 1.1), { lift });
  };
  if (L.arch <= 0) rails(span(J));
  eachBay(J, (a, b) => {
    const lift = liftOf(a, b);
    if (lift) rails(r.cuts(a, b, q === 2 ? 0.3 : q ? 0.5 : 1), lift);
    if (!q) return;
    const n = Math.max(1, Math.round((b - a) / Math.max(0.06, L.gap))), t = q === 2 && !pen.lean ? 0.02 : 0.03;
    for (let i = 1; i < n; i++) {
      const s = lerp(a, b, i / n), k = thin(J, s, i);
      if (!k) continue;
      const y = r.Y(s), up = lift ? lift(s) : 0;
      paint(k, L.finish);
      pen.post(k, s, 0, y + up * 0.5 + bot + 0.02, y + up + top + 0.01, t, t, 0.8, 1.1, false, pen.lean || q === 1 ? 3 : 4);
    }
  });
}

const prairieLook = (f: RailFinish): PrairieLook => ({ layer: f.layer, tint: f.tint ?? 0xffffff, k: f.k ?? 1, wear: f.wear ?? 0.3 });

function prairie(J: Job) {
  const { pen, L, r } = J;
  kerb(J, 0.3);
  glow(J, span(J), pen.ins * 0.07, L.height - 0.056);
  prairieRun(r.p.map((p, i) => [p[0], r.y[i], p[1]]), {
    q: pen.q, mid: pen.mid, fine: (x, z) => pen.fineXZ(x, z) ?? pen.mid, look: prairieLook(L.finish), trim: prairieLook(L.trim),
    inside: pen.ins, height: L.height, bay: L.bay, gap: L.gap, drop: L.drop, base: L.kerb,
    range: [J.a, J.b], ends: J.endPost, lean: pen.lean,
  });
}

function bars(J: Job) {
  const { pen, L } = J, q = pen.q, H = L.height, k0 = L.kerb, ss = span(J), off = pen.ins * 0.055;
  kerb(J, 0.26);
  paint(pen.mid, L.trim);
  pen.sweep(pen.mid, ss, rect(-0.05, 0.05, H - 0.04, H, q === 2 ? 0.01 : 0, 0.8, 1.15));
  glow(J, ss, pen.ins * 0.02, H - 0.04);
  paint(pen.mid, L.finish);
  const rows = Math.max(1, Math.round(L.rows)), hs = Array.from({ length: rows }, (_, i) => lerp(k0 + 0.14, H - 0.2, rows === 1 ? 0.5 : i / (rows - 1)));
  hs.forEach((h, i) => {
    if (!q && i % 2) return;
    const t = q ? 0.045 : 0.07;
    pen.sweep(pen.mid, ss, rect(off - 0.008, off + 0.008, h, h + t, 0, 0.85, 1.15));
  });
  eachPost(J, (s, i, y) => {
    if (isPier(J, i)) { pier(J, s, i, H + 0.1); return; }
    if (!q && i % 3) return;
    paint(pen.mid, L.finish, 0.95);
    pen.post(pen.mid, s, 0, y + k0 - L.drop, y + H - 0.03, 0.04, 0.095, 0.75, 1.1, false);
    if (L.drop <= 0) pen.plate(s, 0, y + k0, 0.16, L.finish);
    const k = pen.lean ? null : pen.fine(s);
    if (k) {
      paint(k, L.finish, 1.3);
      const f = pen.frame(s, off + pen.ins * 0.008), n = [f.w[0] * pen.ins, 0, f.w[2] * pen.ins];
      for (const h of hs) pen.bolt(k, [f.x, y + h + 0.022, f.z], n, 0.01);
    }
  });
}

function pipe(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, R = 0.024, k0 = L.kerb, seg = q === 2 ? 8 : 5;
  kerb(J, 0.26);
  const ss = span(J);
  if (ss.length < 2) return;
  const rows = Math.max(1, Math.round(L.rows)), top = H - R;
  const hs = Array.from({ length: rows }, (_, i) => lerp(top, k0 + 0.12, i / rows));
  const a = ss[0], b = ss[ss.length - 1], bend = 0.1;
  const bendA = q > 0 && a < 1e-6 && J.endPost[0] && !isPier(J, 0) && r.len > 1, bendB = q > 0 && b > r.len - 1e-6 && J.endPost[1] && !isPier(J, J.posts.length - 1) && r.len > 1;
  paint(pen.mid, L.finish);
  hs.forEach((h, i) => {
    if (!q) { pen.sweep(pen.mid, ss, rect(-0.03, 0.03, h - 0.03, h + 0.03)); return; }
    const path: V[] = [];
    const elbow = (s: number, g: number) => [0, 1, 2, 3].map((j) => { const t = (j / 3) * Math.PI * 0.5; return r.H(s + g * bend * (1 - Math.cos(t)), 0, h - bend * (1 - Math.sin(t))); });
    if (i === 0 && bendA) path.push(r.H(a, 0, k0 - L.drop), ...elbow(a, 1));
    for (const s of r.cuts(i === 0 && bendA ? a + bend + 0.02 : a, i === 0 && bendB ? b - bend - 0.02 : b)) path.push(r.H(s, 0, h));
    if (i === 0 && bendB) path.push(...elbow(b, -1).reverse(), r.H(b, 0, k0 - L.drop));
    paint(pen.mid, i ? L.finish : L.trim);
    pen.mid.pipe(path, i ? R * 0.85 : R, seg, true);
  });
  glow(J, ss, 0, top - R);
  eachPost(J, (s, i, y) => {
    if (isPier(J, i)) { pier(J, s, i, H + 0.1); return; }
    if (L.drop <= 0 && q === 2) { const k = pen.fine(s)!; paint(k, L.finish, 0.9); pen.turn(k, s, 0, y + k0 - 0.01, [[0.07, 0], [0.07, 0.025], [0.03, 0.035]], 8); }
    if ((i === 0 && bendA) || (i === J.posts.length - 1 && bendB)) return;
    if (!q && i % 3) return;
    paint(pen.mid, L.finish);
    if (!q) { pen.post(pen.mid, s, 0, y + k0, y + top, 0.06, 0.06, 0.8, 1, false); return; }
    pen.turn(pen.mid, s, 0, y + k0 - L.drop, [[R, 0], [R, top - k0 + L.drop]], seg);
    const k = pen.lean ? null : pen.fine(s);
    if (k) { paint(k, L.finish, 1.1); for (const h of hs) pen.turn(k, s, 0, y + h - 0.05, [[R * 1.35, 0], [R * 1.35, 0.1]], seg); }
  });
}

function cable(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, k0 = L.kerb, ss = span(J);
  kerb(J, 0.26);
  if (L.band) { paint(pen.mid, WOOD, 1.05); pen.sweep(pen.mid, ss, rect(-0.07, 0.07, H - 0.05, H, q === 2 ? 0.01 : 0, 0.75, 1.1)); }
  else { paint(pen.mid, L.finish, 1.05); pen.sweep(pen.mid, ss, rect(-0.04, 0.04, H - 0.04, H, q === 2 ? 0.01 : 0, 0.8, 1.15)); }
  glow(J, ss, 0, H - 0.04);
  eachPost(J, (s, i, y) => {
    if (isPier(J, i)) { pier(J, s, i, H + 0.1); return; }
    if (!q && i % 3) return;
    const end = i === 0 || i === J.posts.length - 1;
    paint(pen.mid, L.finish);
    pen.post(pen.mid, s, 0, y + k0 - L.drop, y + H - 0.03, end ? 0.06 : 0.025, end ? 0.07 : 0.06, 0.75, 1.1, false);
    if (L.drop <= 0) pen.plate(s, 0, y + k0, 0.14, L.finish);
  });
  if (!q) return;
  const n = Math.max(2, Math.floor((H - k0 - 0.1) / Math.max(0.05, L.gap)));
  eachBay(J, (a, b, bi) => {
    const cs = r.cuts(a, b);
    for (let i = 1; i <= n; i++) {
      const k = thin(J, (a + b) / 2, i, 3);
      if (!k) continue;
      paint(k, L.trim);
      const h = k0 + 0.02 + i * ((H - k0 - 0.06) / (n + 1)), t = q === 2 ? 0.005 : 0.01;
      for (let j = 1; j < cs.length; j++) {
        const p0 = r.H(cs[j - 1], 0, h), p1 = r.H(cs[j], 0, h), f = pen.frame(cs[j - 1]);
        const lo = (p: V, d: number): V => [p[0], p[1] + d, p[2]], sd = (p: V, d: number): V => [p[0] + f.w[0] * d, p[1], p[2] + f.w[2] * d];
        quad(k, lo(p0, -t), lo(p1, -t), lo(p1, t), lo(p0, t), f.w, 0.9, 0.9, 1.2, 1.2);
        quad(k, lo(p0, -t), lo(p1, -t), lo(p1, t), lo(p0, t), [-f.w[0], 0, -f.w[2]], 0.9, 0.9, 1.2, 1.2);
        if (q === 2) quad(k, sd(p0, -t), sd(p1, -t), sd(p1, t), sd(p0, t), UP, 1.3);
      }
      const fk = pen.lean ? null : pen.fine(a);
      if (fk && (bi === 0 || bi === J.posts.length - 2)) {
        const s0 = bi === 0 ? a + 0.03 : b - 0.15;
        paint(fk, L.finish, 1.2);
        pen.sweep(fk, [s0, s0 + 0.12], rect(-0.01, 0.01, h - 0.01, h + 0.01), { caps: false });
      }
    }
  });
}

function timber(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, k0 = L.kerb, ins = pen.ins, ss = span(J);
  kerb(J, 0.26);
  const tone = (i: number, j: number) => 0.85 + pen.rnd(i, j) * 0.3;
  const grain = (k: Kit, i: number) => { k.u0 = pen.rnd(i, 7) * 9; k.v0 = pen.rnd(i, 8) * 9; };
  const c = q === 2 ? 0.01 : 0;
  paint(pen.mid, L.trim);
  if (!q) pen.sweep(pen.mid, ss, rect(-0.08, 0.08, H - 0.06, H));
  const off = ins * 0.09, rows = Math.max(1, Math.round(L.rows));
  const hs = Array.from({ length: rows }, (_, i) => lerp(k0 + 0.3, H - 0.3, rows === 1 ? 0.5 : i / (rows - 1)));
  if (!q) { paint(pen.mid, L.finish); pen.sweep(pen.mid, ss, rect(off - 0.02, off + 0.02, H * 0.5, H * 0.5 + 0.16)); }
  eachBay(J, (a, b, i) => {
    if (!q) return;
    const k = pen.mid, cs = r.cuts(a + 0.004, b - 0.004);
    grain(k, i); paint(k, L.trim, tone(i, 1));
    pen.sweep(k, cs, rect(-0.075, 0.075, H - 0.045, H, c, 0.75, 1.1));
    grain(k, i + 100); paint(k, L.finish, tone(i, 2));
    const board = (h: number, d = 0.14, o = off) => pen.sweep(k, cs, rect(o - 0.02, o + 0.02, h, h + d, c * 0.6, 0.75, 1.05));
    switch (L.infill) {
      case 'boards': for (const h of hs) board(h); break;
      case 'cross': case 'pickets': {
        const lo = k0 + 0.12, hi = H - 0.2;
        board(lo, 0.1, 0); board(hi, 0.1, 0);
        if (L.infill === 'cross') {
          const a0 = a + 0.08, b0 = b - 0.08;
          k.strut(r.H(a0, -0.022, lo + 0.08), r.H(b0, -0.022, hi + 0.02), 0.04, 0.09);
          k.strut(r.H(a0, 0.022, hi + 0.02), r.H(b0, 0.022, lo + 0.08), 0.04, 0.09);
        } else {
          const n = Math.max(1, Math.round((b - a) / Math.max(0.08, L.gap)));
          for (let j = 1; j < n; j++) {
            const s = lerp(a, b, j / n), kk = thin(J, s, j, 2);
            if (!kk) continue;
            grain(kk, i * 50 + j); paint(kk, L.finish, tone(i * 50 + j, 3));
            pen.post(kk, s, ins * 0.035, r.Y(s) + lo, r.Y(s) + hi + 0.1, 0.07, 0.03, 0.75, 1.05, false);
          }
        }
        break;
      }
      default: { const never: never = L.infill; void never; }
    }
  });
  glow(J, ss, ins * 0.05, H - 0.045);
  eachPost(J, (s, i, y) => {
    if (isPier(J, i)) { pier(J, s, i, H + 0.1); return; }
    if (!q && i % 3) return;
    grain(pen.mid, i + 500); paint(pen.mid, L.finish, tone(i, 4));
    pen.post(pen.mid, s, 0, y + k0 - L.drop, y + H - 0.04, 0.14, 0.14);
    const k = pen.fine(s);
    if (k && L.infill === 'boards') {
      paint(k, IRON);
      const f = pen.frame(s, off + ins * 0.02), n = [f.w[0] * ins, 0, f.w[2] * ins];
      for (const h of hs) for (const d of [0.04, 0.1]) pen.bolt(k, [f.x, y + h + d, f.z], n, 0.013);
    }
  });
}

const VASE = [[0.075, -0.02, 0.7], [0.062, 0.08, 0.8], [0.1, 0.3, 1.02], [0.094, 0.44, 1.05], [0.05, 0.74, 0.95], [0.05, 0.86, 0.85], [0.072, 0.93, 0.9], [0.07, 1.02, 0.7]];
const VASE_LO = [[0.07, 0, 0.7], [0.1, 0.35, 1.05], [0.05, 0.8, 0.9], [0.07, 1, 0.75]];

function balustrade(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, T = L.thick, k0 = Math.max(0.08, L.kerb), ss = span(J);
  const capH = 0.16, under = H - capH, k = pen.big;
  paint(k, L.finish, 0.95);
  pen.sweep(k, ss, rect(-T / 2, T / 2, -L.drop, k0, q === 2 ? 0.025 : 0, 0.7, 1.02));
  paint(k, L.trim);
  const w = T / 2;
  pen.sweep(k, ss, q === 2
    ? [[-w + 0.04, under, 0.7], [w - 0.04, under, 0.7], [w - 0.04, under + 0.04, 0.8], [w + 0.03, under + 0.06, 0.95], [w + 0.03, H - 0.025, 1.05], [w, H, 1.12], [-w, H, 1.12], [-w - 0.03, H - 0.025, 1.05], [-w - 0.03, under + 0.06, 0.95], [-w + 0.04, under + 0.04, 0.8]]
    : rect(-w - 0.02, w + 0.02, under, H, 0, 0.75, 1.1));
  glow(J, ss, pen.ins * (w - 0.02), under + 0.05);
  const pw = L.pier;
  eachPost(J, (s, i) => { if (isPier(J, i)) pier(J, s, i, H - 0.06); });
  const clear = under - k0, sc = clamp(T / 0.3, 0.7, 1.4);
  const prof = (P: number[][]) => P.map(([rr, h, m]) => [rr * sc, h * clear, m]);
  const hiP = prof(VASE), loP = prof(VASE_LO), coreP = prof([[0.06, 0, 0.7], [0.085, 0.38, 1.05], [0.04, 0.8, 0.9], [0.06, 1, 0.75]]);
  eachBay(J, (a, b, i) => {
    const a0 = a + (isPier(J, i) ? pw / 2 : 0), b0 = b - (isPier(J, i + 1) ? pw / 2 : 0), len = b0 - a0;
    if (len < 0.2) return;
    const n = Math.max(1, Math.round(len / Math.max(0.2, L.gap)));
    if (!q) {
      paint(pen.mid, L.finish, 0.9);
      for (let j = 0; j < n; j += 2) { const s = lerp(a0, b0, (j + 0.5) / n), y = r.Y(s); pen.post(pen.mid, s, 0, y + k0, y + under, 0.2 * sc, 0.14 * sc, 0.75, 1, false); }
      return;
    }
    for (let j = 0; j < n; j++) {
      const s = lerp(a0, b0, (j + 0.5) / n), y = r.Y(s), t = 0.93 + pen.rnd(i * 40 + j, 5) * 0.12;
      paint(pen.mid, L.finish, t);
      if (q === 2 && !pen.lean) {
        if (!pen.one) pen.turn(pen.mid, s, 0, y + k0, coreP, 4);
        const fk = paint(pen.fine(s)!, L.finish, t);
        pen.turn(fk, s, 0, y + k0 + 0.05, hiP.map(([rr, h, m]) => [rr, h * ((clear - 0.1) / clear), m]), 8);
        pen.post(fk, s, 0, y + k0 - 0.02, y + k0 + 0.05, 0.17 * sc, 0.17 * sc, 0.75, 1);
        pen.post(fk, s, 0, y + under - 0.05, y + under + 0.02, 0.16 * sc, 0.16 * sc, 0.7, 0.8, false);
      } else pen.turn(pen.mid, s, 0, y + k0, loP, q === 2 ? 6 : 4);
    }
  });
}

function courses(J: Job, a: number, b: number, face: number, d: number, lo: number, hi: number, ledge: boolean, salt: number, r = J.r) {
  const { pen, L } = J;
  const m = r.at((a + b) / 2), k = pen.fineXZ(m[0], m[1]);
  if (!k) return;
  let h = lo, row = 0;
  const id = Math.round(a * 10) + salt;
  while (h < hi - 0.04) {
    let ch = ledge ? 0.07 + pen.rnd(id + row, 11) * 0.09 : 0.26;
    if (hi - (h + ch) < (ledge ? 0.06 : 0.15)) ch = hi - h;
    let s = a, j = 0;
    while (s < b - 0.05) {
      const key = id * 13 + row * 101 + j;
      let l = ledge ? 0.3 + pen.rnd(key, 12) * 0.6 : j === 0 && row % 2 ? 0.35 : 0.7;
      if (b - (s + l) < 0.25) l = b - s;
      const g = ledge ? 0.012 : 0.008, s0 = s + g, s1 = s + l - g, h0 = h + g, h1 = h + ch - g;
      if (h1 - h0 < 0.03) { s += l; j++; continue; }
      const out = face + (ledge ? 0.015 + pen.rnd(key, 13) * 0.05 : 0.012), bev = Math.min(ledge ? 0.02 : 0.012, (h1 - h0) / 3, (s1 - s0) / 4);
      const t = ledge ? 0.8 + pen.rnd(key, 14) * 0.36 : 0.93 + pen.rnd(key, 14) * 0.14;
      paint(k, L.finish, t * lerp(0.82, 1.05, clamp(h / Math.max(hi, 0.1), 0, 1)));
      k.u0 = pen.rnd(key, 15) * 5; k.v0 = pen.rnd(key, 16) * 5;
      const o1 = d * out, o0 = d * (face - 0.01), at = r.at((s0 + s1) / 2), f = { f: [at[2], 0, at[3]] }, N = [-at[3] * d, 0, at[2] * d];
      const I = [r.H(s0 + bev, o1, h0 + bev), r.H(s1 - bev, o1, h0 + bev), r.H(s1 - bev, o1, h1 - bev), r.H(s0 + bev, o1, h1 - bev)];
      const O = [r.H(s0, o0, h0), r.H(s1, o0, h0), r.H(s1, o0, h1), r.H(s0, o0, h1)];
      quad(k, I[0], I[1], I[2], I[3], N, 0.92, 0.92, 1.05, 1.05);
      const dirs: V[] = [DOWN, f.f, UP, [-f.f[0], 0, -f.f[2]]];
      for (let e = 0; e < 4; e++) {
        const e1 = (e + 1) % 4, n = [N[0] + dirs[e][0], dirs[e][1], N[2] + dirs[e][2]], m = e === 2 ? 1.1 : 0.8;
        quad(k, O[e], O[e1], I[e1], I[e], n, 0.6, 0.6, m, m);
      }
      s += l; j++;
    }
    h += ch; row++;
  }
}

function parapet(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, w = L.thick / 2, k = pen.big;
  const ledge = L.bond === 'ledge', capH = ledge ? 0.14 : 0.12, body = H - capH, over = L.bond === 'cast' ? 0.03 : 0.05;
  const relief = q === 2 && !pen.lean && (ledge || L.bond === 'ashlar');
  const ss = span(J);
  if (ss.length < 2) return;
  const core = relief && !ledge ? w - 0.012 : w;
  paint(k, ledge && L.finish.layer === 'tinted' ? F('stone', 0xf2e6cc, 1.12, L.finish.wear ?? 0.4) : L.finish, relief && !ledge ? 0.92 : 1);
  pen.sweep(k, ss, rect(-core, core, -L.drop, body, 0, 0.7, 1.02));
  if (relief && ledge) {
    const fk = paint(pen.fine(ss[0])!, L.finish, 0.5);
    pen.sweep(fk, ss, rect(-core - 0.006, core + 0.006, -L.drop, body - 0.005, 0, 0.8, 1), { caps: false });
  }
  paint(k, L.trim);
  const cw = w + over;
  if (ledge && q === 2) {
    paint(k, L.trim, 0.55);
    pen.sweep(k, ss, rect(-w + 0.02, w - 0.02, body, H - 0.03), { caps: false });
    eachBay(J, (a, b, i) => {
      const n = Math.max(1, Math.round((b - a) / 1.1));
      for (let j = 0; j < n; j++) {
        const s0 = lerp(a, b, j / n) + 0.008, s1 = lerp(a, b, (j + 1) / n) - 0.008, e = (pen.rnd(i * 20 + j, 21) - 0.5) * 0.04;
        paint(k, L.trim, 0.88 + pen.rnd(i * 20 + j, 22) * 0.22);
        k.u0 = pen.rnd(i * 20 + j, 23) * 6;
        pen.sweep(k, r.cuts(s0, s1), rect(-cw - e, cw + e, body, H + e * 0.2, 0.02, 0.72, 1.1));
      }
    });
  } else pen.sweep(k, ss, rect(-cw, cw, body, H, q === 2 ? 0.025 : 0, 0.72, 1.1));
  glow(J, ss, pen.ins * (w + over / 2), body);
  eachPost(J, (s, i) => { if (isPier(J, i)) pier(J, s, i, H - 0.02); });
  if (q < 2) return;
  if (relief) for (const e of [0, 1]) {
    const i = e ? J.posts.length - 1 : 0, s = J.posts[i];
    if (!hasPost(J, i) || isPier(J, i) || (e ? J.b < r.len - 1e-6 : J.a > 1e-6)) continue;
    const p0 = r.P(s, -core, 0), p1 = r.P(s, core, 0), y = r.Y(s), end = new Run([[p0[0], p0[2]], [p1[0], p1[2]]], [y, y]);
    courses(J, 0, end.len, 0, e ? -1 : 1, -0.02, body, ledge, 9 + e, end);
  }
  eachBay(J, (a, b, i) => {
    const a0 = a + (isPier(J, i) ? L.pier / 2 : 0), b0 = b - (isPier(J, i + 1) ? L.pier / 2 : 0);
    if (b0 - a0 < 0.3) return;
    for (const d of [-1, 1]) {
      if (relief) {
        const cs = [a0, ...r.corners.filter((x) => x > a0 + 0.2 && x < b0 - 0.2), b0];
        for (let j = 1; j < cs.length; j++) courses(J, cs[j - 1], cs[j], core, d, d === pen.ins ? -0.02 : -Math.min(L.drop, 0.3), body, ledge, d + 5);
      } else if (L.bond === 'cast' && b0 - a0 > 1.2 && body > 0.5) {
        const fk = pen.fine(a0)!, f = pen.frame((a0 + b0) / 2), N = [f.w[0] * d, 0, f.w[2] * d];
        const u0 = a0 + 0.2, u1 = b0 - 0.2, v0 = 0.15, v1 = body - 0.12, o = d * (w + 0.025);
        paint(fk, L.finish, 1.02);
        for (const [x0, x1, y0, y1] of [[u0, u1, v0, v0 + 0.08], [u0, u1, v1 - 0.08, v1], [u0, u0 + 0.08, v0 + 0.08, v1 - 0.08], [u1 - 0.08, u1, v0 + 0.08, v1 - 0.08]])
          pen.sweep(fk, r.cuts(x0, x1), rect(d * (w - 0.01), o, y0, y1, 0, 0.8, 1.1));
        paint(fk, L.finish, 0.86);
        const cs = r.cuts(u0 + 0.08, u1 - 0.08, 1);
        for (let j = 1; j < cs.length; j++) {
          const m = (s: number) => 0.9 + 0.2 * noise(s * 0.8, d, pen.seed);
          quad(fk, r.H(cs[j - 1], d * (w + 0.004), v0 + 0.08), r.H(cs[j], d * (w + 0.004), v0 + 0.08), r.H(cs[j], d * (w + 0.004), v1 - 0.08), r.H(cs[j - 1], d * (w + 0.004), v1 - 0.08), N, m(cs[j - 1]), m(cs[j]), m(cs[j]) * 0.85, m(cs[j - 1]) * 0.85);
        }
      }
    }
  });
}

function truss(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, k0 = L.kerb, ins = pen.ins, ss = span(J), k = pen.mid, X = L.infill === 'cross';
  const ch = X ? 0.08 : 0.11, cw = ch / 2, top = H - ch, bot = k0 - 0.04, c = q === 2 ? 0.012 : 0;
  kerb(J, 0.3);
  paint(k, L.finish, 1.05);
  pen.sweep(k, ss, rect(-cw, cw, top, H, c, 0.75, 1.15));
  pen.sweep(k, ss, rect(-cw, cw, bot, bot + ch, c, 0.75, 1.1));
  glow(J, ss, ins * 0.03, top);
  const lo = bot + ch / 2, hi = top + ch / 2;
  eachPost(J, (s, i, y) => {
    paint(k, L.finish);
    const end = i === 0 || i === J.posts.length - 1;
    if (!q && !end) return;
    pen.post(k, s, 0, y + k0 - L.drop, y + top + 0.01, end ? ch : ch * 0.7, end ? ch : ch * 0.7, 0.75, 1.05, false);
    const fk = pen.lean ? null : pen.fine(s);
    if (fk) {
      paint(fk, L.finish, 0.9);
      for (const h of [lo + 0.06, hi - 0.06]) pen.post(fk, s, -ins * (cw + 0.004), y + h - 0.09, y + h + 0.09, 0.2, 0.01, 0.8, 1.05, false);
    }
  });
  eachBay(J, (a, b, i) => {
    paint(k, L.finish, 0.95);
    const m = ch * 0.65, up = (a + b) / 2 < r.len / 2;
    if (!q) {
      const f = pen.frame(a).w, A = r.H(a, 0, lo), Bq = r.H(a, 0, lo + 0.12), C = r.H(b, 0, hi), D = r.H(b, 0, hi - 0.12);
      for (const g of [1, -1]) quad(k, A, D, C, Bq, [f[0] * g, 0, f[2] * g]);
      return;
    }
    if (X) {
      k.strut(r.H(a, -0.012, lo), r.H(b, -0.012, hi), m * 0.6, m);
      k.strut(r.H(a, 0.012, hi), r.H(b, 0.012, lo), m * 0.6, m);
    } else k.strut(r.H(a, 0, up ? lo : hi), r.H(b, 0, up ? hi : lo), m, m);
    if (!q) return;
    if (L.rows > 0) {
      const o = ins * (cw + 0.05), h = k0 + (H - k0) * 0.48;
      k.u0 = pen.rnd(i, 7) * 9;
      paint(k, L.trim, 0.88 + pen.rnd(i, 2) * 0.22);
      pen.sweep(k, r.cuts(a + 0.004, b - 0.004), rect(o - 0.022, o + 0.022, h, h + 0.22, c * 0.6, 0.75, 1.08));
      if (L.rows > 1) pen.sweep(k, r.cuts(a + 0.004, b - 0.004), rect(o - 0.022, o + 0.022, k0 + 0.1, k0 + 0.24, c * 0.6, 0.7, 1));
      const fk = pen.lean ? null : pen.fine(a);
      if (fk) { const f = pen.frame(a + 0.1, o + ins * 0.022); paint(fk, IRON); for (const d of [0.05, 0.13]) pen.bolt(fk, [f.x, r.Y(a) + h + d, f.z], [f.w[0] * ins, 0, f.w[2] * ins], 0.014); }
    }
    if (X) return;
    const n = Math.max(1, Math.round((b - a) / Math.max(0.06, L.gap))), o = ins * (cw + 0.012);
    for (let j = 0; j < n; j++) {
      const s = lerp(a, b, (j + 0.5) / n), kk = thin(J, s, j, 3);
      if (kk) pen.post(paint(kk, L.finish), s, o, r.Y(s) + lo, r.Y(s) + hi, 0.025, 0.02, 0.8, 1.1, false, q === 2 && !pen.lean ? 4 : 3);
    }
  });
}

function fence(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, k0 = L.kerb, ss = span(J), seg = q === 2 ? 6 : 4;
  kerb(J, 0.26);
  if (ss.length < 2) return;
  paint(pen.mid, L.finish);
  if (q) pen.mid.pipe(ss.map((s) => r.H(s, 0, H - 0.04)), 0.022, seg, true); else pen.sweep(pen.mid, ss, rect(-0.03, 0.03, H - 0.07, H));
  if (q) pen.sweep(pen.mid, ss, rect(-0.006, 0.006, k0 + 0.05, k0 + 0.062), { caps: false });
  eachPost(J, (s, i, y) => {
    const end = i === 0 || i === J.posts.length - 1 || r.corners.includes(s), R = end ? 0.04 : 0.03;
    paint(pen.mid, L.finish);
    if (!q) { if (i % 2 === 0) pen.post(pen.mid, s, 0, y + k0, y + H, 0.07, 0.07, 0.8, 1, false); return; }
    pen.turn(pen.mid, s, 0, y + k0 - L.drop, [[R, 0], [R, H - k0 + L.drop], [R * 1.3, H - k0 + L.drop], [0.005, H - k0 + L.drop + 0.04]], seg);
  });
  if (!q) return;
  const pitch = Math.max(0.1, L.gap) * (q === 2 && !pen.lean ? 1 : 2), t = q === 2 && !pen.lean ? 0.008 : 0.012, h0 = k0 + 0.06, h1 = H - 0.05, off = -pen.ins * 0.035;
  eachBay(J, (a, b) => {
    const cs = r.cuts(a, b);
    for (let c = 1; c < cs.length; c++) {
      const s0 = cs[c - 1], s1 = cs[c], w = s1 - s0, h = h1 - h0, f = pen.frame((s0 + s1) / 2), fk = q === 2 ? pen.fine(s0)! : pen.mid;
      let n = 0;
      for (const g of [1, -1]) for (let u = -h + pitch / 2; u < w; u += pitch, n++) {
        const v0 = Math.max(0, -u), v1 = Math.min(h, w - u);
        if (v1 - v0 < 0.05) continue;
        const k = q === 2 && n % 4 === 0 ? pen.mid : fk;
        paint(k, L.trim);
        const P = (v: number, e: number) => r.H(g > 0 ? s0 + u + v : s1 - u - v, off, h0 + v + e);
        const A = P(v0, -t), B = P(v1, -t), C = P(v1, t), D = P(v0, t);
        quad(k, A, B, C, D, f.w, 0.9, 1.1, 1.1, 0.9);
        quad(k, A, B, C, D, [-f.w[0], 0, -f.w[2]], 0.9, 1.1, 1.1, 0.9);
      }
    }
  });
}

function guardrail(J: Job) {
  const { pen, L, r } = J, q = pen.q, H = L.height, ins = pen.ins, ss = span(J), o = ins * 0.16;
  paint(pen.mid, L.finish);
  const prof = q === 2 ? [[0, -0.31, 0.8], [0.07, -0.25, 1.15], [0.07, -0.21, 1.15], [0.01, -0.155, 0.7], [0.07, -0.1, 1.15], [0.07, -0.06, 1.15], [0, 0, 1], [-0.01, 0, 0.8], [-0.01, -0.31, 0.7]]
    : [[0, -0.31, 0.8], [0.06, -0.31, 0.9], [0.06, 0, 1.1], [0, 0, 1]];
  pen.sweep(pen.mid, ss, prof.map(([d, h, m]) => [o + ins * d, H + h, m]));
  eachPost(J, (s, i, y) => {
    if (!q && i % 2) return;
    paint(pen.mid, L.trim, 0.85 + pen.rnd(i, 3) * 0.25);
    pen.post(pen.mid, s, 0, y - L.drop, y + H - 0.03, 0.13, 0.16);
    if (q) pen.post(pen.mid, s, ins * 0.125, y + H - 0.33, y + H - 0.03, 0.15, 0.08, 0.7, 1);
    const fk = pen.lean ? null : pen.fine(s);
    if (fk) { const f = pen.frame(s, o + ins * 0.012); paint(fk, L.finish, 1.4); pen.bolt(fk, [f.x, r.Y(s) + H - 0.155, f.z], [f.w[0] * ins, 0, f.w[2] * ins], 0.02); }
  });
}


export function drawRail(target: RailTarget, path: readonly ArrayLike<number>[], o: RailOptions = {}): number {
  const r = runOf(path, o.ground);
  if (!r) return 0;
  const L = lookOf(o), pen = new Pen(target, r, L, o);
  const e = o.ends ?? 'post', ends = Array.isArray(e) ? e : [e, e];
  const J: Job = { pen, r, L, posts: baysOf(r, L.bay), a: o.range?.[0] ?? 0, b: o.range?.[1] ?? r.len, endPost: [ends[0] === 'post', ends[1] === 'post'], glow: !!o.glow };
  switch (L.style) {
    case 'picket': picket(J); break;
    case 'prairie': prairie(J); break;
    case 'bars': bars(J); break;
    case 'pipe': pipe(J); break;
    case 'cable': cable(J); break;
    case 'timber': timber(J); break;
    case 'balustrade': balustrade(J); break;
    case 'parapet': parapet(J); break;
    case 'truss': truss(J); break;
    case 'fence': fence(J); break;
    case 'guardrail': guardrail(J); break;
    default: { const never: never = L.style; void never; }
  }
  pen.done();
  return r.len;
}

export function railSize(path: readonly ArrayLike<number>[], o: RailOptions = {}) {
  const L = lookOf(o), r = runOf(path, o.ground);
  return { style: L.style, height: L.height, thick: Math.max(L.thick, L.piers ? L.pier : 0), length: r?.len ?? 0, posts: r ? baysOf(r, L.bay).map((s) => r.H(s, 0, 0)) : [] };
}

export function railSolids(path: readonly ArrayLike<number>[], o: RailOptions = {}): RailSolid[] {
  const r = runOf(path, o.ground);
  if (!r) return [];
  const L = lookOf(o), out: RailSolid[] = [], cs = r.cuts(0, r.len, 6);
  for (let i = 1; i < cs.length; i++) {
    const a = r.at(cs[i - 1]), b = r.at(cs[i]), y0 = r.Y(cs[i - 1]), y1 = r.Y(cs[i]);
    out.push({ a: [a[0], a[1]], b: [b[0], b[1]], y0: Math.min(y0, y1) - Math.max(0.2, L.drop), y1: Math.max(y0, y1) + L.height, thick: Math.max(0.12, L.thick) });
  }
  if (L.pierHeight > L.height) baysOf(r, L.bay).forEach((s, i, all) => {
    if (!(L.piers > 0 && (i % L.piers === 0 || i === all.length - 1))) return;
    const p = r.at(s), h = L.pier / 2, y = r.Y(s);
    out.push({ a: [p[0] - p[2] * h, p[1] - p[3] * h], b: [p[0] + p[2] * h, p[1] + p[3] * h], y0: y - 0.2, y1: y + L.pierHeight, thick: L.pier });
  });
  return out;
}

const SURVEYED: Record<string, RailPreset> = {
  'osm:way/137624117': 'campus', 'osm:way/192597621': 'campus', 'osm:way/137624138': 'parapet', 'osm:way/625792318': 'truss',
  'osm:way/908093509': 'scott', 'osm:way/512991575': 'stonearch',
  'osm:way/867820184': 'basin', 'osm:way/138484248': 'basin', 'osm:way/867820183': 'basin',
  'osm:way/617339815': 'trestle', 'osm:way/617339816': 'dark',
  'osm:way/1459614322': 'xtruss', 'osm:way/1459614326': 'xtruss', 'osm:way/1051164382': 'xtruss', 'osm:way/1051164380': 'xtruss',
  'osm:way/287901137': 'dark', 'osm:way/238795358': 'dark',
};

export function railFor(b: Bridge): RailPreset {
  if (SURVEYED[b.id]) return SURVEYED[b.id];
  if (/^osm:way\/62040144/.test(b.id)) return 'utility';
  const st = b.infra?.style as string | undefined;
  return st === 'timber' || st === 'dock' ? 'boardwalk' : st === 'masonry' ? 'stonearch' : b.cls === 'drive' ? 'concrete' : 'black';
}


export interface PlaceRailOptions extends RailOptions {
  collide?: boolean;
  lights?: number;
}

const v3 = (p: V): V3 => [p[0], p[1], p[2]];

export function placeRail(c: Creek, path: readonly ArrayLike<number>[], o: PlaceRailOptions = {}): number {
  const opts: RailOptions = { ground: (x, z) => c.ground(x, z), ...o };
  const r = runOf(path, opts.ground);
  if (!r) return 0;
  const L = lookOf(opts), pts = r.p.map((p, i) => [p[0], r.y[i], p[1]]);
  const fixed = { ...opts, seed: opts.seed ?? Math.round(r.p[0][0] * 7 + r.p[0][1] * 13) };
  const n = Math.max(1, Math.ceil(r.len / 24));
  for (let i = 0; i < n; i++) {
    const range: [number, number] = [(r.len * i) / n, i === n - 1 ? r.len : (r.len * (i + 1)) / n], m = r.at((range[0] + range[1]) / 2);
    c.draw(m[0], m[1], (k) => { drawRail(k, pts, { ...fixed, range }); });
  }
  if (o.collide !== false) for (const s of railSolids(pts, fixed)) {
    const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
    c.box((s.a[0] + s.b[0]) / 2, s.y0, (s.a[1] + s.b[1]) / 2, s.thick, s.y1 - s.y0, Math.hypot(dx, dz) + 0.05, Math.atan2(dx, dz), 'railing');
  }
  const every = o.lights ?? 8;
  if (o.glow && every > 0) {
    const m = Math.max(1, Math.round(r.len / every));
    for (let i = 0; i < m; i++) { const [x, y, z] = r.H(((i + 0.5) * r.len) / m, (o.inside ?? 1) * 0.4, L.height); c.light({ x, y, z, color: 0xffc890, power: 0.5, range: 5 }); }
  }
  if (L.thick >= 0.25) {
    const cs = r.cuts(0, r.len, 4), w = L.thick / 2 + 0.1, side = (d: number) => cs.map((s): XZ => { const p = r.P(s, d, 0); return [p[0], p[2]]; });
    c.clearGrass([...side(w), ...side(-w).reverse()]);
  }
  return r.len;
}

export interface RimRailOptions extends PlaceRailOptions {
  run?: CreekRun;
  s0?: number; s1?: number;
  d?: number;
  up?: number;
  clear?: number;
  minDrop?: number;
}

export function rimRail(c: Creek, side: Side, o: RimRailOptions = {}): V3[][] {
  const out: V3[][] = [];
  c.later(() => layRim(c, side, o, out));
  return out;
}

function layRim(c: Creek, side: Side, o: RimRailOptions, out: V3[][]) {
  const run = o.run ?? c.run, s0 = o.s0 ?? 0, s1 = o.s1 ?? run.len, d = o.d ?? -0.2, clear = o.clear ?? 0.6, close = o.clear ?? 0.1;
  let cur: V3[] = [];
  const flush = () => {
    if (cur.length > 1 && Math.hypot(cur[0][0] - cur[cur.length - 1][0], cur[0][2] - cur[cur.length - 1][2]) > 0.6) { cur = cur.filter((_, i) => i % 2 === 0 || i === cur.length - 1); out.push(cur); placeRail(c, cur, { inside: side === 'left' ? -1 : 1, ...o }); }
    cur = [];
  };
  const nearBridge = (x: number, z: number, pad = close) => c.bridges.some((b) => {
    const a = b.at(0), e = b.at(b.len), dx = e[0] - a[0], dz = e[2] - a[2], l2 = dx * dx + dz * dz || 1, l = Math.sqrt(l2);
    const t = ((x - a[0]) * dx + (z - a[2]) * dz) / l2, off = (-(x - a[0]) * dz + (z - a[2]) * dx) / l;
    return t > -0.2 && t < 1.2 && Math.abs(off) < b.outer[off < 0 ? 0 : 1] + pad;
  });
  const onDeck = (x: number, z: number) => c.bridges.some((b) => b.disc && Math.hypot(x - b.disc.at[0], z - b.disc.at[1]) < b.disc.r + 0.8 + clear) || c.walks.near(x, z, clear, c.ground(x, z) + 0.15);
  const atExit = (s: number) => c.exits.some((e) => e.run === run && e.side === side && s > e.s1 - 0.6 && s < e.s2 + 0.6);
  const onWay = (x: number, z: number) => c.onWay(x, z, clear) && (o.clear !== undefined || !nearBridge(x, z, clear + 1.5) || c.onWay(x, z, close));
  const spot = (s: number): V3 | null => {
    const b = run.bank(s, side), p = b.at(b.rim - b.shore + d);
    if (d > 0) p[1] = c.ground(p[0], p[2]);
    if ((o.minDrop !== undefined && b.top - b.level < o.minDrop) || atExit(s) || nearBridge(p[0], p[2]) || onDeck(p[0], p[2]) || onWay(p[0], p[2])) return null;
    p[1] += o.up ?? 0;
    return p;
  };
  const edge = (free: number, stop: number) => {
    for (let i = 0; i < 5; i++) { const m = (free + stop) / 2; if (spot(m)) free = m; else stop = m; }
    const p = spot(free);
    if (p) cur.push(p);
  };
  let prev = NaN;
  for (const s of run.stations(s0, s1, 0.5)) {
    const p = spot(s);
    if (p) { if (!cur.length && prev === prev) edge(s, prev); cur.push(p); }
    else if (cur.length) { edge(prev, s); flush(); }
    prev = s;
  }
  flush();
}

export function bridgeRail(c: Creek, on: Bridge | readonly { path: readonly ArrayLike<number>[]; inside: 1 | -1; rail?: string }[], o: PlaceRailOptions & { out?: number; up?: number } = {}) {
  if ('claim' in on) {
    const b = on as Bridge;
    if (!o.preset && !o.style) o = { ...o, preset: railFor(b) };
    ([0, 1] as const).forEach((i) => {
      const off = (i ? 1 : -1) * (b.carried ? b.outer[i] + (o.out ?? 0.1) : b.half[i] + (o.out ?? Math.max(0.08, (b.outer[i] - b.half[i]) / 2)));
      for (const [t0, t1] of b.rails[i]) {
        const n = Math.max(1, Math.ceil((t1 - t0) / 2));
        placeRail(c, Array.from({ length: n + 1 }, (_, j) => b.at(lerp(t0, t1, j / n), off, b.kerb + (o.up ?? 0))), { collide: !!b.carried, inside: i ? -1 : 1, ...o });
      }
    });
    return;
  }
  for (const l of on) placeRail(c, l.path.map((p) => v3([p[0], p[1] + (o.up ?? 0), p[2]])), { inside: l.inside, preset: o.style ? undefined : (l.rail as RailPreset | undefined), ...o });
}
