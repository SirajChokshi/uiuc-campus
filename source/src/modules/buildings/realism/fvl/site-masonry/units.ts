
import { SURF as S } from '../../../mesh.ts';
import type { LayerJob, Texels, TextureJob } from '../../../texels.ts';
import { DECK, deal, fieldOf, type Blend } from './deal.ts';
import { FLECKS, FLEMISH, evenUnits, fleckDeck, flecksOf, flemishJoints } from './flecks.ts';
import { findJoints, type Joints, type Kind } from './joints.ts';
import { CLUSTER, mottledDeck } from './mottled.ts';
import { packShuffle, shuffleOf } from './shuffle.ts';

export const WIDTH = 1024, ROWS = 32;
export const PER = 3, HEAD = 256 * PER;

const KIND = new Map<number, Kind>([
  [S.brick, 'brick'], [S.brick2, 'brick'], [S.brick_orange, 'brick'], [S.brick_deep_red, 'brick'], [S.brick_charcoal, 'brick'], [S.brick3, 'pale'],
  [S.brick_painted, 'painted'], [S.stone, 'stone'], [S.stone_granite, 'stone'], [S.sandstone, 'rough'], [S.stone_rough, 'rough'],
  [S.block, 'block'], [S.block_split, 'block'],
]);

interface Look extends Blend {
  aim: number; least: number;
  hue: number;
}
const LOOK: Record<Kind, Look> = {
  brick: { aim: 0.2, least: 0.5, spread: 0.1, dark: 0.14, depth: 0.16, gather: 0.35, hue: 0.09 },
  pale: { aim: 0.12, least: 0.5, spread: 0.08, dark: 0, depth: 0, gather: 0.35, hue: 0.06 },
  painted: { aim: 0.03, least: 0.3, spread: 0.025, dark: 0, depth: 0, gather: 0.4, hue: 0.01 },
  stone: { aim: 0.04, least: 0.7, spread: 0.03, dark: 0, depth: 0, gather: 0.3, hue: 0.015 },
  rough: { aim: 0.17, least: 0.6, spread: 0.12, dark: 0.12, depth: 0.1, gather: 0.3, hue: 0.09 },
  block: { aim: 0.1, least: 0.6, spread: 0.07, dark: 0.08, depth: 0.06, gather: 0.45, hue: 0.03 },
};

export function kindOf(j: LayerJob & { lay?: { kind: string } }): Kind | undefined {
  const fixed = j.s <= S.wood_slat;
  if (!fixed && j.floor === 0.6 && j.hue === 1) return undefined;
  const kind = KIND.get(fixed ? j.s : j.like ?? -1);
  const lay: string | undefined = j.lay?.kind;
  if (lay === 'rubble') return undefined;
  if (kind && (j.lay?.kind === 'gloss' || (kind === 'block' && (j.floor ?? 1) < 0.7))) return 'painted';
  return kind;
}

function bucketsFor(lists: number[][]) {
  let least = 1;
  for (const c of lists) c.forEach((a, i) => { least = Math.min(least, (i + 1 < c.length ? c[i + 1] : c[0] + 1) - a); });
  let b = 4;
  while (1 / b >= least && b < 128) b *= 2;
  return b;
}
function thin(c: number[], b: number) {
  const out: number[] = [];
  for (const a of c) if (!out.length || Math.floor(a * b) > Math.floor(out[out.length - 1] * b)) out.push(a);
  return out;
}
export function bucket(c: number[], b: number, k: number): [number, number, number, number] {
  const lo = k / b, hi = (k + 1) / b, n = c.length;
  let i = -1;
  while (i + 1 < n && c[i + 1] < lo) i++;
  const prev = i < 0 ? n - 1 : i, start = i < 0 ? c[n - 1] - 1 : c[i];
  const next = i + 1 < n ? c[i + 1] : c[0] + 1;
  if (next >= hi) return [2, start, next, prev];
  const after = i + 2 < n ? c[i + 2] : c[(i + 2) % n] + 1;
  return [next, start, after, prev];
}

function layout(J: Joints, out: number[], tile: readonly [number, number], kind: Kind) {
  const beds = J.courses.map((c) => c.y), nb = bucketsFor([beds]), cuts = J.courses.map((c) => c.cuts);
  const mb = bucketsFor(cuts), at = out.length / 4, first = at + nb;
  for (let k = 0; k < nb; k++) { const [j, a, e, i] = bucket(beds, nb, k); out.push(j, a, e, first + i * mb); }
  for (const c of [...cuts, cuts[0]]) { const t = thin(c, mb); for (let k = 0; k < mb; k++) { const [j, a, e] = bucket(t, mb, k); out.push(j, a, e, 0); } }
  const S = (kind === 'brick' || kind === 'pale') && J.spread > 0.04 ? shuffleOf(J.courses, tile[0]) : undefined;
  const moved = S ? out.length / 4 : 0;
  if (S) out.push(...packShuffle(S));
  return { where: [at, nb, mb], moved };
}

function header({ where, moved }: { where: number[]; moved: number }, J: Joints, kind: Kind, tile: readonly [number, number], out: number[], field: Float64Array, mottled = false) {
  const L = LOOK[kind], own = Math.hypot(L.spread, L.depth * Math.sqrt(L.dark * (1 - L.dark)));
  const share = Math.min(1, Math.max(L.least, Math.sqrt(Math.max(0, L.aim ** 2 - J.spread ** 2)) / own));
  const deck = out.length / 4, { cards, slope } = mottled ? { cards: mottledDeck(), slope: 0 } : deal({ ...L, spread: L.spread * share, depth: L.depth * share }, field);
  out.push(...cards);
  let face = 0;
  for (const c of J.courses) c.cuts.forEach((a, i) => {
    const w = ((i + 1 < c.cuts.length ? c.cuts[i + 1] : c.cuts[0] + 1) - a) * tile[0], h = c.h * tile[1];
    face += (Math.max(0, w - 2 * J.joint) * Math.max(0, h - 2 * J.joint)) / (tile[0] * tile[1]);
  });
  const course = tile[1] / J.courses.length;
  const gain = 1 / Math.max(0.6, face);
  if (mottled) return [...where, deck, J.joint, 0, CLUSTER, moved, 0, -gain, course, 0];
  return [...where, deck, J.joint, L.hue * (0.5 + 0.5 * share), L.gather, kind === 'painted' ? 0 : moved, slope, gain, course, 0];
}

export const pack = (J: Joints, kind: Kind, tile: readonly [number, number], out: number[]) => header(layout(J, out, tile, kind), J, kind, tile, out, fieldOf());

function heights(j: LayerJob & { lay?: unknown }, n: number) {
  const o = j.lay ? null : j.from?.orm;
  if (!o || o.width < n || o.height !== o.width) return null;
  if (o.width === n && !o.flipY) return o.data;
  const out = new Uint8Array(n * n * 4), k = o.width / n;
  for (let y = 0; y < n; y++) {
    const sy = Math.floor((y + 0.5) * k), r = (o.flipY ? o.width - 1 - sy : sy) * o.width;
    for (let x = 0; x < n; x++) out[(y * n + x) * 4 + 3] = o.data[(r + Math.floor((x + 0.5) * k)) * 4 + 3];
  }
  return out;
}

export type WithUnits = Texels & { units?: Float32Array };

export function withUnits(job: TextureJob, t: Texels): WithUnits {
  try {
    const { N, table } = t, size = N * N * 4, out: number[] = new Array(HEAD * 4).fill(0), field = fieldOf(t.noise);
    const heads = new Map<number, number[]>(), found = new Map<number, { J: Joints; tile: readonly [number, number]; laid: ReturnType<typeof layout> }>();
    const fits = (mark: number) => { if (out.length <= WIDTH * ROWS * 4) return true; out.length = mark; return false; };
    for (const [slice, j] of job.layers.entries()) {
      const which = flecksOf(j);
      if (!which || j.s >= 256) continue;
      const tile = [1 / table[j.s * 4], 1 / table[j.s * 4 + 1]] as const, at = slice * size, alb = t.alb.subarray(at, at + size);
      const flemish = which === 'flemish';
      if (flemish && Math.abs(tile[0] - FLEMISH.tile) > 1e-3) continue;
      const J = flemish ? flemishJoints() : findJoints(alb, t.det.subarray(at, at + size), N, tile, 'brick', heights(j, N));
      if (!J) continue;
      const mark = out.length, laid = layout(J, out, tile, 'brick'), deck = out.length / 4 + 2, F = FLECKS[which];
      out.push(0, 0, 0, flemish ? 0.5 / FLEMISH.pairs : 0, 0, 0, 0, F.drift, ...fleckDeck(F, field, flemish ? 1 / 3 : 0));
      const even = out.length <= WIDTH * ROWS * 4 ? evenUnits(alb, N, J, tile) : undefined;
      if (!even) { out.length = mark; continue; }
      out.splice((deck - 2) * 4, 3, ...even.brick); out.splice((deck - 1) * 4, 3, ...even.mortar);
      heads.set(j.s, [...laid.where, deck, J.joint, F.cluster, F.broad, 0, F.run, 0, tile[1] / J.courses.length, deck]);
    }
    job.layers.forEach((j, slice) => {
      const kind = kindOf(j);
      if (!kind || heads.has(j.s)) return;
      const tile = [1 / table[j.s * 4], 1 / table[j.s * 4 + 1]] as const, at = slice * size;
      const shape = kind === 'painted' && KIND.get(j.s <= S.wood_slat ? j.s : j.like ?? -1) === 'block' ? 'block' : kind;
      const J = findJoints(t.alb.subarray(at, at + size), t.det.subarray(at, at + size), N, tile, shape, heights(j, N));
      if (!J) return;
      const mark = out.length, laid = layout(J, out, tile, kind), h = header(laid, J, kind, tile, out, field, !!(j as { mottled?: boolean }).mottled);
      if (!fits(mark)) return;
      heads.set(j.s, h); found.set(slice, { J, tile, laid });
    });
    if (!heads.size) return t;
    const own = new Set(job.layers.map((j) => j.s));
    for (let s = 0; s <= S.wood_slat && s < table.length / 4; s++) {
      const f = found.get(table[s * 4 + 2]), kind = KIND.get(s);
      if (!own.has(s) && f && kind && out.length + DECK * 4 <= WIDTH * ROWS * 4) heads.set(s, header(f.laid, f.J, kind, f.tile, out, field));
    }
    const units = new Float32Array(Math.ceil(out.length / 4 / WIDTH) * WIDTH * 4);
    units.set(out);
    for (const [s, h] of heads) if (s < 256) units.set(h, s * PER * 4);
    return Object.assign(t, { units });
  } catch (err) {
    console.warn('buildings: masonry units', err);
    return t;
  }
}

const kept = new WeakMap<object, Float32Array>();
export function keepUnits<X extends { surfaces: object }>(t: Texels, tex: X): X {
  const u = (t as WithUnits).units;
  if (u) kept.set(tex.surfaces, u);
  return tex;
}

export const unitsOf = (surfaces: object) => kept.get(surfaces);

export function oneShuffle(units: Float32Array, fixed: Iterable<number>, table?: { data: Float32Array; count: number }) {
  for (const s of fixed) if (s < 256) units[s * PER * 4 + 7] = 0;
  let changed = false;
  if (table) for (let s = 0; s < Math.min(256, table.count); s++) {
    const i = (table.count * 3 + s) * 4;
    if ((units[s * PER * 4 + 7] || units[s * PER * 4 + 11]) && table.data[i]) { table.data[i] = 0; changed = true; }
  }
  return changed;
}
