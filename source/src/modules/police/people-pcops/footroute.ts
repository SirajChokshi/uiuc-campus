

import type { Bounds, Polygon, XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { clamp, dist, Obstacles } from '../nav.ts';

interface Wall { ax: number; az: number; bx: number; bz: number }
interface Solid { poly: Polygon; b: Bounds }

const DI = Int8Array.of(-1, 0, 1, -1, 1, -1, 0, 1), DJ = Int8Array.of(-1, -1, -1, 0, 0, 1, 1, 1);
const OFF = new Int32Array(8);
const TILE = 8;
const WARM = 64;
const DOUBT = 240;
const OPEN = 1, SHUT = 2, SEEN = 3;
const MAYBE = 4, TAKEN = 5;
const KEPT = 48;

let st = new Uint8Array(0), G = new Float32Array(0), P = new Int32Array(0), back = new Uint8Array(0), queue = new Int32Array(0);
let xs = new Float64Array(0), zs = new Float64Array(0);
let ids = new Int32Array(2048), keys = new Float64Array(2048);

let map: Obstacles, walls: Obstacles['layout']['walls'], solids: Obstacles['layout']['solids'], W = 0, H = 0, R = 0, ti = 0, tj = 0, S = 0, T = 0, probes = 0;

const h = (i: number, j: number) => { const dx = i > ti ? i - ti : ti - i, dz = j > tj ? j - tj : tj - j; return dx > dz ? dx + 0.414 * dz : dz + 0.414 * dx; };

function room(n: number) {
  if (st.length < n) {
    const m = Math.max(n, 4096, st.length * 2);
    st = new Uint8Array(m); G = new Float32Array(m); P = new Int32Array(m); back = new Uint8Array(m); queue = new Int32Array(m);
  }
  if (xs.length < W) xs = new Float64Array(W * 2);
  if (zs.length < H) zs = new Float64Array(H * 2);
  st.fill(0, 0, n); G.fill(Infinity, 0, n);
}

function probe(i: number, j: number, c: number) {
  if (probes < WARM) { probes++; return (st[c] = map.free(xs[i], zs[j], R, false) ? OPEN : SHUT); }
  lay(i - (i % TILE), j - (j % TILE));
  return st[c];
}

function lay(i0: number, j0: number) {
  const i1 = Math.min(W, i0 + TILE) - 1, j1 = Math.min(H, j0 + TILE) - 1, r = R;
  const x0 = xs[i0], x1 = xs[i1], z0 = zs[j0], z1 = zs[j1];
  const inside = map.inBounds(x0, z0, 2) && map.inBounds(x1, z1, 2);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const c = j * W + i;
    if (!st[c]) st[c] = inside || map.inBounds(xs[i], zs[j], 2) ? MAYBE : TAKEN;
  }
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, reach = Math.max(x1 - x0, z1 - z0) / 2 + r + 0.01;
  for (const s of solids.query(mx, mz, reach) as readonly Solid[]) {
    const b = s.b;
    if (b.maxX < x0 || b.minX > x1 || b.maxZ < z0 || b.minZ > z1) continue;
    for (let j = j0; j <= j1; j++) {
      const z = zs[j];
      if (z < b.minZ || z > b.maxZ) continue;
      for (let i = i0; i <= i1; i++) {
        const x = xs[i], c = j * W + i;
        if (st[c] === MAYBE && x >= b.minX && x <= b.maxX && inPolygon(s.poly, x, z)) st[c] = TAKEN;
      }
    }
  }
  const near = r * r * 0.999999, far = r * r * 1.000001;
  for (const w of walls.query(mx, mz, reach) as readonly Wall[]) {
    const ax = w.ax, az = w.az, dx = w.bx - ax, dz = w.bz - az;
    const lx = Math.min(ax, w.bx) - r - 1e-6, hx = Math.max(ax, w.bx) + r + 1e-6, lz = Math.min(az, w.bz) - r - 1e-6, hz = Math.max(az, w.bz) + r + 1e-6;
    if (hx < x0 || lx > x1 || hz < z0 || lz > z1) continue;
    const l2 = dx ** 2 + dz ** 2 || 1e-6;
    let ia = i0, ib = i1, ja = j0;
    while (ia <= ib && xs[ia] < lx) ia++;
    while (ib >= ia && xs[ib] > hx) ib--;
    while (ja <= j1 && zs[ja] < lz) ja++;
    for (let j = ja; j <= j1 && zs[j] <= hz; j++) {
      const z = zs[j];
      for (let i = ia; i <= ib; i++) {
        const c = j * W + i;
        if (st[c] !== MAYBE) continue;
        const x = xs[i], t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
        const px = ax + dx * t, pz = az + dz * t, ex = x - px, ez = z - pz, d2 = ex * ex + ez * ez;
        if (d2 < near || (d2 <= far && dist(x, z, px, pz) < r)) st[c] = TAKEN;
      }
    }
  }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * W + i; if (st[c] >= MAYBE) st[c] = st[c] === MAYBE ? OPEN : SHUT; }
}

const cellAt = (i: number, j: number, c: number) => st[c] || probe(i, j, c);

function cutOff(span: number, seed: (i: number, j: number, c: number) => boolean, most: number) {
  back.fill(0, 0, W * H);
  let n = 0;
  for (let j = Math.max(0, tj - span); j <= Math.min(H - 1, tj + span); j++) for (let i = Math.max(0, ti - span); i <= Math.min(W - 1, ti + span); i++) {
    const c = j * W + i;
    if (!seed(i, j, c) || cellAt(i, j, c) === SHUT) continue;
    if (G[c] < Infinity) return false;
    back[c] = 1; queue[n++] = c;
  }
  for (let k = 0; k < n; k++) {
    if (n > most) return false;
    const c = queue[k], j = (c / W) | 0, i = c - j * W;
    for (let e = 0; e < 8; e++) {
      const di = DI[e], dj = DJ[e], ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const nc = c + OFF[e];
      if (back[nc] || cellAt(ni, nj, nc) === SHUT) continue;
      if (di && dj && (cellAt(ni, j, c + di) === SHUT || cellAt(i, nj, c + dj * W) === SHUT)) continue;
      if (G[nc] < Infinity) return false;
      back[nc] = 1; queue[n++] = nc;
    }
  }
  return true;
}

function search(ax: number, az: number, bx: number, bz: number, r: number, cell: number, budget: number, pad: number, first: boolean, doubt: number): XZ[] | null {
  const minX = Math.min(ax, bx) - pad, minZ = Math.min(az, bz) - pad;
  const span = Math.max(Math.abs(ax - bx), Math.abs(az - bz)) + pad * 2;
  cell = Math.max(cell, span / 160);
  W = Math.ceil((Math.abs(ax - bx) + pad * 2) / cell) + 1; H = Math.ceil((Math.abs(az - bz) + pad * 2) / cell) + 1;
  room(W * H);
  for (let i = 0; i < W; i++) xs[i] = minX + i * cell;
  for (let j = 0; j < H; j++) zs[j] = minZ + j * cell;
  for (let e = 0; e < 8; e++) OFF[e] = DJ[e] * W + DI[e];
  const ci = (x: number) => clamp(Math.round((x - minX) / cell), 0, W - 1), cj = (z: number) => clamp(Math.round((z - minZ) / cell), 0, H - 1);
  const si = ci(ax), sj = cj(az);
  ti = ci(bx); tj = cj(bz); S = sj * W + si; T = tj * W + ti;
  R = Math.max(r, cell * 0.5); probes = 0;
  const w = W, hh = H, s = st, g = G, p = P;
  s[S] = OPEN; s[T] = OPEN; p[S] = -1; g[S] = 0;
  let best = S, bestH = h(si, sj), n = 0, size = 1, asked = 0, since = Infinity;
  ids[0] = S; keys[0] = bestH;
  let I = ids, K = keys;
  while (size > 0 && n < budget) {
    if (n >= doubt && bestH < since) {
      doubt = Infinity;
      const most = Math.min(1500, (budget - n) >> 1);
      if (first) {
        const close = Math.ceil(3 / cell) + 1;
        if (cutOff(close, (i, j, c) => c === T || dist(xs[i], zs[j], bx, bz) < 3, most)) return null;
      } else {
        const lim = bestH;
        if (cutOff(Math.ceil(lim) + 1, (i, j) => h(i, j) < lim, most)) break;
        if (++asked < 6) { doubt = n + 120; since = bestH; }
      }
    }
    const c = I[0];
    if (--size > 0) {
      const id = I[size], k = K[size];
      let u = 0;
      for (;;) {
        let v = u * 2 + 1;
        if (v >= size) break;
        let kv = K[v];
        if (v + 1 < size && K[v + 1] < kv) kv = K[++v];
        if (kv >= k) break;
        I[u] = I[v]; K[u] = kv; u = v;
      }
      I[u] = id; K[u] = k;
    }
    if (s[c] === SEEN) continue;
    s[c] = SEEN; n++;
    const j = (c / w) | 0, i = c - j * w, hc = h(i, j);
    if (hc < bestH) { bestH = hc; best = c; }
    if (c === T) break;
    const gc = g[c];
    for (let e = 0; e < 8; e++) {
      const di = DI[e], dj = DJ[e], ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= w || nj >= hh) continue;
      const nc = c + OFF[e];
      let v = s[nc];
      if (v >= SHUT) continue;
      const diag = di !== 0 && dj !== 0, cost = gc + (diag ? 1.414 : 1);
      if (!(cost < g[nc])) continue;
      if (v === 0 && (v = probe(ni, nj, nc)) === SHUT) continue;
      if (diag && ((s[c + di] || probe(ni, j, c + di)) === SHUT || (s[c + dj * w] || probe(i, nj, c + dj * w)) === SHUT)) continue;
      g[nc] = cost; p[nc] = c;
      const k = cost + h(ni, nj) * 1.2;
      let u = size++;
      if (u === I.length) { const a = new Int32Array(u * 2), b = new Float64Array(u * 2); a.set(I); b.set(K); ids = I = a; keys = K = b; }
      while (u > 0) {
        const q = (u - 1) >> 1;
        if (K[q] <= k) break;
        I[u] = I[q]; K[u] = K[q]; u = q;
      }
      I[u] = nc; K[u] = k;
    }
  }
  const raw: XZ[] = [];
  for (let c = best; c !== S && c >= 0; c = p[c]) raw.push(c === T ? [bx, bz] : [minX + (c % w) * cell, minZ + Math.floor(c / w) * cell]);
  raw.push([ax, az]);
  raw.reverse();
  const out: XZ[] = [raw[0]];
  for (let i = 0; i < raw.length - 1;) {
    let j = Math.min(raw.length - 1, i + 30);
    while (j > i + 1 && !map.clear(raw[i][0], raw[i][1], raw[j][0], raw[j][1], r, r > 1)) j = i + Math.max(1, Math.floor((j - i) / 2));
    out.push(raw[j]);
    i = j;
  }
  return out;
}

export function footSearch(obs: Obstacles, ax: number, az: number, bx: number, bz: number, r: number, cell: number, budget: number): XZ[] {
  if (obs.clear(ax, az, bx, bz, r, false)) return [[ax, az], [bx, bz]];
  return around(obs, ax, az, bx, bz, r, cell, budget);
}

function around(obs: Obstacles, ax: number, az: number, bx: number, bz: number, r: number, cell: number, budget: number): XZ[] {
  if (map !== obs) { map = obs; ({ walls, solids } = obs.layout); }
  const p = search(ax, az, bx, bz, r, cell, budget, 40, true, DOUBT);
  if (p) { const e = p[p.length - 1]; if (dist(e[0], e[1], bx, bz) < 3) return p; }
  return search(ax, az, bx, bz, r, Math.max(cell, 3), budget * 2, 140, false, p ? DOUBT : 24)!;
}

const copy = (f: Float64Array): XZ[] => { const out: XZ[] = []; for (let i = 0; i < f.length; i += 2) out.push([f[i], f[i + 1]]); return out; };

export function quickenFootRoutes(obs: Obstacles) {
  const own = Object.getPrototypeOf(obs) as Obstacles, plain = own.findPath;
  if (own !== Obstacles.prototype || Object.hasOwn(obs, 'findPath')) return;
  const L = obs.layout;
  if (typeof L?.walls?.query !== 'function' || typeof L.solids?.query !== 'function') return;
  const kept = new Map<string, Float64Array>();
  obs.findPath = (ax, az, bx, bz, r = 0.5, cell = 2, budget = 5000) => {
    if (obs.decks || !(r <= 1) || !(cell > 0) || !Number.isFinite(ax + az + bx + bz) || Object.hasOwn(obs, 'free') || Object.hasOwn(obs, 'clear')) return plain.call(obs, ax, az, bx, bz, r, cell, budget);
    const key = `${ax},${az},${bx},${bz},${r},${cell},${budget}`;
    const had = kept.get(key);
    if (had) return copy(had);
    if (obs.clear(ax, az, bx, bz, r, false)) return [[ax, az], [bx, bz]];
    const p = around(obs, ax, az, bx, bz, r, cell, budget);
    if (kept.size >= KEPT) kept.delete(kept.keys().next().value!);
    kept.set(key, Float64Array.from(p.flat()));
    return p;
  };
}
