
import { SURF } from '../../../mesh.ts';
import type { LayerJob } from '../../../texels.ts';
import { PALETTE, type Pin } from '../../mf-palette.ts';
import { DECK, REACH } from './deal.ts';
import type { Course, Joints } from './joints.ts';

type Mix = [number, number, number, number][];

export interface Flecks {
  cluster: number; broad: number; run: number;
  drift: number;
  long: Mix; head: Mix;
}

export const CLUSTER_SIZE = [14, 6] as const, BROAD_SIZE = [70, 28] as const;
export const RUN_M = 0.6;

export const FLEMISH = { pairs: 6, rows: 28, tile: 1.8965, joint: 0.0058 };

const FLECKED: Mix = [[0, 0.36, 0.46, 0.52], [0.085, 0.48, 0.58, 0.62], [0.095, 0.8, 0.78, 0.78], [0.3, 0.9, 0.88, 0.88], [0.65, 1.06, 1.05, 1.03], [0.9, 1.18, 1.2, 1.18], [1, 1.28, 1.34, 1.34]];

export const FLECKS: Record<'flecked' | 'flemish', Flecks> = {
  flecked: { cluster: 0.4, broad: 0.2, run: 0.25, drift: 0.025, long: FLECKED, head: FLECKED },
  flemish: {
    cluster: 0.36, broad: 0.22, run: 0.12, drift: 0.03,
    long: [[0, 0.36, 0.42, 0.48], [0.04, 0.46, 0.5, 0.55], [0.05, 0.7, 0.7, 0.74], [0.3, 0.88, 0.86, 0.88], [0.6, 1.06, 1.04, 1.02], [0.85, 1.26, 1.24, 1.2], [1, 1.46, 1.48, 1.42]],
    head: [[0, 0.28, 0.36, 0.42], [0.2, 0.4, 0.46, 0.52], [0.21, 0.72, 0.72, 0.76], [0.45, 0.9, 0.88, 0.9], [0.7, 1.08, 1.06, 1.04], [1, 1.42, 1.42, 1.36]],
  },
};

export function flecksOf(j: LayerJob, palette: readonly (Pin & { fleck?: number })[] = PALETTE): keyof typeof FLECKS | undefined {
  if (!j.from || j.s <= SURF.wood_slat) return undefined;
  const lay: string | undefined = j.lay?.kind;
  if (lay) return lay === 'flemish' ? 'flemish' : undefined;
  const same = palette.filter((p) => !p.lay && p.like === j.like && p.floor === j.floor && p.hue === j.hue);
  return same.length && same.every((p) => p.fleck) ? 'flecked' : undefined;
}

export function flemishJoints(): Joints {
  const { pairs, rows, joint } = FLEMISH, courses: Course[] = [];
  for (let r = 0; r < rows; r++) {
    const cuts: number[] = [];
    for (let c = 0; c < pairs; c++) for (const t of [0, 2 / 3]) cuts.push((((c + t - (r & 1) * 0.5) / pairs) + 1) % 1);
    courses.push({ y: r / rows, h: 1 / rows, cuts: cuts.sort((a, b) => a - b) });
  }
  return { courses, joint, spread: 0 };
}

const DEC = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2 * 2.5);
const enc = (v: number) => (v <= 0 ? 0 : v >= 2.5 ? 255 : Math.round(Math.sqrt(v / 2.5) * 255));
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function evenUnits(alb: Uint8Array, n: number, J: Joints, tile: readonly [number, number]) {
  const units: { x0: number; x1: number; y0: number; y1: number; m: number[]; k: number }[] = [];
  const px = n / tile[0], py = n / tile[1];
  for (const c of J.courses) c.cuts.forEach((a, i) => {
    const b = i + 1 < c.cuts.length ? c.cuts[i + 1] : c.cuts[0] + 1;
    units.push({ x0: a * n, x1: b * n, y0: c.y * n, y1: (c.y + c.h) * n, m: [0, 0, 0], k: 0 });
  });
  const at = (x: number, y: number) => ((y % n) * n + (x % n)) * 4;
  const all = [0, 0, 0];
  let count = 0;
  for (const u of units) {
    const w = u.x1 - u.x0, h = u.y1 - u.y0;
    for (let y = Math.ceil(u.y0 + h * 0.25); y < u.y0 + h * 0.75; y++) for (let x = Math.ceil(u.x0 + w * 0.15); x < u.x0 + w * 0.85; x++, u.k++) {
      const i = at(x, y);
      for (let c = 0; c < 3; c++) { u.m[c] += DEC[alb[i + c]]; all[c] += DEC[alb[i + c]]; }
    }
    count += u.k;
    for (let c = 0; c < 3; c++) u.m[c] /= u.k || 1;
  }
  if (!count || units.some((u) => !u.k)) return undefined;
  const tones = units.map((u) => lum(u.m)).sort((a, b) => a - b), mid = tones[tones.length >> 1];
  const dark = tones.filter((t) => t < mid * 0.65).length / tones.length;
  if (dark <= 0 || dark > 0.3) return undefined;
  for (let c = 0; c < 3; c++) all[c] /= count;

  const j = J.joint, soft = Math.max(0.0015, 1 / px), first = (v: number) => Math.ceil(v - 0.5);
  const before = [0, 0, 0], after = [0, 0, 0], out = new Float32Array(n * n * 3), bed = [0, 0, 0];
  let beds = 0;
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) { out[i * 3 + c] = DEC[alb[i * 4 + c]]; before[c] += out[i * 3 + c]; }
  for (const u of units) {
    const g = all.map((a, c) => a / Math.max(u.m[c], 0.02));
    for (let y = first(u.y0); y < first(u.y1); y++) {
      const ey = Math.min(y + 0.5 - u.y0, u.y1 - y - 0.5) / py;
      for (let x = first(u.x0); x < first(u.x1); x++) {
        const i = (at(x, y) >> 2) * 3, e = Math.min(ey, Math.min(x + 0.5 - u.x0, u.x1 - x - 0.5) / px);
        if (ey < Math.max(j * 0.5, 0.5 / py)) { beds++; for (let c = 0; c < 3; c++) bed[c] += out[i + c]; }
        const k = Math.min(1, Math.max(0, (e - j * 0.8) / soft + 0.5));
        if (k > 0) for (let c = 0; c < 3; c++) out[i + c] *= 1 + (g[c] - 1) * k;
      }
    }
  }
  for (let i = 0; i < n * n * 3; i++) after[i % 3] += out[i];
  const keep = before.map((b, c) => b / (after[c] || 1)), tilt = keep[0] / keep[2];
  const brick = (all[0] / all[2]) * tilt, mortar = (bed[0] / bed[2]) * tilt;
  if (!(brick > mortar * 1.2)) return undefined;
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) alb[i * 4 + c] = enc(out[i * 3 + c] * keep[c]);
  const B = all.map((v, c) => v * keep[c]), M = bed.map((v, c) => (v / beds) * keep[c]);
  return { brick: B.map((v, c) => v + (M[c] - v) * 0.08), mortar: M.map((v, c) => v + (B[c] - v) * 0.08) };
}

const zAt = (i: number) => ((i + 0.5) / DECK) * 2 * REACH - REACH;
const card = (z: number) => Math.max(0, Math.min(DECK - 1, Math.floor(((z + REACH) / (2 * REACH)) * DECK)));
const own = (e: number) => { const x = e * 0.5 + 1.5; return x <= 0 || x >= 3 ? 0 : x < 1 ? x * x : x < 2 ? -2 * x * x + 6 * x - 3 : (3 - x) ** 2; };
const OWN = Array.from({ length: 60 }, (_, i) => { const e = -2.95 + i * 0.1; return [e, own(e) * 0.1] as const; });

function colourAt(M: Mix, q: number) {
  let i = 1;
  while (i < M.length - 1 && M[i][0] < q) i++;
  const a = M[i - 1], b = M[i], t = (q - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * t);
}

export function fleckDeck(F: Flecks, field: Float64Array, heads: number): number[] {
  const c = Math.hypot(F.cluster, F.broad), s = Math.sqrt(1 - c * c), hist = new Float64Array(DECK);
  for (let b = 0; b < DECK; b++) if (field[b]) for (const [e, p] of OWN) hist[card(c * zAt(b) + s * e)] += field[b] * p;
  const tot = hist.reduce((a, b) => a + b, 0);
  let acc = 0;
  const q = Array.from(hist, (h) => { const u = (acc + h / 2) / tot; acc += h; return u; });
  const long = q.map((u) => colourAt(F.long, u)), head = q.map((u) => colourAt(F.head, u));
  const both = (i: number, k: number) => long[i][k] * (1 - heads) + head[i][k] * heads;
  for (let k = 0; k < 3; k++) {
    let m = 0;
    for (let i = 0; i < DECK; i++) m += (both(i, k) * hist[i]) / tot;
    for (let i = 0; i < DECK; i++) { long[i][k] /= m; head[i][k] /= m; }
  }
  const means = Array.from({ length: DECK }, (_, b) => {
    const sum = [0, 0, 0];
    let w = 0;
    for (const [e, p] of OWN) { const i = card(c * zAt(b) + s * e); w += p; for (let k = 0; k < 3; k++) sum[k] += both(i, k) * p; }
    return sum.map((v) => v / w);
  });
  return [...long, ...head, ...means].flatMap((v) => [...v, 0]);
}

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const draw = (x: number, y: number, s: number) => (hash(x, y, s) + hash(x, y, s + 1) + hash(x, y, s + 2) - 1.5) * 2;

export function fleckAt(F: Flecks, deck: number[], id: number, row: number, x: number, g: number, header = false) {
  const c = Math.hypot(F.cluster, F.broad), rest = Math.sqrt(1 - c * c - F.run * F.run);
  const run = Math.floor(x / RUN_M + hash(row, 0, 7));
  const i = (card(c * g + F.run * draw(run, row, 10) + rest * draw(id, row, 20)) + (header ? DECK : 0)) * 4;
  return deck.slice(i, i + 3);
}
