
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import type { SurveyItem } from '../interiors/api.ts';
import { beside } from './grid.ts';
import { probe, stretches, surfaces, type Cluster } from './people-penter/probe.ts';

const SEAT = 0.46, GIVE = 0.02;
const ACROSS = 0.06, ALONG = 0.05;
const FROM = 0.25, TO = 1.05, LOW = 0.32, HIGH = 0.58;
const THROW = 0.09, ARM = 0.06;
const DEEP = 0.4, HALF = 0.12;
const BACK = 0.1, KNEES = 0.44;
const BETWEEN = 0.5;
const CROWDED = 0.1;

export interface Cushion { at: XZ; lift: number; back: number }

const soft = (it: SurveyItem) => (it.kind === 'sofa' || it.kind === 'armchair') && !it.seats?.length && it.solid;

const BAND = 3, CORNERS = 6000;

function gridOf(it: SurveyItem, y: number) {
  const [w, , d] = it.size, cols = Math.max(3, Math.round(w / ACROSS)), rows = Math.max(5, Math.round(d / ALONG));
  const across = (c: number) => ((c + 0.5) / cols - 0.5) * w, ahead = (r: number) => ((r + 0.5) / rows - 0.5) * d;
  const bands: Cluster[] = [];
  for (let c = 0; c < cols; c += BAND) {
    const n = Math.min(BAND, cols - c), at = new Float64Array(n * rows * 2);
    for (let k = 0; k < n; k++) for (let r = 0; r < rows; r++) at.set(beside(it.at, it.yaw, ahead(r), across(c + k)), (k * rows + r) * 2);
    bands.push({ at, y, hits: Array.from({ length: n * rows }, () => []) });
  }
  return { cols, rows, across, ahead, bands, wide: w / cols, deep: d / rows };
}

function fit(it: SurveyItem, g: ReturnType<typeof gridOf>, top: number[], kept: XZ[]): Cushion[] | null {
  const { cols, rows, across, ahead, wide, deep } = g;
  const levels = top.filter((h) => h >= LOW && h <= HIGH).sort((a, b) => a - b);
  if (levels.length < 8) return null;
  const cushion = levels[Math.floor(levels.length * 0.3)], low = cushion - 0.08, clear = (h: number) => h >= low && h <= cushion + THROW;
  for (let c = 1; c < cols - 1; c++) for (let r = 0; r < rows; r++) {
    const k = c * rows + r, l = top[k - rows], m = top[k + rows];
    if (top[k] < low && l >= low && m >= low) top[k] = Math.max(l, m);
  }
  const raised = (c: number) => {
    let n = 0;
    for (let r = 0; r < rows; r++) if (top[c * rows + r] >= cushion + ARM) n++;
    return n > rows * 0.8;
  };
  let left = 0, right = cols - 1;
  while (left < cols && left * wide < 0.25 && raised(left)) left++;
  while (right >= 0 && (cols - 1 - right) * wide < 0.25 && raised(right)) right--;
  const arm = (c: number) => c < left || c > right;
  const edges: number[] = [];
  for (let c = left; c <= right; c++) {
    let r = rows - 1;
    while (r >= 0 && top[c * rows + r] < low) r--;
    if (r >= 0 && clear(top[c * rows + r])) edges.push(r);
  }
  if (!edges.length) return null;
  const edge = edges.sort((a, b) => a - b)[edges.length >> 1], front = ahead(edge) + deep / 2;
  const k = Math.round(HALF / wide), spots: (Cushion & { u: number; cost: number })[] = [];
  for (let c = k; c < cols - k; c++) {
    if (arm(c - k) || arm(c + k) || (it.kind === 'armchair' && Math.abs(across(c)) > 0.07)) continue;
    let best: (typeof spots)[number] | null = null;
    let b = edge;
    while (b >= 0 && top[c * rows + b] < cushion + 0.25) b--;
    const rest = ahead(b) + deep / 2;
    for (let f = front - KNEES; f <= front - DEEP + BACK; f += deep) {
      const r0 = Math.max(0, Math.round((f - BACK + it.size[2] / 2) / deep));
      let bump = 0, sum = 0, n = 0;
      for (let o = c - k; o <= c + k; o++) for (let r = r0; r <= edge; r++) {
        const h = top[o * rows + r];
        if (clear(h)) { sum += h; n++; } else if (h > cushion + THROW) bump += h - cushion - THROW;
      }
      if (!n) continue;
      const cost = bump * wide * deep * 20 + (f - front + KNEES) * 0.5;
      if (!best || cost < best.cost) best = { at: beside(it.at, it.yaw, f, across(c)), u: across(c), cost, lift: sum / n - SEAT - GIVE, back: f - rest };
    }
    if (best) spots.push(best);
  }
  const most = it.kind === 'armchair' ? 1 : Math.max(2, Math.min(4, Math.round(it.size[0] / 0.75)));
  const chosen: typeof spots = [];
  const c0 = Math.cos(it.yaw), s0 = Math.sin(it.yaw);
  for (const m of kept) {
    const u = (m[0] - it.at[0]) * c0 - (m[1] - it.at[1]) * s0;
    const s = spots.filter((q) => Math.abs(q.u - u) < 0.2).sort((a, b) => a.cost + Math.abs(a.u - u) * 0.2 - b.cost - Math.abs(b.u - u) * 0.2)[0];
    if (s && chosen.length < most && chosen.every((o) => Math.abs(o.u - s.u) >= BETWEEN)) chosen.push(s);
  }
  for (const s of spots.sort((a, b) => a.cost - b.cost || Math.abs(a.u) - Math.abs(b.u))) {
    if (s.cost > CROWDED && it.kind === 'sofa') break;
    if (chosen.length < most && chosen.every((o) => Math.abs(o.u - s.u) >= BETWEEN)) chosen.push(s);
  }
  return chosen.sort((a, b) => a.u - b.u).map(({ at, lift, back }) => ({ at, lift, back }));
}

export function* cushions(root: THREE.Object3D, items: readonly SurveyItem[], y: number, kept: (item: number) => XZ[] = () => []): Generator<void, Map<number, Cushion[]>> {
  const out = new Map<number, Cushion[]>(), grids = items.flatMap((it, i) => (soft(it) ? [{ i, it, g: gridOf(it, y) }] : []));
  if (!grids.length) return out;
  const C = grids.flatMap((q) => q.g.bands), drawn = surfaces(root, C, FROM, TO);
  yield;
  for (const m of drawn) for (const part of stretches(m, CORNERS)) { probe([part], C, FROM, TO); yield; }
  for (const { i, it, g } of grids) {
    const f = fit(it, g, g.bands.flatMap((b) => b.hits.map((l) => l.reduce((m, h) => Math.max(m, h), -1))), kept(i));
    if (f) out.set(i, f);
  }
  return out;
}
