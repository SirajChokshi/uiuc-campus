import type { HomeLamp } from '../../../../render/api.ts';
import { cast, findLens, type Lens, type Near } from './near.ts';

export type Kind = HomeLamp['kind'];
export type Beam = Pick<HomeLamp, 'kind' | 'dir' | 'out' | 'cone' | 'height' | 'soft' | 'peak' | 'spill' | 'ease' | 'haze'>;

export interface Mount {
  kind: Kind;
  height: number;
  wall: number; out: [number, number];
  roof: number;
  lens: Lens | null;
  shut: number;
}

const RING = 16;
const DIRS = Array.from({ length: RING }, (_, i) => [Math.cos((i / RING) * Math.PI * 2), Math.sin((i / RING) * Math.PI * 2)]);
const CROSS = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function slab(T: Float32Array, axis: number, lo: number, hi: number) {
  const out: number[] = [];
  for (let i = 0; i < T.length; i += 9) {
    const a = T[i + axis], b = T[i + 3 + axis], c = T[i + 6 + axis];
    if (Math.max(a, b, c) < lo || Math.min(a, b, c) > hi) continue;
    for (let k = 0; k < 9; k++) out.push(T[i + k]);
  }
  return Float32Array.from(out);
}

export function survey({ solid, lens: glow }: Near, fallback: number): Mount {
  const col = slab(slab(solid, 0, -0.5, 0.5), 2, -0.5, 0.5);
  const downs = CROSS.map(([x, z]) => cast(col, x, 0, z, 0, -1, 0, 0.5, 10)).filter(Number.isFinite).sort((a, b) => a - b);
  const height = downs.length ? downs[Math.floor(downs.length / 2)] : fallback;
  const ups = CROSS.map(([x, z]) => cast(col, x, -0.1, z, 0, 1, 0, 0, 1.5) - 0.1).filter(Number.isFinite).sort((a, b) => a - b);
  const roof = ups.length >= 3 ? ups[Math.floor(ups.length / 2)] : Infinity;

  const low = -Math.min(0.7, height * 0.4), band = slab(solid, 1, low - 0.05, 0.05);
  const ring = DIRS.map(([x, z]) => {
    const a = cast(band, 0, 0, 0, x, 0, z, 0.02, 2), b = cast(band, 0, low, 0, x, 0, z, 0.02, 2);
    return Math.max(a, b);
  });
  const shut = ring.filter(Number.isFinite).length / RING;
  const lens = findLens(glow);

  let wall = Infinity, out: [number, number] = [0, 0];
  const toward = (dx: number, dz: number) => {
    let best = -1, score = Infinity;
    ring.forEach((d, i) => { const c = DIRS[i][0] * dx + DIRS[i][1] * dz; if (c > 0.6 && d / c < score) { score = d / c; best = i; } });
    if (best < 0) return;
    let sx = 0, sz = 0;
    for (const o of [-1, 0, 1]) { const i = (best + o + RING) % RING, d = ring[i]; if (d < ring[best] * 1.4) { sx += DIRS[i][0] / d; sz += DIRS[i][1] / d; } }
    const l = Math.hypot(sx, sz);
    wall = Math.min(...ring.filter((_, i) => DIRS[i][0] * sx / l + DIRS[i][1] * sz / l > 0.9));
    out = [-sx / l, -sz / l];
  };

  const off = lens ? Math.hypot(lens.c[0], lens.c[2]) : 0;
  const upright = !!lens && lens.flat < 0.6 && off > 0.08;
  const overhead = !!lens && !upright && lens.c[1] > 0.05 && off < 0.3;
  if (upright || (lens && !overhead && off > 0.25)) toward(lens!.c[0] / off, lens!.c[2] / off);
  if (!Number.isFinite(wall)) {
    let i = 0;
    ring.forEach((d, k) => { if (d < ring[i]) i = k; });
    if (Number.isFinite(ring[i])) toward(DIRS[i][0], DIRS[i][1]);
  }

  let kind: Kind;
  if (height > 4.5 && roof === Infinity && !(wall < 1.3)) kind = 'post';
  else if (overhead) kind = 'down';
  else if (upright && wall < 1.3) kind = 'wall';
  else if (roof < 0.6) kind = 'down';
  else if (wall < 0.9 || (lens && wall < 1.4 && roof === Infinity)) kind = 'wall';
  else kind = roof < 1.4 ? 'down' : 'post';
  if (kind !== 'wall' && wall > 1.2) { wall = Infinity; out = [0, 0]; }
  return { kind, height, wall, out, roof, lens, shut };
}

export const LOOK = {
  down: { reach: 1.5, soft: 0.32, peak: 2.2, spill: 0.4, ease: 0.8, haze: 2 },
  porch: { cone: 0.35, soft: 0.4, peak: 3, spill: 1.5, ease: 2.5, haze: 3 },
  wall: { reach: 1.7, soft: 0.26, peak: 2.6, spill: 0.5, ease: 0.5, haze: 4, lean: -0.1 },
  gallery: { cone: 0.4, soft: 0.3, peak: 2.5, spill: 1.5, ease: 0.8, haze: 6 },
  post: { reach: 2.2, soft: 0.45, peak: 1.5, spill: 0.6, ease: 0.8, haze: 2 },
  pole: { reach: 3.4, soft: 0.25, peak: 1.4, spill: 1.1, ease: 4, haze: 16 },
  string: { cone: 0.2, soft: 0.45, peak: 1.8, spill: 2.2, ease: 2, haze: 5 },
  filler: 0.4,
};

export function beamFor(m: Mount, range: number, gap = Infinity, share = 1, crowd = 0): Beam {
  const L = m.kind === 'post' && m.height > 4.5 ? LOOK.pole : LOOK[m.kind], h = clamp(m.height, 1.2, 10);
  const r = m.kind === 'wall' ? L.reach * h : clamp(Math.min(L.reach * h, Math.max(gap * 0.8, h * 1.2)), 1, range * (L === LOOK.pole ? 1.2 : 0.75));
  let { soft, peak, ease, haze } = L, cone = h / Math.hypot(h, r);
  let spill = L.spill * (0.8 + 0.8 * m.shut);
  const toward = (P: typeof LOOK.porch, t: number) => {
    const to = (a: number, b: number) => a + (b - a) * t;
    cone = to(cone, P.cone); soft = to(soft, P.soft); peak = to(peak, P.peak); spill = to(spill, P.spill); ease = to(ease, P.ease); haze = to(haze, P.haze);
  };
  if (m.kind === 'down') toward(LOOK.porch, clamp((m.shut - 0.45) / 0.15, 0, 1));
  if (m.kind === 'wall') {
    if (m.roof < 1.5) {
      toward(LOOK.gallery, 1);
      const k = 1 / (1 + 0.35 * crowd);
      spill *= k; peak *= 0.5 + 0.5 * k;
    }
    if (m.wall < 0.4) ease = Math.max(ease, 2.4);
  }
  if (m.lens && Math.max(m.lens.size[0], m.lens.size[2]) > 1) toward(LOOK.string, 1);
  const lean = m.kind === 'wall' ? LOOK.wall.lean : 0, l = Math.hypot(lean, 1);
  return {
    kind: m.kind, height: m.height, out: m.out,
    dir: [(m.out[0] * lean) / l, -1 / l, (m.out[1] * lean) / l],
    cone, soft: Math.min(soft, 0.95 - cone), peak: peak * share, spill: spill * share, ease, haze,
  };
}
