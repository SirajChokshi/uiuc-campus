import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { cumulative, dist, isXZ } from '../util.ts';

const STEP = 0.25, CELL = 1, ROOM = 0.8, MARGIN = 40;

export function walled(ctx: Ctx, a: XZ, b: XZ, ends: readonly XZ[] = [a, b]) {
  const geo = ctx.geo;
  if (!geo?.buildingAt) return false;
  const own = ends.map((e) => geo.buildingAt(e[0], e[1])?.id), n = Math.ceil(dist(a, b) / STEP);
  for (let i = 1; i < n; i++) {
    const k = geo.buildingAt(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
    if (k && !own.includes(k.id)) return true;
  }
  return false;
}
const open = (ctx: Ctx, l: XZ[], ends: readonly XZ[]) => l.every((q, i) => !i || !walled(ctx, l[i - 1], q, ends));
const length = (l: XZ[]) => cumulative(l)[l.length - 1];

function grid(ctx: Ctx, a: XZ, b: XZ, ends: readonly XZ[]): XZ[] {
  const geo = ctx.geo, own = ends.map((e) => geo.buildingAt(e[0], e[1])?.id);
  const x0 = Math.min(a[0], b[0]) - MARGIN, z0 = Math.min(a[1], b[1]) - MARGIN;
  const w = Math.ceil((Math.abs(a[0] - b[0]) + 2 * MARGIN) / CELL) + 1, h = Math.ceil((Math.abs(a[1] - b[1]) + 2 * MARGIN) / CELL) + 1;
  const wall = (x: number, z: number) => { const k = geo.buildingAt(x, z); return !!k && !own.includes(k.id); };
  const at = (i: number): XZ => [x0 + (i % w) * CELL, z0 + Math.floor(i / w) * CELL];
  const cell = (q: XZ) => Math.round((q[1] - z0) / CELL) * w + Math.round((q[0] - x0) / CELL);
  const from = cell(a), to = cell(b), seen = new Uint8Array(w * h);
  const free = (i: number) => {
    if (i === from || i === to) return true;
    if (!seen[i]) {
      const [x, z] = at(i);
      const end = Math.min(dist([x, z], a), dist([x, z], b)) < 3;
      seen[i] = wall(x, z) || (!end && (wall(x + ROOM, z) || wall(x - ROOM, z) || wall(x, z + ROOM) || wall(x, z - ROOM))) ? 2 : 1;
    }
    return seen[i] === 1;
  };
  const cost = new Float64Array(w * h).fill(Infinity), back = new Int32Array(w * h).fill(-1);
  const heap: [number, number][] = [[dist(at(from), b), from]];
  const push = (f: number, i: number) => {
    heap.push([f, i]);
    for (let k = heap.length - 1; k > 0;) {
      const u = (k - 1) >> 1;
      if (heap[u][0] <= f) break;
      [heap[u], heap[k]] = [heap[k], heap[u]];
      k = u;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  cost[from] = 0;
  while (heap.length) {
    const [f, i] = pop();
    if (i === to) break;
    const p = at(i), cx = i % w, cz = Math.floor(i / w);
    if (f > cost[i] + dist(p, b) + 1e-4) continue;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || cx + dx < 0 || cx + dx >= w || cz + dz < 0 || cz + dz >= h) continue;
      const j = i + dz * w + dx;
      if (!free(j) || (dx && dz && (!free(i + dx) || !free(i + dz * w)))) continue;
      if (wall(p[0] + dx * CELL * 0.5, p[1] + dz * CELL * 0.5)) continue;
      const c = cost[i] + Math.hypot(dx, dz) * CELL;
      if (c >= cost[j]) continue;
      cost[j] = c; back[j] = i;
      push(c + dist(at(j), b), j);
    }
  }
  if (back[to] < 0) return [];
  const l: XZ[] = [b];
  for (let i = back[to]; i !== from; i = back[i]) l.push(at(i));
  l.push(a);
  l.reverse();
  const clear = (u: XZ, v: XZ) => {
    const d = dist(u, v), n = Math.ceil(d / STEP), nx = ((v[1] - u[1]) / (d || 1)) * 0.5, nz = ((u[0] - v[0]) / (d || 1)) * 0.5;
    for (let i = 1; i < n; i++) {
      const x = u[0] + ((v[0] - u[0]) * i) / n, z = u[1] + ((v[1] - u[1]) * i) / n;
      if (wall(x, z)) return false;
      if (Math.min(dist([x, z], a), dist([x, z], b)) < 3) continue;
      if (wall(x + nx, z + nz) || wall(x - nx, z - nz)) return false;
    }
    return true;
  };
  const out: XZ[] = [a];
  for (let i = 0; i < l.length - 1;) {
    let j = l.length - 1;
    while (j > i + 1 && !clear(l[i], l[j])) j--;
    out.push(l[j]);
    i = j;
  }
  return out;
}

export function around(ctx: Ctx, a: XZ, b: XZ, ends: readonly XZ[] = [a, b]): XZ[] {
  if (!walled(ctx, a, b, ends)) return [];
  const walked = (ctx.services.world?.route(a, b, 'walk') ?? []).filter(isXZ);
  const path: XZ[] = walked.length > 1 ? [a, ...walked, b] : [];
  const fits = path.length > 1 && open(ctx, path, ends);
  if (fits && length(path) < dist(a, b) * 1.6) return path;
  if (fits) return path;
  return grid(ctx, a, b, ends);
}

export function clearOf(ctx: Ctx, line: XZ[]): XZ[] {
  if (line.length < 2) return line;
  const ends = [line[0], line[line.length - 1]], geo = ctx.geo;
  if (!geo?.buildingAt) return line;
  const own = ends.map((e) => geo.buildingAt(e[0], e[1])?.id);
  const inside = (q: XZ) => { const k = geo.buildingAt(q[0], q[1]); return !!k && !own.includes(k.id); };
  const out: XZ[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const a = out[out.length - 1];
    while (i < line.length - 1 && inside(line[i])) i++;
    const b = line[i];
    if (!walled(ctx, a, b, ends)) { out.push(b); continue; }
    const way = around(ctx, a, b, ends);
    if (way.length > 1) out.push(...way.slice(1, -1));
    out.push(b);
  }
  return out;
}
