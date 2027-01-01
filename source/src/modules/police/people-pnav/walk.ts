import type { XZ } from '../../../core/data.ts';
import { Queue } from './roads.ts';

interface Map2 { free(x: number, z: number, r: number, posts: boolean): boolean; clear(ax: number, az: number, bx: number, bz: number, r: number, posts: boolean): boolean }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const octile = (i: number, j: number, ti: number, tj: number) => { const dx = Math.abs(i - ti), dz = Math.abs(j - tj); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };

let state = new Uint8Array(0), g = new Float32Array(0), prev = new Int32Array(0);
const heap = new Queue();

export function gridPath(map: Map2, ax: number, az: number, bx: number, bz: number, r: number, cell: number, budget: number, pad: number): XZ[] {
  const minX = Math.min(ax, bx) - pad, minZ = Math.min(az, bz) - pad;
  const span = Math.max(Math.abs(ax - bx), Math.abs(az - bz)) + pad * 2;
  cell = Math.max(cell, span / 160);
  const W = Math.ceil((Math.abs(ax - bx) + pad * 2) / cell) + 1, H = Math.ceil((Math.abs(az - bz) + pad * 2) / cell) + 1, N = W * H;
  if (N > state.length) { state = new Uint8Array(N); g = new Float32Array(N); prev = new Int32Array(N); }
  else state.fill(0, 0, N);
  g.fill(Infinity, 0, N);
  const st = state, G = g, from = prev;
  const ci = (x: number) => clamp(Math.round((x - minX) / cell), 0, W - 1), cj = (z: number) => clamp(Math.round((z - minZ) / cell), 0, H - 1);
  const si = ci(ax), sj = cj(az), ti = ci(bx), tj = cj(bz), S = sj * W + si, T = tj * W + ti;
  const room = Math.max(r, cell * 0.5), posts = r > 1;
  const open = (c: number, i: number, j: number) => {
    let s = st[c];
    if (!s) s = st[c] = map.free(minX + i * cell, minZ + j * cell, room, posts) ? 1 : 2;
    return s !== 2;
  };
  st[S] = 1; st[T] = 1;
  heap.size = 0;
  G[S] = 0; from[S] = -1; heap.push(S, octile(si, sj, ti, tj));
  let best = S, bestH = octile(si, sj, ti, tj), n = 0;
  while (heap.size && n < budget) {
    const c = heap.pop();
    if (st[c] === 3) continue;
    st[c] = 3; n++;
    const i = c % W, j = (c - i) / W, hc = octile(i, j, ti, tj);
    if (hc < bestH) { bestH = hc; best = c; }
    if (c === T) break;
    const gc = G[c];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const nc = nj * W + ni, cost = gc + (di && dj ? 1.414 : 1);
      if (!(cost < G[nc])) continue;
      if (!open(nc, ni, nj) || st[nc] === 3) continue;
      if (di && dj && (!open(j * W + ni, ni, j) || !open(nj * W + i, i, nj))) continue;
      G[nc] = cost; from[nc] = c; heap.push(nc, cost + octile(ni, nj, ti, tj) * 1.2);
    }
  }
  const raw: XZ[] = [];
  for (let c = best; c !== S && c >= 0; c = from[c]) raw.push(c === T ? [bx, bz] : [minX + (c % W) * cell, minZ + Math.floor(c / W) * cell]);
  raw.push([ax, az]);
  raw.reverse();
  const out: XZ[] = [raw[0]];
  for (let i = 0; i < raw.length - 1;) {
    let j = Math.min(raw.length - 1, i + 30);
    while (j > i + 1 && !map.clear(raw[i][0], raw[i][1], raw[j][0], raw[j][1], r, posts)) j = i + Math.max(1, Math.floor((j - i) / 2));
    out.push(raw[j]);
    i = j;
  }
  return out;
}
