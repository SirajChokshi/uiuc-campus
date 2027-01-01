


export interface Soup { t: Float32Array; two: Uint8Array; n: number }

const SLAB = 0.003;
const FEWEST = 3, SMALL = 0.2;
const SNAP = 0.004;
const CUTS = 400, WIDE = 2;
const SLACK = 0.002, GAP = 0.001;
const LEAST = 0.05;
const TURNS = 1440;
const PLUMB = 0.01;
const SUB = 4;

class Out {
  t: Float32Array; two: Uint8Array; n = 0;
  constructor(cap: number) { this.t = new Float32Array(cap * 9); this.two = new Uint8Array(cap); }
  room() {
    if (this.n < this.two.length) return;
    const t = new Float32Array(this.t.length * 2), w = new Uint8Array(this.n * 2);
    t.set(this.t); w.set(this.two); this.t = t; this.two = w;
  }
  copy(s: Soup, i: number) { this.room(); for (let k = 0; k < 9; k++) this.t[this.n * 9 + k] = s.t[i * 9 + k]; this.two[this.n++] = s.two[i]; }
}

const PA = new Float64Array(32), PB = new Float64Array(32), PC = new Float64Array(32), PD = new Float64Array(32);

function clip(p: Float64Array, n: number, ax: number, v: number, above: boolean, q: Float64Array) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 < n ? i + 1 : 0, a = p[i * 2 + ax], b = p[j * 2 + ax], ia = above ? a >= v : a <= v, ib = above ? b >= v : b <= v;
    if (ia) { q[m * 2] = p[i * 2]; q[m * 2 + 1] = p[i * 2 + 1]; m++; }
    if (ia !== ib) {
      const f = (v - a) / (b - a), o = 1 - ax;
      q[m * 2 + ax] = v; q[m * 2 + o] = p[i * 2 + o] + (p[j * 2 + o] - p[i * 2 + o]) * f; m++;
    }
  }
  return m;
}
function areaOf(p: Float64Array, n: number) {
  let s = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) s += p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1];
  return Math.abs(s) / 2;
}

function cuts(at: Float64Array, weight: Float64Array, lo: number, hi: number, wide: number) {
  const idx = Array.from(at.keys()).sort((a, b) => at[a] - at[b]);
  const c: number[] = [lo], w: number[] = [Infinity];
  for (const i of idx) {
    const v = at[i];
    if (v - c[c.length - 1] <= SNAP) { w[w.length - 1] += weight[i]; continue; }
    if (hi - v <= SNAP) break;
    c.push(v); w.push(weight[i]);
  }
  let list = c;
  if (c.length > CUTS) {
    const floor = w.slice().sort((a, b) => b - a)[CUTS - 1];
    list = c.filter((_, i) => w[i] >= floor).slice(0, CUTS);
  }
  list = [...list, hi];
  const out = [list[0]];
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], d = list[i] - a, k = Math.ceil(d / wide);
    for (let s = 1; s < k; s++) out.push(a + (d * s) / k);
    out.push(list[i]);
  }
  return Float64Array.from(out);
}
function find(c: Float64Array, v: number) {
  let lo = 0, hi = c.length - 2;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= v) lo = m; else hi = m - 1; }
  return lo;
}

interface Grid { U: Float64Array; V: Float64Array; nu: number; nv: number; fill: Float64Array }

function cover(G: Grid, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) {
  const { U, V, nu, fill } = G;
  const s = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(s) < 1e-10) return;
  const sg = s > 0 ? 1 : -1;
  const i0 = find(U, Math.min(x0, x1, x2)), i1 = find(U, Math.max(x0, x1, x2)), j0 = find(V, Math.min(y0, y1, y2)), j1 = find(V, Math.max(y0, y1, y2));
  if (i0 === i1 && j0 === j1) { fill[j0 * nu + i0] += Math.abs(s) / 2; return; }
  const e0x = (y0 - y1) * sg, e0y = (x1 - x0) * sg, e0c = -(e0x * x0 + e0y * y0);
  const e1x = (y1 - y2) * sg, e1y = (x2 - x1) * sg, e1c = -(e1x * x1 + e1y * y1);
  const e2x = (y2 - y0) * sg, e2y = (x0 - x2) * sg, e2c = -(e2x * x2 + e2y * y2);
  const eps = 1e-9;
  for (let j = j0; j <= j1; j++) {
    const b0 = V[j], b1 = V[j + 1], h = b1 - b0;
    const r0 = e0y * b0 + e0c, r1 = e1y * b0 + e1c, r2 = e2y * b0 + e2c;
    const l0 = Math.min(e0y * h, 0), l1 = Math.min(e1y * h, 0), l2 = Math.min(e2y * h, 0), g0 = Math.max(e0y * h, 0), g1 = Math.max(e1y * h, 0), g2 = Math.max(e2y * h, 0);
    let row = -1;
    for (let i = i0; i <= i1; i++) {
      const a0 = U[i], w = U[i + 1] - a0, a = e0x * a0 + r0, b = e1x * a0 + r1, c = e2x * a0 + r2;
      if (a + g0 + Math.max(e0x * w, 0) <= 0 || b + g1 + Math.max(e1x * w, 0) <= 0 || c + g2 + Math.max(e2x * w, 0) <= 0) continue;
      if (a + l0 + Math.min(e0x * w, 0) >= -eps && b + l1 + Math.min(e1x * w, 0) >= -eps && c + l2 + Math.min(e2x * w, 0) >= -eps) { fill[j * nu + i] += w * h; continue; }
      if (row < 0) {
        PA[0] = x0; PA[1] = y0; PA[2] = x1; PA[3] = y1; PA[4] = x2; PA[5] = y2;
        row = clip(PB, clip(PA, 3, 1, b0, true, PB), 1, b1, false, PC);
      }
      if (row < 3) break;
      const m = clip(PD, clip(PC, row, 0, a0, true, PD), 0, a0 + w, false, PB);
      if (m >= 3) fill[j * nu + i] += areaOf(PB, m);
    }
  }
}

function rects(full: Uint8Array, G: Grid, least: number) {
  const { U, V, nu, nv } = G, out: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (full[j * nu + i] !== 1) continue;
    let w = nu - i, bw = 0, bh = 0, best = 0;
    for (let y = j; y < nv; y++) {
      let r = 0;
      while (r < w && full[y * nu + i + r] === 1) r++;
      if (!r) break;
      w = r;
      const a = (U[i + w] - U[i]) * (V[y + 1] - V[j]);
      if (a > best) { best = a; bw = w; bh = y - j + 1; }
    }
    if (best < least) continue;
    for (let y = j; y < j + bh; y++) full.fill(2, y * nu + i, y * nu + i + bw);
    out.push(i, j, i + bw, j + bh);
  }
  return out;
}

export function merge(S: Soup, fixed?: Uint8Array): Soup {
  const { t, two, n } = S, out = new Out(Math.max(1024, n));
  const dir = new Int32Array(n), off = new Float64Array(n), size = new Float64Array(n), order: number[] = [];
  const lean = new Float64Array(TURNS);
  for (let i = 0, o = 0; i < n; i++, o += 9) {
    const ux = t[o + 3] - t[o], uy = t[o + 4] - t[o + 1], uz = t[o + 5] - t[o + 2], vx = t[o + 6] - t[o], vy = t[o + 7] - t[o + 1], vz = t[o + 8] - t[o + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(l > 0) || fixed?.[i]) continue;
    size[i] = l / 2;
    const y = ny / l, cx = (t[o] + t[o + 3] + t[o + 6]) / 3, cy = (t[o + 1] + t[o + 4] + t[o + 7]) / 3, cz = (t[o + 2] + t[o + 5] + t[o + 8]) / 3;
    if (Math.abs(y) > 0.999) { dir[i] = TURNS + (y > 0 || two[i] ? 0 : 1); off[i] = cy; }
    else if (Math.abs(y) < PLUMB) {
      let d = (Math.round((Math.atan2(nz, nx) / (2 * Math.PI)) * TURNS) + TURNS) % TURNS;
      if (two[i] && d >= TURNS / 2) d -= TURNS / 2;
      lean[d % (TURNS / 4)] += l;
      const a = (d / TURNS) * 2 * Math.PI;
      dir[i] = d; off[i] = Math.cos(a) * cx + Math.sin(a) * cz;
    } else continue;
    order.push(i);
  }
  let main = 0;
  for (let d = 1; d < TURNS / 4; d++) if (lean[d] > lean[main]) main = d;
  const turn = (main / TURNS) * 2 * Math.PI;
  order.sort((a, b) => dir[a] - dir[b] || two[a] - two[b] || off[a] - off[b]);
  const used = new Uint8Array(n);
  for (let s = 0; s < order.length;) {
    const a = order[s];
    let e = s, area = 0;
    while (e < order.length && dir[order[e]] === dir[a] && two[order[e]] === two[a] && off[order[e]] - off[a] <= SLAB) area += size[order[e++]];
    if (e - s >= FEWEST && area >= SMALL) lay(S, dir[a], two[a] === 1, order.slice(s, e), turn, used, out);
    s = e;
  }
  for (let i = 0; i < n; i++) if (!used[i]) out.copy(S, i);
  return { t: out.t.slice(0, out.n * 9), two: out.two.slice(0, out.n), n: out.n };
}

function lay(S: Soup, dir: number, two: boolean, L: number[], turn: number, used: Uint8Array, out: Out) {
  const t = S.t, m = L.length;
  let N: number[], A: number[], B: number[];
  if (dir >= TURNS) { const s = dir === TURNS ? 1 : -1, c = Math.cos(turn), k = Math.sin(turn); N = [0, s, 0]; A = [c, 0, k]; B = [s * k, 0, -s * c]; }
  else {
    let sx = 0, sz = 0;
    for (const i of L) {
      const o = i * 9, ux = t[o + 3] - t[o], uy = t[o + 4] - t[o + 1], uz = t[o + 5] - t[o + 2], vx = t[o + 6] - t[o], vy = t[o + 7] - t[o + 1], vz = t[o + 8] - t[o + 2];
      let nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
      if (two && nx * sx + nz * sz < 0) { nx = -nx; nz = -nz; }
      sx += nx; sz += nz;
    }
    const l = Math.hypot(sx, sz) || 1, c = sx / l, k = sz / l;
    N = [c, 0, k]; A = [k, 0, -c]; B = [0, 1, 0];
  }
  const Q = new Float64Array(m * 6), D = new Float64Array(m * 2);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  const cu = new Float64Array(m * 3), wu = new Float64Array(m * 3), cv = new Float64Array(m * 3), wv = new Float64Array(m * 3);
  for (let k = 0; k < m; k++) {
    let lo = Infinity, hi = -Infinity;
    for (let c = 0; c < 3; c++) {
      const o = L[k] * 9 + c * 3, x = t[o], y = t[o + 1], z = t[o + 2];
      const u = x * A[0] + y * A[1] + z * A[2], v = x * B[0] + y * B[1] + z * B[2], w = x * N[0] + y * N[1] + z * N[2];
      Q[k * 6 + c * 2] = u; Q[k * 6 + c * 2 + 1] = v;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; if (w < lo) lo = w; if (w > hi) hi = w;
    }
    D[k * 2] = lo; D[k * 2 + 1] = hi;
    for (let c = 0; c < 3; c++) {
      const p = k * 6 + c * 2, q = k * 6 + ((c + 1) % 3) * 2, du = Math.abs(Q[q] - Q[p]), dv = Math.abs(Q[q + 1] - Q[p + 1]);
      cu[k * 3 + c] = Q[p]; cv[k * 3 + c] = Q[p + 1];
      wu[k * 3 + c] = du <= SNAP ? dv : 1e-3; wv[k * 3 + c] = dv <= SNAP ? du : 1e-3;
    }
  }
  if (u1 - u0 < 0.05 || v1 - v0 < 0.05) return;
  const wide = Math.max(WIDE, Math.sqrt(((u1 - u0) * (v1 - v0)) / 20000));
  const U = cuts(cu, wu, u0, u1, wide), V = cuts(cv, wv, v0, v1, wide), nu = U.length - 1, nv = V.length - 1;
  const G: Grid = { U, V, nu, nv, fill: new Float64Array(nu * nv) };
  const box = new Int32Array(m * 4);
  for (let k = 0, q = 0; k < m; k++, q += 6) {
    cover(G, Q[q], Q[q + 1], Q[q + 2], Q[q + 3], Q[q + 4], Q[q + 5]);
    box[k * 4] = find(U, Math.min(Q[q], Q[q + 2], Q[q + 4]) + 1e-4); box[k * 4 + 2] = find(U, Math.max(Q[q], Q[q + 2], Q[q + 4]) - 1e-4);
    box[k * 4 + 1] = find(V, Math.min(Q[q + 1], Q[q + 3], Q[q + 5]) + 1e-4); box[k * 4 + 3] = find(V, Math.max(Q[q + 1], Q[q + 3], Q[q + 5]) - 1e-4);
  }
  const full = new Uint8Array(nu * nv), over = new Map<number, number>();
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const c = j * nu + i, w = U[i + 1] - U[i], h = V[j + 1] - V[j], a = w * h, slack = Math.min(SLACK * a, GAP * Math.max(w, h)), f = G.fill[c];
    if (f >= a - slack) full[c] = 1;
    if (f > a + slack) over.set(c, 0);
  }
  if (over.size) {
    for (let k = 0, q = 0; k < m; k++, q += 6) {
      const x0 = Q[q], y0 = Q[q + 1], x1 = Q[q + 2], y1 = Q[q + 3], x2 = Q[q + 4], y2 = Q[q + 5], sg = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0) > 0 ? 1 : -1;
      for (let j = box[k * 4 + 1]; j <= box[k * 4 + 3]; j++) for (let i = box[k * 4]; i <= box[k * 4 + 2]; i++) {
        let bits = over.get(j * nu + i);
        if (bits === undefined) continue;
        for (let s = 0; s < SUB * SUB; s++) {
          const px = U[i] + ((U[i + 1] - U[i]) * ((s % SUB) + 0.5)) / SUB, py = V[j] + ((V[j + 1] - V[j]) * (((s / SUB) | 0) + 0.5)) / SUB;
          if (((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)) * sg >= -1e-9 && ((x2 - x1) * (py - y1) - (y2 - y1) * (px - x1)) * sg >= -1e-9 && ((x0 - x2) * (py - y2) - (y0 - y2) * (px - x2)) * sg >= -1e-9) bits |= 1 << s;
        }
        over.set(j * nu + i, bits);
      }
    }
    for (const [c, bits] of over) if (bits !== (1 << (SUB * SUB)) - 1) full[c] = 0;
  }
  const R = rects(full, G, LEAST);
  if (!R.length) return;
  const spent: number[] = [];
  for (let k = 0; k < m; k++) {
    let inside = true;
    for (let j = box[k * 4 + 1]; j <= box[k * 4 + 3] && inside; j++) for (let i = box[k * 4]; i <= box[k * 4 + 2]; i++) if (full[j * nu + i] !== 2) { inside = false; break; }
    if (inside) spent.push(L[k]);
  }
  const made = R.length / 2;
  if (spent.length <= made) return;
  for (const i of spent) used[i] = 1;
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < m; k++) { if (D[k * 2] < lo) lo = D[k * 2]; if (D[k * 2 + 1] > hi) hi = D[k * 2 + 1]; }
  const put = (u: number, v: number, w: number, o: number) => { for (let c = 0; c < 3; c++) out.t[o + c] = A[c] * u + B[c] * v + N[c] * w; };
  const quad = (a: number, b: number, c: number, d: number, w: number, flip: boolean, both: number) => {
    out.room(); let o = out.n * 9;
    put(a, b, w, o); put(flip ? a : c, flip ? d : b, w, o + 3); put(c, d, w, o + 6); out.two[out.n++] = both;
    out.room(); o = out.n * 9;
    put(a, b, w, o); put(c, d, w, o + 3); put(flip ? c : a, flip ? b : d, w, o + 6); out.two[out.n++] = both;
  };
  for (let r = 0; r < R.length; r += 4) {
    const a = U[R[r]], b = V[R[r + 1]], c = U[R[r + 2]], d = V[R[r + 3]];
    if (two && hi - lo > 0.005) { quad(a, b, c, d, lo, false, 0); quad(a, b, c, d, hi, true, 0); } else quad(a, b, c, d, lo, false, two ? 1 : 0);
  }
}

export interface Door { x: number; y: number; z: number; nx: number; nz: number; half: number; high: number }
const AROUND = 1, DEEP = 2;

function atDoors(S: Soup, doors: readonly Door[]) {
  const fixed = new Uint8Array(S.n), t = S.t;
  if (!doors.length) return fixed;
  for (let i = 0, o = 0; i < S.n; i++, o += 9) {
    const y0 = Math.min(t[o + 1], t[o + 4], t[o + 7]), y1 = Math.max(t[o + 1], t[o + 4], t[o + 7]);
    for (const d of doors) {
      if (y1 < d.y + 0.3 || y0 > d.y + d.high + 0.5) continue;
      let s0 = Infinity, s1 = -Infinity, a0 = Infinity, a1 = -Infinity;
      for (let k = o; k < o + 9; k += 3) {
        const dx = t[k] - d.x, dz = t[k + 2] - d.z, s = dz * d.nx - dx * d.nz, a = dx * d.nx + dz * d.nz;
        if (s < s0) s0 = s; if (s > s1) s1 = s; if (a < a0) a0 = a; if (a > a1) a1 = a;
      }
      if (s1 > -d.half - AROUND && s0 < d.half + AROUND && a1 > -DEEP && a0 < DEEP) { fixed[i] = 1; break; }
    }
  }
  return fixed;
}

export interface Job extends Soup { doors: Door[]; most: number }

export function compact(J: Job): Soup | null {
  if (J.n <= J.most) return null;
  const M = merge(J, atDoors(J, J.doors));
  if (M.n >= J.n) return null;
  if (M.n <= J.most) return M;
  const t = M.t, size = new Float64Array(M.n);
  for (let i = 0, o = 0; i < M.n; i++, o += 9) {
    const ux = t[o + 3] - t[o], uy = t[o + 4] - t[o + 1], uz = t[o + 5] - t[o + 2], vx = t[o + 6] - t[o], vy = t[o + 7] - t[o + 1], vz = t[o + 8] - t[o + 2];
    size[i] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  const idx = Uint32Array.from({ length: M.n }, (_, i) => i).sort((a, b) => size[b] - size[a] || a - b);
  const out = new Out(J.most);
  for (let k = 0; k < J.most; k++) out.copy(M, idx[k]);
  return { t: out.t, two: out.two, n: out.n };
}
