import { clamp, lerp, smooth } from '../util.ts';
import type { EdgeKind, Finish, Profile } from './types.ts';

const grass: Finish = { layer: 'turf', ground: 'grass' };
const cover: Finish = { layer: 'turf', ground: 'grass', tint: 0xc4d8a0, k: 0.85 };
const soil: Finish = { layer: 'earth', ground: 'mulch' };
const earth: Finish = { layer: 'earth', ground: 'dirt', k: 0.85 };
const cap: Finish = { layer: 'tinted', tint: 0xc8bca4, k: 1, wear: 0.3 };
export const BLOCK: Finish = { layer: 'tinted', tint: 0xd2c6ac, k: 1, wear: 0.45, blocks: [0.45, 0.2] };
const BLOCK_OLD: Finish = { ...BLOCK, tint: 0xa39c88, k: 0.85, wear: 0.6 };
const slab: Finish = { layer: 'concrete', k: 1.05, wear: 0.3 };

interface Form { edge: EdgeKind; face?: Finish; batter?: number; h1: number; cap: number; w1: number; up1: number; h2: number; w2: number; f: [Finish, Finish, Finish, Finish] }

const sheer = (edge: EdgeKind = 'stone', o: Partial<Form> = {}): Form => ({ edge, h1: 9, cap: 0.5, w1: 0, up1: 0, h2: 9, w2: 0, f: [cap, cap, cap, cap], ...o });
const low = (h1: number, w1: number, up1: number, top = grass): Form => ({ edge: 'stone', h1, cap: 0.5, w1, up1, h2: 9, w2: 0, f: [cap, top, top, top] });
const tiered = (H: number, n: number, w: number, top = cover, o: Partial<Form> = {}): Form => {
  const s = H / n;
  return { edge: 'stone', h1: s, cap: 0.5, w1: w - 0.5, up1: 0, h2: n > 2 ? 2 * s : 9, w2: n > 2 ? w : 0, f: [cap, top, top, top], ...o };
};

function profile(F: Form, H: number): Profile {
  const b = F.batter ?? 0, h1 = Math.min(F.h1, H), m = Math.min(H, h1 + F.up1), h2 = clamp(F.h2, m, H);
  const d1 = b * h1, d2 = d1 + F.cap, d3 = d2 + F.w1, d4 = d3 + b * (h2 - m), d5 = d4 + F.w2, d6 = d5 + b * (H - h2);
  const end = (h: number) => (h >= H - 1e-3 ? null : h);
  return { edge: F.edge, face: F.face, top: F.f[3], faces: [null, F.f[0], F.f[1], null, F.f[2], null],
    shape: [[d1, end(h1), true], [d2, end(h1), false], [d3, end(m), false], [d4, end(h2), true], [d5, end(h2), false], [Math.max(d6, d5 + 0.01), null, H - h2 > 0.05]] };
}

type Keys = [number, (H: number) => Form, number?][];
const pick = (K: Keys, x: number): [(H: number) => Form, (H: number) => Form, number] => {
  for (let i = 1; i < K.length; i++) {
    const [at, f, e = 8] = K[i];
    if (x < at - e / 2) return [K[i - 1][1], K[i - 1][1], 0];
    if (x < at + e / 2) return [K[i - 1][1], f, smooth(at - e / 2, at + e / 2, x)];
  }
  const f = K[K.length - 1][1];
  return [f, f, 0];
};

const wall = () => sheer();
const bowl = () => low(0.8, 7.5, 9);
const shelf = (): Form => ({ edge: 'natural', h1: 0.6, cap: 0.8, w1: 5.5, up1: 0.05, h2: 9, w2: 0, f: [earth, cover, cover, cover] });
const northShelf = (): Form => ({ edge: 'stone', h1: 1.1, cap: 0.5, w1: 2, up1: 0, h2: 9, w2: 0, f: [cap, soil, soil, soil] });
const southShelf = (H: number): Form => ({ edge: 'stone', h1: 1, cap: 0.5, w1: 4, up1: Math.max(0.1, (H - 1) * 0.5), h2: 9, w2: 0, f: [cap, grass, grass, grass] });
const blockWall = (face = BLOCK) => () => sheer('concrete', { face, batter: 0.08, cap: 0.4, f: [slab, slab, slab, slab] });
const bench = (share: number, w: number) => (H: number): Form => ({ edge: 'concrete', face: BLOCK, batter: 0.08, h1: H * share, cap: 0.4, w1: w - 0.4, up1: 0, h2: 9, w2: 0.3, f: [slab, soil, slab, slab] });

const SURVEY: Record<string, [Keys, Keys]> = {
  campus: [
    [[-200, wall], [-122, bowl, 8], [-77, wall, 5], [-63, bowl, 5], [-46, wall, 5], [-30, (H) => tiered(H, 3, 1.8), 6], [-8, () => low(0.5, 7.5, 9), 8], [35, wall, 6], [70, northShelf, 10], [104, wall, 10]],
    [[-200, wall], [-31, (H) => tiered(H, 3, 1.8), 6], [-8, shelf, 10], [33, wall, 10], [70, southShelf, 10], [106, wall, 10]],
  ],
  loomis: [[[0, () => sheer('sheet', { cap: 0.25, f: [slab, slab, slab, slab] })]], [[0, () => sheer('sheet', { cap: 0.25, f: [{ layer: 'rust', k: 0.8, wear: 0.5 }, slab, slab, slab] })]]],
  goodwin: [[[0, blockWall()], [410, bench(0.5, 3.4), 10], [440, blockWall(), 10], [497, bench(0.6, 2), 10], [511, blockWall(), 4], [520, bench(0.6, 2), 6], [550, blockWall(), 8]], [[0, blockWall(BLOCK_OLD)]]],
  lincoln: [[[0, blockWall()]], [[0, blockWall(BLOCK_OLD)], [582, (H) => ({ edge: 'concrete', face: BLOCK_OLD, batter: 0.08, h1: H - 0.8, cap: 0.3, w1: 1.3, up1: 0.8, h2: 9, w2: 0, f: [slab, grass, grass, grass] }), 6], [654, blockWall(BLOCK_OLD), 6]]],
};

export const RAILED = new Set(['loomis']);

export function surveyed(reach: string, x: number, side: number, drop: (d: number) => number): Profile | undefined {
  const K = SURVEY[reach]?.[side];
  if (!K) return undefined;
  const [a, b, t] = pick(K, x);
  const run = (F: Form) => F.cap + F.w1 + F.w2 + (F.batter ?? 0) * 3 + (F.edge === 'natural' ? 0.7 : 0);
  const H = Math.max(0.4, drop(lerp(run(a(2)), run(b(2)), t)));
  const P = a(H), Q = b(H), N = t < 0.5 ? P : Q, c = (v: number) => Math.min(v, H);
  const F: Form = { ...N, batter: lerp(P.batter ?? 0, Q.batter ?? 0, t), h1: lerp(c(P.h1), c(Q.h1), t), cap: lerp(P.cap, Q.cap, t), w1: lerp(P.w1, Q.w1, t), up1: lerp(Math.min(P.up1, H - c(P.h1)), Math.min(Q.up1, H - c(Q.h1)), t), h2: lerp(c(P.h2), c(Q.h2), t), w2: lerp(P.w2, Q.w2, t) };
  const out = profile(F, H);
  const soft = lerp(P.edge === 'natural' ? 0.7 : 0, Q.edge === 'natural' ? 0.7 : 0, t);
  if (soft > 0) for (const q of out.shape!) q[0] += soft;
  if (F.edge === 'natural') { out.shape![0][2] = false; out.face = undefined; out.faces![0] = earth; }
  return out;
}

export const SEAMS: Record<string, [Profile, Profile]> = {
};

export const DISCS: Record<string, { at: [number, number]; r: number; walk: number }> = {
  'osm:way/137624117': { at: [-37.95, -420.8], r: 5.65, walk: 4.6 },
  'osm:way/192597621': { at: [58.35, -426.2], r: 4.55, walk: 3.7 },
};

export const CARRIED: Record<string, string[]> = { 'osm:way/617339816': ['osm:way/617339818', 'osm:way/1352110777'] };
