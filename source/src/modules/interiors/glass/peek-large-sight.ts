
import type { Steps } from '../hero-pace.ts';
import type { P3 } from './peek-api.ts';
import { ahead, along, front, pointOf, rise, type Opening } from './peek-opening.ts';

export const TWO = 1;
export const OPEN = 2;
export const GONE = 4;

export interface Soup { n: number; P: Float32Array; N: Float32Array; area: Float32Array; flag: Uint8Array }

export function soup(n: number): Soup {
  return { n, P: new Float32Array(n * 9), N: new Float32Array(n * 3), area: new Float32Array(n), flag: new Uint8Array(n) };
}
export function face(S: Soup, t: number) {
  const P = S.P, o = t * 9, ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
  const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z);
  if (l < 1e-10) { S.flag[t] |= GONE; return; }
  S.N[t * 3] = x / l; S.N[t * 3 + 1] = y / l; S.N[t * 3 + 2] = z / l; S.area[t] = l / 2;
}

const MARGIN = 0.15;
const BATCH = 4000;
const CELL = 3;

interface Cells { order: Int32Array; start: Int32Array; box: Float32Array; open: Uint8Array; count: number }
function* cells(S: Soup): Steps<Cells> {
  const { P, n } = S, key = new Int32Array(n), ids = new Map<number, number>(), size: number[] = [];
  for (let t = 0; t < n; t++) {
    if (t % 20000 === 0) yield;
    if (S.flag[t] & GONE) { key[t] = -1; continue; }
    const o = t * 9, k = ((Math.floor((P[o] + P[o + 3] + P[o + 6]) / 3 / CELL) + 512) * 1024 + Math.floor((P[o + 2] + P[o + 5] + P[o + 8]) / 3 / CELL) + 512) * 256 + ((Math.floor((P[o + 1] + P[o + 4] + P[o + 7]) / 3 / CELL) + 128) & 255);
    let c = ids.get(k);
    if (c === undefined) { ids.set(k, (c = size.length)); size.push(0); }
    key[t] = c; size[c]++;
  }
  const count = size.length, start = new Int32Array(count + 1), order = new Int32Array(n), box = new Float32Array(count * 6), open = new Uint8Array(count);
  for (let c = 0; c < count; c++) { start[c + 1] = start[c] + size[c]; size[c] = start[c]; box.fill(Infinity, c * 6, c * 6 + 3); box.fill(-Infinity, c * 6 + 3, c * 6 + 6); }
  for (let t = 0; t < n; t++) {
    if (t % 20000 === 0) yield;
    const c = key[t];
    if (c < 0) continue;
    order[size[c]++] = t;
    if (S.flag[t] & OPEN) open[c] = 1;
    for (let i = 0; i < 9; i++) { const v = P[t * 9 + i], b = c * 6 + (i % 3); if (v < box[b]) box[b] = v; if (v > box[b + 3]) box[b + 3] = v; }
  }
  return { order, start, box, open, count };
}

export function eyes(o: Opening, ground: number, many: boolean): P3[] {
  const out: P3[] = [], eye = ground + 1.65 - o.c[1];
  const spread = many ? [-1.3, -0.5, 0, 0.5, 1.3] : [-1, 0, 1];
  for (const d of many ? [1.5, 4, 10] : [2, 6]) for (const s of spread) out.push([s * (d + o.hw * 0.5), eye, d]);
  out.push([0, Math.max(eye + 1.2, 0), 4], [-o.hw * 0.6, 0, 0.7], [o.hw * 0.6, 0, 0.7]);
  return out;
}

export function* sight(S: Soup, O: Opening[], ground: (w: number) => number, far = 45): Steps<Float32Array> {
  const { P, N, flag } = S, seen = new Float32Array(S.n), C = yield* cells(S), many = O.length <= 8;
  const ppm0 = many ? 56 : O.length <= 24 ? 44 : 36;
  const Q = new Float64Array(9), K = new Float64Array(12), L = new Float32Array(S.n * 9), ready = new Int32Array(C.count).fill(-1);
  let work = 0;
  for (let wi = 0; wi < O.length; wi++) {
    const o = O[wi], [nx, nz] = o.n, [cx, cy, cz] = o.c, hw = o.hw + MARGIN, hh = o.hh + MARGIN;
    const ppm = Math.min(ppm0, 256 / (2 * Math.max(hw, hh))), W = Math.max(12, Math.round(2 * hw * ppm)), H = Math.max(12, Math.round(2 * hh * ppm));
    const su = W / (2 * hw), sv = H / (2 * hh), depth = new Float32Array(W * H), id = new Int32Array(W * H);
    const near: number[][] = [];
    for (let c = 0; c < C.count; c++) {
      const b = c * 6, mx = (C.box[b] + C.box[b + 3]) / 2, mz = (C.box[b + 2] + C.box[b + 5]) / 2, ex = (C.box[b + 3] - C.box[b]) / 2, ez = (C.box[b + 5] - C.box[b + 2]) / 2;
      const u = along(o, mx, mz), ru = Math.abs(nz) * ex + Math.abs(nx) * ez;
      let d = -ahead(o, mx, mz), rd = Math.abs(nx) * ex + Math.abs(nz) * ez;
      if (o.lean) {
        const my = (C.box[b + 1] + C.box[b + 4]) / 2, ey = (C.box[b + 4] - C.box[b + 1]) / 2, [lc, ls] = o.lean, v = rise(o, mx, my, mz), rv = ey * lc + rd * Math.abs(ls);
        d = -front(o, mx, my, mz); rd = rd * lc + ey * Math.abs(ls);
        if (d + rd >= 0 && d - rd <= far) near.push([u - ru, u + ru, v - rv, v + rv, d - rd, d + rd, c]);
        continue;
      }
      if (d + rd < 0 || d - rd > far) continue;
      near.push([u - ru, u + ru, C.box[b + 1] - cy, C.box[b + 4] - cy, d - rd, d + rd, c]);
    }
    near.sort((a, b) => a[4] - b[4]);
    const draw = (t: number) => {
      const x0 = Q[0], y0 = Q[1], x1 = Q[3], y1 = Q[4], x2 = Q[6], y2 = Q[7];
      let minx = Math.floor(x0 < x1 ? (x0 < x2 ? x0 : x2) : x1 < x2 ? x1 : x2), maxx = Math.floor(x0 > x1 ? (x0 > x2 ? x0 : x2) : x1 > x2 ? x1 : x2);
      let miny = Math.floor(y0 < y1 ? (y0 < y2 ? y0 : y2) : y1 < y2 ? y1 : y2), maxy = Math.floor(y0 > y1 ? (y0 > y2 ? y0 : y2) : y1 > y2 ? y1 : y2);
      if (maxx < 0 || maxy < 0 || minx >= W || miny >= H) return;
      if (minx < 0) minx = 0; if (miny < 0) miny = 0; if (maxx >= W) maxx = W - 1; if (maxy >= H) maxy = H - 1;
      const ax = x1 - x0, ay = y1 - y0, bx = x2 - x0, by = y2 - y0, ar = ax * by - bx * ay, z0 = Q[2], za = Q[5] - z0, zb = Q[8] - z0;
      let hit = false;
      if ((ar > 1e-6 || ar < -1e-6) && (maxx > minx || maxy > miny)) {
        const inv = 1 / ar;
        for (let y = miny; y <= maxy; y++) {
          const py = y + 0.5 - y0, r1 = -bx * py, r2 = ax * py;
          for (let x = minx; x <= maxx; x++) {
            const px = x + 0.5 - x0, b1 = (px * by + r1) * inv;
            if (b1 < 0) continue;
            const b2 = (r2 - px * ay) * inv;
            if (b2 < 0 || b1 + b2 > 1) continue;
            hit = true;
            const z = z0 + b1 * za + b2 * zb, k = y * W + x;
            if (z > depth[k]) { depth[k] = z; id[k] = t; }
          }
        }
      }
      if (!hit) {
        const x = Math.floor((x0 + x1 + x2) / 3), y = Math.floor((y0 + y1 + y2) / 3);
        if (x >= 0 && y >= 0 && x < W && y < H) { const z = z0 + (za + zb) / 3, k = y * W + x; if (z > depth[k]) { depth[k] = z; id[k] = t; } }
      }
    };
    const g = ground(wi), live: number[] = [];
    for (const [eu, eh, dh] of eyes(o, g, many)) {
      const ev = o.lean ? eh * o.lean[0] - dh * o.lean[1] : eh, dist = o.lean ? Math.max(0.5, dh * o.lean[0] + eh * o.lean[1]) : dh;
      const ex = o.lean ? pointOf(o, eu, ev, dist)[0] : cx - nz * eu + nx * dist, ey = o.lean ? pointOf(o, eu, ev, dist)[1] : cy + ev, ez = o.lean ? pointOf(o, eu, ev, dist)[2] : cz + nx * eu + nz * dist, ox = (eu + hw) * su, oy = (ev + hh) * sv, kx = dist * su, ky = dist * sv;
      depth.fill(0); id.fill(-1); live.length = 0;
      const put = (i: number, u: number, v: number, z: number) => { const iz = 1 / z; Q[i] = ox + (u - eu) * kx * iz; Q[i + 1] = oy + (v - ev) * ky * iz; Q[i + 2] = iz; };
      for (const e of near) {
        const d0 = e[4] > 0 ? e[4] : 0, k0 = dist / (dist + d0), k1 = dist / (dist + e[5]);
        const r = eu + (e[1] - eu) * (e[1] > eu ? k0 : k1), l = eu + (e[0] - eu) * (e[0] < eu ? k0 : k1);
        if (r < -hw || l > hw) continue;
        const up = ev + (e[3] - ev) * (e[3] > ev ? k0 : k1), dn = ev + (e[2] - ev) * (e[2] < ev ? k0 : k1);
        if (up < -hh || dn > hh) continue;
        const c = e[6];
        if (d0 > 0) {
          const xa = Math.max(0, Math.floor((l + hw) * su) - 1), xb = Math.min(W - 1, Math.floor((r + hw) * su) + 1), ya = Math.max(0, Math.floor((dn + hh) * sv) - 1), yb = Math.min(H - 1, Math.floor((up + hh) * sv) + 1), zf = 1 / (dist + d0);
          let open = false;
          for (let y = ya; y <= yb && !open; y++) for (let x = xa, k = y * W + xa; x <= xb; x++, k++) if (depth[k] < zf) { open = true; break; }
          if (!open) continue;
        }
        if (ready[c] !== wi) {
          ready[c] = wi;
          for (let i = C.start[c]; i < C.start[c + 1]; i++) for (let p = C.order[i] * 9, end = p + 9; p < end; p += 3) {
            const dx = P[p] - cx, dz = P[p + 2] - cz;
            L[p] = dz * nx - dx * nz; L[p + 1] = P[p + 1] - cy; L[p + 2] = -(dx * nx + dz * nz);
            if (o.lean) { const h = L[p + 1]; L[p + 1] = h * o.lean[0] + L[p + 2] * o.lean[1]; L[p + 2] = L[p + 2] * o.lean[0] - h * o.lean[1]; }
          }
        }
        if (C.open[c]) live.push(c);
        work += C.start[c + 1] - C.start[c];
        if (work > BATCH) { work = 0; yield; }
        for (let i = C.start[c]; i < C.start[c + 1]; i++) {
          const t = C.order[i], p = t * 9, f = flag[t];
          if (f & OPEN) continue;
          if (!(f & TWO) && N[t * 3] * (ex - P[p]) + N[t * 3 + 1] * (ey - P[p + 1]) + N[t * 3 + 2] * (ez - P[p + 2]) <= 0) continue;
          const z0 = L[p + 2], z1 = L[p + 5], z2 = L[p + 8];
          if (z0 >= 0 && z1 >= 0 && z2 >= 0) {
            let iz = 1 / (dist + z0); Q[0] = ox + (L[p] - eu) * kx * iz; Q[1] = oy + (L[p + 1] - ev) * ky * iz; Q[2] = iz;
            iz = 1 / (dist + z1); Q[3] = ox + (L[p + 3] - eu) * kx * iz; Q[4] = oy + (L[p + 4] - ev) * ky * iz; Q[5] = iz;
            iz = 1 / (dist + z2); Q[6] = ox + (L[p + 6] - eu) * kx * iz; Q[7] = oy + (L[p + 7] - ev) * ky * iz; Q[8] = iz;
            draw(t); continue;
          }
          if (z0 < 0 && z1 < 0 && z2 < 0) continue;
          let m = 0;
          for (let k = 0; k < 9; k += 3) {
            const a = p + k, b = p + ((k + 3) % 9);
            if (L[a + 2] >= 0) { K[m++] = L[a]; K[m++] = L[a + 1]; K[m++] = dist + L[a + 2]; }
            if ((L[a + 2] >= 0) !== (L[b + 2] >= 0)) { const s = L[a + 2] / (L[a + 2] - L[b + 2]); K[m++] = L[a] + (L[b] - L[a]) * s; K[m++] = L[a + 1] + (L[b + 1] - L[a + 1]) * s; K[m++] = dist; }
          }
          for (let k = 3; k + 3 < m; k += 3) { put(0, K[0], K[1], K[2]); put(3, K[k], K[k + 1], K[k + 2]); put(6, K[k + 3], K[k + 4], K[k + 5]); draw(t); }
        }
      }
      const w = (1 / (ppm * Math.max(dist, 1.5))) ** 2 * 1e4;
      for (let k = 0; k < W * H; k++) if (id[k] >= 0) seen[id[k]] += w;
      for (const c of live) for (let i = C.start[c]; i < C.start[c + 1]; i++) {
        const t = C.order[i], p = t * 9;
        if (!(flag[t] & OPEN)) continue;
        if (!(flag[t] & TWO) && N[t * 3] * (ex - P[p]) + N[t * 3 + 1] * (ey - P[p + 1]) + N[t * 3 + 2] * (ez - P[p + 2]) <= 0) continue;
        const d = (L[p + 2] + L[p + 5] + L[p + 8]) / 3;
        if (d < 0) continue;
        put(0, (L[p] + L[p + 3] + L[p + 6]) / 3, (L[p + 1] + L[p + 4] + L[p + 7]) / 3, dist + d);
        const x = Math.floor(Q[0]), y = Math.floor(Q[1]);
        if (x >= 0 && y >= 0 && x < W && y < H && Q[2] * 1.02 >= depth[y * W + x]) seen[t] += w * Math.max(0.5, Math.min(200, (S.area[t] * (dist / (dist + d)) ** 2 * ppm * ppm) / 2));
      }
      yield;
    }
  }
  return seen;
}
