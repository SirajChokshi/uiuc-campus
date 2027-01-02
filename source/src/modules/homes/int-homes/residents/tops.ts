import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { HomeFloor } from '../../../indoorlife/api.ts';
import { beside } from '../../../indoorlife/grid.ts';
import { probe, stretches, surfaces, type Cluster } from '../../../indoorlife/people-penter/probe.ts';
import type { Cook, Floor } from './floor.ts';

const LOW = 0.25, HIGH = 1.35;
const CORNERS = 3000;
const TILE = 5;
const STEP = 0.04;

export interface Area { at: XZ; yaw: number; ahead: number; half: number }
export type Top = (p: XZ, lo: number, hi: number) => number | null;

export function* readTops(root: THREE.Object3D, y: number, areas: Area[]): Generator<void, Top[]> {
  const C: Cluster[] = [];
  const grids = areas.map((a) => {
    const rows = 2 * Math.ceil(a.ahead / STEP) + 1, cols = 2 * Math.ceil(a.half / STEP) + 1, hits: number[][] = new Array(rows * cols);
    for (let r0 = 0; r0 < rows; r0 += TILE) for (let c0 = 0; c0 < cols; c0 += TILE) {
      const at: number[] = [], tile: Cluster = { at: new Float64Array(0), y, hits: [] };
      for (let r = r0; r < Math.min(rows, r0 + TILE); r++) for (let c = c0; c < Math.min(cols, c0 + TILE); c++) {
        at.push(...beside(a.at, a.yaw, (r - (rows - 1) / 2) * STEP, (c - (cols - 1) / 2) * STEP));
        tile.hits.push((hits[r * cols + c] = []));
      }
      tile.at = Float64Array.from(at);
      C.push(tile);
    }
    return { a, rows, cols, hits };
  });
  if (!C.length) return [];
  const drawn = surfaces(root, C, LOW, HIGH);
  yield;
  for (const m of drawn) for (const part of stretches(m, CORNERS)) { probe([part], C, LOW, HIGH); yield; }
  return grids.map(({ a, rows, cols, hits }): Top => {
    const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw);
    return (p, lo, hi) => {
      const dx = p[0] - a.at[0], dz = p[1] - a.at[1];
      const r = Math.round((-dx * sin - dz * cos) / STEP) + (rows - 1) / 2, c = Math.round((dx * cos - dz * sin) / STEP) + (cols - 1) / 2;
      if (r < 0 || r >= rows || c < 0 || c >= cols) return null;
      let best = -Infinity;
      for (const h of hits[r * cols + c]) if (h >= lo && h <= hi && h > best) best = h;
      return best > -Infinity ? best : null;
    };
  });
}

const LAP = { to: 0.24, half: 0.16 }, PILLOW = 0.12;
const COVERED = 0.25;

export function covered(top: Top, at: XZ, yaw: number) {
  const level: number[] = [];
  for (let f = 0; f <= LAP.to + 0.16; f += STEP) for (let r = -LAP.half; r <= LAP.half + 1e-6; r += STEP) {
    const h = top(beside(at, yaw, f, r), 0.3, 0.58);
    if (h !== null) level.push(h);
  }
  if (level.length < 8) return 0;
  const cushion = level.sort((a, b) => a - b)[Math.floor(level.length * 0.3)];
  let n = 0, hit = 0;
  for (let f = 0; f <= LAP.to + 1e-6; f += STEP) for (let r = -LAP.half; r <= LAP.half + 1e-6; r += STEP) {
    n++;
    const h = top(beside(at, yaw, f, r), 0.3, 1.05);
    if (h !== null && h > cushion + PILLOW) hit++;
  }
  return hit / n;
}

function softAreas(F: Floor) {
  return F.pieces.flatMap(({ item }, i): [number, Area][] => (/^(sofa|armchair)$/.test(item.kind) && F.spaces[item.room].use ? [[i, { at: item.at, yaw: item.yaw, ahead: item.size[2] / 2, half: item.size[0] / 2 }]] : []));
}

export function coveredSeats(tops: ReadonlyMap<number, Top>, seats: HomeFloor['seats']) {
  const out = new Set<number>();
  seats.forEach((s, i) => {
    const top = tops.get(s.item);
    if (top && covered(top, s.at, s.yaw) > COVERED) out.add(i);
  });
  return out;
}

const FLAT = 0.015;

export function flatAt(top: Top, at: XZ, h: number, rad: number, rise = 0.025) {
  const mid = top(at, h - 0.3, h + 0.4);
  if (mid === null || Math.abs(mid - h) > 0.06) return null;
  let high = mid;
  for (const k of [0.5, 1]) for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6, q = top([at[0] + Math.cos(a) * rad * k, at[1] + Math.sin(a) * rad * k], h - 0.3, h + 0.4);
    if (q === null || q < mid - FLAT * 1.5 || q > mid + rise) return null;
    high = Math.max(high, q);
  }
  return high;
}

const STIR = [0.4, 0.08], BOWL = 0.13;

export function bowlAt(top: Top, post: { at: XZ; yaw: number }, cook: Cook): [number, number, number] | null {
  for (const f of [0.04, 0.08, 0]) {
    const at = beside(post.at, post.yaw, Math.max(STIR[0], cook.edge + BOWL) + f, STIR[1]);
    const h = flatAt(top, at, cook.top, BOWL, cook.stove ? 0.05 : 0.025);
    if (h === null) continue;
    const rest = top(beside(post.at, post.yaw, cook.edge + 0.08, -0.18), cook.top - 0.3, cook.top + 0.4);
    if (rest === null || Math.abs(rest - cook.top) > 0.06) continue;
    return [at[0], h, at[1]];
  }
  return null;
}

function counterAreas(F: Floor) {
  return F.pieces.flatMap(({ item }, i): [number, Area][] => (item.kind === 'kitchen_counter' && F.spaces[item.room].cooks?.length ? [[i, { at: item.at, yaw: item.yaw, ahead: item.size[2] / 2 + 0.04, half: item.size[0] / 2 + 0.04 }]] : []));
}

const BITE = [0.43, 0.08], EDGE = 0.32, PLATE = 0.11;

function tableAreas(F: Floor) {
  return F.pieces.flatMap(({ item }, i): [number, Area][] => {
    if (!item.seat || /^(sofa|armchair)$/.test(item.kind) || !/^(kitchen|living)$/.test(F.spaces[item.room].use ?? '')) return [];
    const half = Math.max(item.size[0], item.size[2]) / 2 + 0.2;
    return [[i, { at: beside(item.at, item.yaw, 0.4), yaw: item.yaw, ahead: 0.4, half }]];
  });
}

export function plateAt(top: Top, at: XZ, yaw: number, h: number, edge: number): { at: [number, number, number]; off: number } | null {
  const f0 = BITE[0] + Math.max(0, edge - EDGE), near = edge + PLATE;
  let best: { at: [number, number, number]; off: number } | null = null;
  for (let f = -0.12; f <= 0.121; f += STEP) for (let r = -0.2; r <= 0.201; r += STEP) {
    const off = Math.hypot(f, r);
    if (best && off >= best.off) continue;
    const p = beside(at, yaw, Math.max(near, f0 + f), BITE[1] + r), y = flatAt(top, p, h, PLATE);
    if (y !== null) best = { at: [p[0], y, p[1]], off };
  }
  return best;
}

export function* readAll(root: THREE.Object3D, y: number, F: Floor): Generator<void, { soft: Map<number, Top>; counters: Map<number, Top>; tables: Map<number, Top> }> {
  const a = softAreas(F), b = counterAreas(F), c = tableAreas(F), all = [...a, ...b, ...c];
  const tops = yield* readTops(root, y, all.map((q) => q[1]));
  const counters = new Map<number, Top>();
  b.forEach(([i], k) => {
    const r = F.pieces[i].item.room, top = tops[a.length + k], had = counters.get(r);
    counters.set(r, had ? (p, lo, hi) => {
      const u = had(p, lo, hi), v = top(p, lo, hi);
      return u === null ? v : v === null ? u : Math.max(u, v);
    } : top);
  });
  return { soft: new Map(a.map(([i], k) => [i, tops[k]])), counters, tables: new Map(c.map(([i], k) => [i, tops[a.length + b.length + k]])) };
}
