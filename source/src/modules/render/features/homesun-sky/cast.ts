


export const LAYERS = 8, LOW = 0.06, RISE = 0.27;
const BIT = 0.075;

export const CAST = {
  reach: 3, high: 0.65,
  full: 0.35,
  rays: 12,
  flat: 0.4, steep: 0.75,
  level: 0.2,
  spread: 0.24, lift: 0.22, width: 0.6,
  focus: 1.6,
  curve: 1.8,
  size: 0.55,
  near: 5, deep: 12, far: 0.7,
  trim: 0.12, sill: 0.4, low: 0.2,
  knee: 0.75, ease: 0.6,
  leaf: 0.15, through: 0.55,
};

export const OPEN = {
  reach: 0.62, full: 0.1,
  flat: 0.72, steep: 1.3, level: 0.45,
  spread: 0.55, lift: 0.35,
  curve: 1.5,
  glass: [4, 7],
  sides: [0.08, 0.3],
};

export interface Pane { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; space: number }
export interface Wall { x: number; z: number; hw: number; hd: number; yaw: number }
export interface Room { space: number; rings: number[][][] }
export interface Shape { pos: Float32Array; index: Uint32Array | Uint16Array | null; m: number[]; thin?: boolean; leafy?: boolean }

export interface CastJob {
  x0: number; z0: number; cell: number; nx: number; nz: number;
  y: number; clear: number;
  rooms: Room[]; walls: Wall[]; panes: Pane[]; shapes: Shape[];
  posts?: Wall[];
  cut: boolean;
}
export interface CastDone { shade: Uint8Array; ms: number }

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function fillRings(J: CastJob, rings: number[][][], put: (k: number) => void) {
  const xs: number[] = [];
  let lo = Infinity, hi = -Infinity;
  for (const p of rings[0]) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const j0 = Math.max(0, Math.ceil((lo - J.z0) / J.cell - 0.5)), j1 = Math.min(J.nz - 1, Math.floor((hi - J.z0) / J.cell - 0.5));
  for (let j = j0; j <= j1; j++) {
    const z = J.z0 + (j + 0.5) * J.cell;
    xs.length = 0;
    for (const r of rings) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
      const za = r[a][1], zb = r[b][1];
      if ((za > z) !== (zb > z)) xs.push(r[a][0] + ((z - za) / (zb - za)) * (r[b][0] - r[a][0]));
    }
    xs.sort((a, b) => a - b);
    for (let s = 0; s + 1 < xs.length; s += 2) {
      const i0 = Math.max(0, Math.ceil((xs[s] - J.x0) / J.cell - 0.5)), i1 = Math.min(J.nx - 1, Math.floor((xs[s + 1] - J.x0) / J.cell - 0.5));
      for (let i = i0; i <= i1; i++) put(j * J.nx + i);
    }
  }
}

function eachIn(J: CastJob, x0: number, z0: number, x1: number, z1: number, f: (k: number, x: number, z: number) => void) {
  const i0 = Math.max(0, Math.floor((x0 - J.x0) / J.cell)), i1 = Math.min(J.nx - 1, Math.floor((x1 - J.x0) / J.cell));
  const j0 = Math.max(0, Math.floor((z0 - J.z0) / J.cell)), j1 = Math.min(J.nz - 1, Math.floor((z1 - J.z0) / J.cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * J.nx + i, J.x0 + (i + 0.5) * J.cell, J.z0 + (j + 0.5) * J.cell);
}

const FINE = 4;

function voxelize(J: CastJob, S: Shape, cols: Uint32Array, low: number, top: number, fine?: { at: Int32Array; cover: Uint16Array }) {
  const { x0, z0, cell, nx, nz } = J, e = S.m, P = S.pos, I = S.index, inv = 1 / cell;
  const count = P.length / 3, W = new Float32Array(P.length);
  for (let v = 0; v < count; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    W[v * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12] - x0) * inv;
    W[v * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13] - J.y) / BIT;
    W[v * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14] - z0) * inv;
  }
  const hiBit = Math.min(31, Math.floor(top / BIT)), lo = low / BIT;
  const mark = fine ? (x: number, y: number, z: number) => {
    if (x < 0 || z < 0 || x >= nx || z >= nz || y < lo || y >= hiBit) return;
    const o = fine.at[(z | 0) * nx + (x | 0)];
    if (o < 0) return;
    const a = (x * FINE) & 3, b = (y * FINE) & 3, c = (z * FINE) & 3, q = (o + (y | 0)) * 3, V = fine.cover;
    V[q] |= 1 << (b * 4 + c); V[q + 1] |= 1 << (a * 4 + c); V[q + 2] |= 1 << (a * 4 + b);
  } : (x: number, y: number, z: number) => {
    if (x < 0 || z < 0 || x >= nx || z >= nz || y < lo || y >= hiBit) return;
    cols[(z | 0) * nx + (x | 0)] |= 1 << (y | 0);
  };
  const n = I ? I.length : count;
  for (let t = 0; t + 2 < n; t += 3) {
    const a = (I ? I[t] : t) * 3, b = (I ? I[t + 1] : t + 1) * 3, c = (I ? I[t + 2] : t + 2) * 3;
    const ax = W[a], ay = W[a + 1], az = W[a + 2];
    const ux = W[b] - ax, uy = W[b + 1] - ay, uz = W[b + 2] - az, vx = W[c] - ax, vy = W[c + 1] - ay, vz = W[c + 2] - az;
    const lx = Math.min(ax, ax + ux, ax + vx), hx = Math.max(ax, ax + ux, ax + vx);
    if (hx < 0 || lx >= nx) continue;
    const lz = Math.min(az, az + uz, az + vz), hz = Math.max(az, az + uz, az + vz);
    if (hz < 0 || lz >= nz) continue;
    const ly = Math.min(ay, ay + uy, ay + vy), hy = Math.max(ay, ay + uy, ay + vy);
    if (hy < lo || ly >= hiBit) continue;
    const span = Math.max(hx - lx, hz - lz, hy - ly);
    if (fine) {
      if (span < 0.2) { mark(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3); continue; }
      const lu = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz)), lv = Math.max(Math.abs(vx), Math.abs(vy), Math.abs(vz));
      const lw = Math.max(Math.abs(vx - ux), Math.abs(vy - uy), Math.abs(vz - uz));
      let ox = ax, oy = ay, oz = az, ex = ux, ey = uy, ez = uz, fx = vx, fy = vy, fz = vz;
      if (lu >= lv && lu >= lw) { ox = ax + vx; oy = ay + vy; oz = az + vz; ex = -vx; ey = -vy; ez = -vz; fx = ux - vx; fy = uy - vy; fz = uz - vz; }
      else if (lv >= lw) { ox = ax + ux; oy = ay + uy; oz = az + uz; ex = -ux; ey = -uy; ez = -uz; fx = vx - ux; fy = vy - uy; fz = vz - uz; }
      const L = Math.max(lu, lv, lw), gx = fx - ex, gy = fy - ey, gz = fz - ez;
      const nx2 = ey * fz - ez * fy, ny2 = ez * fx - ex * fz, nz2 = ex * fy - ey * fx;
      const tall = Math.sqrt(nx2 * nx2 + ny2 * ny2 + nz2 * nz2) / Math.max(1e-6, Math.sqrt(gx * gx + gy * gy + gz * gz));
      const rows = Math.max(1, Math.min(600, Math.ceil(tall * FINE * 1.3)));
      for (let i = 0; i <= rows; i++) {
        const f = i / rows, bx = ox + ex * f, by = oy + ey * f, bz = oz + ez * f;
        const s = Math.max(1, Math.min(1200, Math.ceil(L * f * FINE * 1.3))), q = f / s;
        for (let j = 0; j <= s; j++) mark(bx + gx * j * q, by + gy * j * q, bz + gz * j * q);
      }
      continue;
    }
    if (span < 0.5) { mark(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3); continue; }
    const s = Math.min(400, Math.ceil(span * 1.8)), q = 1 / s;
    for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) {
      const f = i * q, g = j * q;
      mark(ax + ux * f + vx * g, ay + uy * f + vy * g, az + uz * f + vz * g);
    }
  }
}

function inset(space: Int16Array, nx: number, nz: number, most: number) {
  const d = new Uint8Array(space.length).fill(most);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, s = space[k];
    if (s < 0) { d[k] = 0; continue; }
    if ((i > 0 && space[k - 1] !== s) || (i < nx - 1 && space[k + 1] !== s) || (j > 0 && space[k - nx] !== s) || (j < nz - 1 && space[k + nx] !== s)) d[k] = 1;
  }
  for (let j = 1; j < nz; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; d[k] = Math.min(d[k], d[k - 1] + 1, d[k - nx] + 1); }
  for (let j = nz - 2; j >= 0; j--) for (let i = nx - 2; i > 0; i--) { const k = j * nx + i; d[k] = Math.min(d[k], d[k + 1] + 1, d[k + nx] + 1); }
  return d;
}

const MOST = 4;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ONES = Uint8Array.from({ length: 65536 }, (_, v) => { let n = 0; for (; v; v &= v - 1) n++; return n; });

function slender(J: CastJob, cols: Uint32Array, airy: Uint32Array, low: number, top: number) {
  const { nx, nz, cell } = J, N = nx * nz, r = Math.max(1, Math.round(0.24 / cell)), w = 2 * r + 1;
  const was = cols.slice(), body = new Uint32Array(N), thin = new Uint32Array(N), topBit = Math.min(31, Math.floor(top / BIT));
  const at = new Int32Array(N).fill(-1);
  let n = 0;
  for (let k = 0; k < N; k++) if (was[k] | airy[k]) { at[k] = n; n += 32; }
  const cover = new Uint16Array(n * 3), block = new Float32Array(n);
  for (const S of J.shapes) if (!S.thin && !S.leafy) voxelize(J, S, cols, low, top, { at, cover });
  const cx = new Float32Array(n), cy = new Float32Array(n), cz = new Float32Array(n);
  for (let o = 0; o < n; o++) { cx[o] = ONES[cover[o * 3]] / 16; cy[o] = ONES[cover[o * 3 + 1]] / 16; cz[o] = ONES[cover[o * 3 + 2]] / 16; }
  const all = new Uint32Array(N);
  for (let k = 0; k < N; k++) {
    all[k] = was[k] | airy[k];
    if (airy[k]) for (let b = 0; b < topBit; b++) if (airy[k] & (1 << b)) { const o = at[k] + b; cx[o] = Math.max(cx[o], 0.7); cy[o] = Math.max(cy[o], 0.7); cz[o] = Math.max(cz[o], 0.7); }
  }
  const px = new Float32Array(w * 32), pz = new Float32Array(w * 32), around = new Int32Array(w * w), am = new Uint32Array(w * w);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    if (!all[k]) continue;
    px.fill(0); pz.fill(0);
    for (let v = 0; v < w; v++) for (let u = 0; u < w; u++) {
      const ii = i + u - r, jj = j + v - r, q = v * w + u;
      am[q] = 0;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const c = jj * nx + ii, m = (am[q] = all[c]), o = (around[q] = at[c]);
      if (!m) continue;
      for (let b = 0; b < topBit; b++) if (m & (1 << b)) {
        px[v * 32 + b] += cx[o + b]; pz[u * 32 + b] += cz[o + b];
      }
    }
    for (let b = 0; b < topBit; b++) {
      if (!(all[k] & (1 << b))) continue;
      const b0 = Math.max(0, b - r), b1 = Math.min(topBit - 1, b + r), mask = ((1 << (b1 - b0 + 1)) - 1) << b0;
      let fx = 0, fz = 0, fy = 0;
      for (let u = 0; u < w; u++) for (let t = b0; t <= b1; t++) { fx += Math.min(1, px[u * 32 + t]); fz += Math.min(1, pz[u * 32 + t]); }
      for (let q = 0; q < w * w; q++) if (am[q] & mask) {
        let f = 0;
        for (let t = b0; t <= b1; t++) if (am[q] & (1 << t)) f += cy[around[q] + t];
        fy += Math.min(1, f);
      }
      if (Math.max(fx, fy, fz) >= 0.5 * w * w) body[k] |= 1 << b; else thin[k] |= was[k] & (1 << b);
    }
  }
  for (let pass = 0; pass < r; pass++) {
    const prev = body.slice();
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (!thin[k]) continue;
      let g = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) g |= prev[k + v * nx + u];
      g = (g | (g << 1) | (g >>> 1)) & thin[k];
      body[k] |= g; thin[k] &= ~g;
    }
  }
  for (let k = 0; k < N; k++) {
    if (!thin[k]) continue;
    for (let b = 0; b < topBit; b++) {
      if (!(thin[k] & (1 << b))) continue;
      const o = at[k] + b, a = cx[o], c = cy[o], d = cz[o];
      const mid = a + c + d - Math.max(a, c, d) - Math.min(a, c, d);
      block[o] = Math.min(0.7, mid);
    }
    cols[k] &= ~thin[k]; airy[k] |= thin[k];
  }
  return { at, block, thin };
}

export function castShade(J: CastJob): CastDone {
  const t0 = performance.now(), C = CAST, O = OPEN, { nx, nz, cell, x0, z0 } = J, N = nx * nz;
  const out = new Uint8Array(N * LAYERS);

  const lit = new Set(J.panes.map((p) => p.space));
  const space = new Int16Array(N).fill(-1);
  for (const r of J.rooms) if (lit.has(r.space)) fillRings(J, r.rings, (k) => { if (space[k] < 0) space[k] = r.space; });
  const inBox = (w: Wall, f: (k: number) => void) => {
    const c = Math.cos(w.yaw), s = Math.sin(w.yaw), r = Math.hypot(w.hw, w.hd);
    eachIn(J, w.x - r, w.z - r, w.x + r, w.z + r, (k, x, z) => {
      const dx = x - w.x, dz = z - w.z;
      if (Math.abs(dx * c - dz * s) < w.hw && Math.abs(dx * s + dz * c) < w.hd) f(k);
    });
  };
  for (const w of J.walls) inBox(w, (k) => (space[k] = -1));

  const top = Math.min(2.35, J.clear - 0.2), cols = new Uint32Array(N), airy = new Uint32Array(N);
  const leafy = new Uint32Array(N);
  for (const S of J.shapes) voxelize(J, S, S.leafy ? leafy : S.thin ? airy : cols, C.low, top);
  const edge = inset(space, nx, nz, 20), trim = Math.max(1, Math.round(C.trim / cell)), shallow = Math.round(0.3 / cell);
  const was = cols.slice();
  for (let k = 0; k < N; k++) {
    if (edge[k] <= trim) { cols[k] = airy[k] = leafy[k] = 0; continue; }
    if (edge[k] > shallow || !was[k]) continue;
    const i = k % nx, j = (k / nx) | 0;
    let deep = 0;
    for (let v = Math.max(0, j - shallow); v <= Math.min(nz - 1, j + shallow); v++) for (let u = Math.max(0, i - shallow); u <= Math.min(nx - 1, i + shallow); u++) {
      const q = v * nx + u;
      if (edge[q] > shallow && space[q] === space[k]) deep |= was[q];
    }
    cols[k] = was[k] & (deep | (deep << 1) | (deep >>> 1));
  }
  const sheer = airy.slice(), bars = slender(J, cols, airy, C.low, top);
  for (let k = 0; k < N; k++) airy[k] |= leafy[k];
  const solid = 0xffffffff >>> (32 - Math.min(31, Math.floor(top / BIT)));
  for (const w of J.posts ?? []) inBox(w, (k) => { if (space[k] >= 0) cols[k] = solid; });
  for (const p of J.panes) {
    let from = 0;
    for (; from < 1.2; from += cell) {
      const i = Math.floor((p.x + p.nx * from - x0) / cell), j = Math.floor((p.z + p.nz * from - z0) / cell);
      if (i < 0 || j < 0 || i >= nx || j >= nz || space[j * nx + i] === p.space) break;
    }
    const r = p.w / 2 + 0.6 + from;
    eachIn(J, p.x - r, p.z - r, p.x + r, p.z + r, (k, x, z) => {
      const dx = x - p.x, dz = z - p.z, ahead = dx * p.nx + dz * p.nz, side = Math.abs(dz * p.nx - dx * p.nz);
      if (ahead < from + C.sill && ahead > -0.5 && side < p.w / 2 + 0.35) cols[k] = airy[k] = 0;
    });
  }

  const B = Math.max(1, Math.round(0.4 / cell)), bx = Math.ceil(nx / B), bz = Math.ceil(nz / B), M = bx * bz;
  const src = new Float32Array(M * MOST * 8), share = new Float32Array(M * MOST), gain = new Float32Array(M), bspace = new Int16Array(M).fill(-1);
  const filled = new Uint32Array(M);
  let open = new Float32Array(M);
  const along: ({ p: Pane; to: number }[] | undefined)[] = new Array(M * MOST);
  const sees = (x: number, z: number, p: Pane) => {
    const tx = p.x + p.nx * 0.3 - x, tz = p.z + p.nz * 0.3 - z, d = Math.hypot(tx, tz), steps = Math.ceil(d / (cell * 2));
    let miss = 0;
    for (let s = 1; s < steps; s++) {
      const f = s / steps;
      if (d * (1 - f) < 0.5) break;
      const i = Math.floor((x + tx * f - x0) / cell), j = Math.floor((z + tz * f - z0) / cell);
      if (i < 0 || j < 0 || i >= nx || j >= nz) return true;
      if (space[j * nx + i] !== p.space && ++miss > 2) return false;
    }
    return true;
  };
  for (let bj = 0; bj < bz; bj++) for (let bi = 0; bi < bx; bi++) {
    const m = bj * bx + bi;
    let at = -1, best = 1e9, any = 0;
    for (let j = bj * B; j < Math.min(nz, bj * B + B); j++) for (let i = bi * B; i < Math.min(nx, bi * B + B); i++) {
      const k = j * nx + i;
      any |= cols[k] | airy[k];
      if (space[k] < 0) continue;
      const d = Math.abs(i - bi * B - B / 2) + Math.abs(j - bj * B - B / 2);
      if (d < best) { best = d; at = k; }
    }
    filled[m] = any;
    if (at < 0) continue;
    const s = (bspace[m] = space[at]), x = x0 + ((at % nx) + 0.5) * cell, z = z0 + (Math.floor(at / nx) + 0.5) * cell;
    let total = 0, closest = 1e9;
    const sides: { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; all: number; light: number; glass: number; list: { p: Pane; v: number }[] }[] = [];
    for (const p of J.panes) {
      if (p.space !== s) continue;
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1e-3, face = (dx * p.nx + dz * p.nz) / d;
      if (face < -0.05 || d > 16 || !sees(x, z, p)) continue;
      const v = (Math.min(6, p.w * p.h) * (0.25 + 0.75 * Math.max(0, face))) / (d * d + 2);
      total += v; closest = Math.min(closest, d);
      let q = sides.find((e) => e.nx * p.nx + e.nz * p.nz > 0.7);
      if (!q) sides.push((q = { x: 0, y: 0, z: 0, nx: p.nx, nz: p.nz, w: 0, h: 0, all: 0, light: 0, glass: 0, list: [] }));
      q.light += v; q.glass += p.w; q.list.push({ p, v });
      const u = v ** C.focus;
      q.x += p.x * u; q.y += p.y * u; q.z += p.z * u; q.w += p.w * u; q.h += p.h * u; q.all += u;
    }
    sides.sort((p, q) => q.all - p.all);
    let wide = 0;
    if (total > 0) {
      let main = 0, glass = 0;
      for (const e of sides) { main = Math.max(main, e.light); glass += (e.glass * e.light) / total; }
      wide = open[m] = Math.max(smooth(O.sides[0], O.sides[1], 1 - main / total), smooth(O.glass[0], O.glass[1], glass));
    }
    for (let q = 0; q < Math.min(MOST, sides.length); q++) {
      const e = sides[q], o = (m * MOST + q) * 8;
      src[o] = e.x / e.all; src[o + 1] = e.y / e.all; src[o + 2] = e.z / e.all; src[o + 3] = e.nx; src[o + 4] = e.nz; src[o + 5] = e.w / e.all; src[o + 6] = e.h / e.all;
      share[m * MOST + q] = mix(e.all / sides[0].all, e.light / sides[0].light, wide);
      if (wide > 0) {
        const key = (p: Pane) => p.z * e.nx - p.x * e.nz;
        let to = 0;
        along[m * MOST + q] = e.list.sort((a, b) => key(a.p) - key(b.p)).map(({ p, v }) => ({ p, to: (to += v / e.light) }));
      }
    }
    if (total > 0) gain[m] = 1 - (1 - C.far) * smooth(C.near, C.deep, closest);
  }

  for (let pass = 0; pass < 3; pass++) {
    const prev = open; open = prev.slice();
    for (let m = 0; m < M; m++) {
      if (gain[m] <= 0) continue;
      let a = prev[m] * 2, n = 2;
      const i = m % bx;
      for (const q of [i > 0 ? m - 1 : -1, i < bx - 1 ? m + 1 : -1, m - bx, m + bx]) if (q >= 0 && q < M && gain[q] > 0 && bspace[q] === bspace[m]) { a += prev[q]; n++; }
      open[m] = a / n;
    }
  }

  const R = Math.ceil(C.reach / (B * cell)), near = new Uint32Array(M);
  for (let bj = 0; bj < bz; bj++) for (let bi = 0; bi < bx; bi++) {
    const m = bj * bx + bi;
    if (gain[m] <= 0) continue;
    let any = 0;
    for (let j = Math.max(0, bj - R); j <= Math.min(bz - 1, bj + R); j++) for (let i = Math.max(0, bi - R); i <= Math.min(bx - 1, bi + R); i++) {
      const q = j * bx + i;
      if (filled[q] && bspace[q] === bspace[m] && (i - bi) ** 2 + (j - bj) ** 2 <= (R + 1) ** 2) any |= filled[q];
    }
    near[m] = any;
  }

  const K = C.rays, steps = Math.ceil(C.reach / (cell * 0.9)), dt = C.reach / steps;
  const fade = Float32Array.from({ length: steps + 1 }, (_, s) => 1 - smooth(C.reach * C.full, C.reach, s * dt));
  const fadeOpen = Float32Array.from({ length: steps + 1 }, (_, s) => 1 - smooth(C.reach * O.full, C.reach, s * dt));
  const offsets = (n: number) => {
    const across = new Float32Array(n), up = new Float32Array(n), turn = new Float32Array(n), slot = new Float32Array(n);
    for (let r = 0; r < n; r++) {
      slot[r] = (r + 0.5) / n;
      across[r] = ((r * 0.618034 + 0.31) % 1) - 0.5;
      up[r] = ((r * 0.754878 + 0.17) % 1) - 0.5;
      turn[r] = (((r * 0.56984 + 0.53) % 1) - 0.5) * 2;
    }
    return { n, across, up, turn, slot };
  };
  const few = offsets(K), many = offsets(K * 2);
  const rdx = new Float32Array(K * 2), rdz = new Float32Array(K * 2), rdist = new Float32Array(K * 2), rpy = new Float32Array(K * 2);

  const area = new Map<number, number>();
  for (const r of J.rooms) {
    let a = 0; const g = r.rings[0];
    for (let i = 0, j = g.length - 1; i < g.length; j = i++) a += g[j][0] * g[i][1] - g[i][0] * g[j][1];
    area.set(r.space, (area.get(r.space) ?? 0) + Math.abs(a) / 2);
  }
  const val = new Float32Array(N * LAYERS), known = new Uint8Array(N * LAYERS);
  const topBit = Math.min(31, Math.floor(top / BIT));
  const band = Math.max(1, Math.round(RISE / BIT));

  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, s = space[k];
    if (s < 0) continue;
    let m = ((j / B) | 0) * bx + ((i / B) | 0);
    if (bspace[m] !== s) {
      const bi = (i / B) | 0, bj = (j / B) | 0;
      for (const q of [m - 1, m + 1, m - bx, m + bx]) if (q >= 0 && q < M && Math.abs((q % bx) - bi) <= 1 && Math.abs(((q / bx) | 0) - bj) <= 1 && bspace[q] === s) { m = q; break; }
      if (bspace[m] !== s) continue;
    }
    const any = near[m];
    const coarse = (i & 1) === 1 || (j & 1) === 1;
    known[k * LAYERS] = 1;
    if (!coarse) known.fill(1, k * LAYERS, k * LAYERS + LAYERS);
    if (!any) continue;
    const x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
    let sum = 0;
    for (let q = 0; q < MOST; q++) sum += share[m * MOST + q];
    const wide = along[m * MOST] ? open[m] : 0, { n: rays, across, up, turn, slot } = wide > 0.5 ? many : few;
    const spread = mix(C.spread, O.spread, wide), lift = mix(C.lift, O.lift, wide), curve = mix(C.curve, O.curve, wide);
    const F = wide > 0.5 ? fadeOpen : fade, depth = gain[m];
    for (let r = 0; r < rays; r++) {
      let want = slot[r] * sum, q = 0;
      while (q < MOST - 1 && share[m * MOST + q + 1] > 0 && want > share[m * MOST + q]) want -= share[m * MOST + q++];
      const e = (m * MOST + q) * 8, off = across[r] * Math.min(src[e + 5], 3) * C.width;
      let tx = src[e] - src[e + 4] * off, tz = src[e + 2] + src[e + 3] * off, ty = src[e + 1] + (0.15 + up[r] * 0.6) * src[e + 6];
      if (wide > 0) {
        const list = along[m * MOST + q]!, t = Math.min(0.999, want / share[m * MOST + q]);
        let a = 0;
        while (a < list.length - 1 && list[a].to < t) a++;
        const { p, to } = list[a], from = a ? list[a - 1].to : 0, o = ((t - from) / Math.max(1e-6, to - from) - 0.5) * p.w;
        tx = mix(tx, p.x - p.nz * o, wide); tz = mix(tz, p.z + p.nx * o, wide); ty = mix(ty, p.y + (0.15 + up[r] * 0.6) * p.h, wide);
      }
      let dx = tx - x, dz = tz - z;
      const d = Math.hypot(dx, dz) || 1e-3;
      dx /= d; dz /= d;
      const c = Math.cos(turn[r] * spread), sn = Math.sin(turn[r] * spread);
      rdx[r] = dx * c - dz * sn; rdz[r] = dx * sn + dz * c; rdist[r] = d;
      rpy[r] = ty;
    }
    const col = cols[k], fit = Math.min(1, Math.max(0.55, (C.size * Math.sqrt(area.get(s) ?? 30)) / C.reach));
    for (let L = 0; L < (coarse ? 1 : LAYERS); L++) {
      let b = Math.floor((LOW + L * RISE) / BIT);
      if (L > 0) {
        const lo = Math.max(0, b - 1), hi = Math.min(topBit, b + band);
        let t = -1;
        for (let v = lo; v < hi; v++) if (col & (1 << v)) t = v;
        if (t >= 0) {
          while (t < topBit && col & (1 << (t + 1))) t++;
          if (t >= hi + 2) { known[k * LAYERS + L] = 2; continue; }
          b = t + 1;
        }
      }
      if (b >= topBit || !(any >>> b)) continue;
      const y = b * BIT + BIT / 2, high = smooth(0.1, 1.2, y), span = fit * (1 - (1 - C.high) * high) * mix(1, O.reach, wide);
      const least = mix(mix(C.flat, O.flat, wide), mix(C.level, O.level, wide), high), most = mix(C.steep - 0.35 * high, O.steep - 0.5 * high, wide);
      let occ = 0;
      for (let r = 0; r < rays; r++) {
        const d = rdist[r];
        const rise = Math.min(most, Math.max(least, (rpy[r] - y) / d)) + up[r] * 2 * lift;
        const sx = (rdx[r] * dt) / cell, sz = (rdz[r] * dt) / cell, sy = (Math.max(0.02, rise) * dt) / BIT;
        const lim = Math.min(Math.floor(steps * span), Math.floor(d / dt)), inv = 1 / span;
        let px = i + 0.5, pz = j + 0.5, py = b + 0.5, got = 0, pass = 1, last = -1;
        for (let st = 1; st <= lim; st++) {
          px += sx; pz += sz; py += sy;
          if (px < 0 || pz < 0 || px >= nx || pz >= nz || py >= topBit) break;
          const c = (pz | 0) * nx + (px | 0);
          if (space[c] !== s) break;
          const bit = 1 << (py | 0);
          if (cols[c] & bit) { got += pass * F[Math.min(steps, (st * inv) | 0)]; break; }
          if (airy[c] & bit) {
            const id = c * 32 + (py | 0);
            if (id === last) continue;
            last = id;
            let a = bars.thin[c] & bit ? bars.block[bars.at[c] + (py | 0)] : 0;
            if (sheer[c] & bit) a = Math.max(a, 0.3);
            else if (leafy[c] & bit && pass > C.through) a = Math.max(a, C.leaf);
            got += pass * a * F[Math.min(steps, (st * inv) | 0)];
            pass *= 1 - a;
            if (pass < 0.3) break;
          }
        }
        occ += got;
      }
      const v = (1 - (1 - Math.min(1, occ / rays)) ** curve) * depth;
      val[k * LAYERS + L] = v > C.knee ? C.knee + (v - C.knee) * C.ease : v;
    }
  }

  let i0 = nx, i1 = 0, j0 = nz, j1 = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (space[j * nx + i] >= 0) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  const box = [Math.max(2, i0 - 6), Math.max(2, j0 - 6), Math.min(nx - 3, i1 + 6), Math.min(nz - 3, j1 + 6)];
  const plane = new Float32Array(N), tmp = new Float32Array(N), has = new Uint8Array(N);
  const rim = 2.5 / cell;
  for (let L = 0; L < LAYERS && i1 >= i0; L++) {
    for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) {
      const k = j * nx + i;
      plane[k] = val[k * LAYERS + L]; has[k] = known[k * LAYERS + L] === 1 ? 1 : 0;
    }
    if (L > 0) {
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (has[k] || space[k] < 0 || known[k * LAYERS + L] === 2) continue;
        let a = 0, n = 0;
        for (let v = 0; v <= (j & 1); v++) for (let u = 0; u <= (i & 1); u++) {
          const ii = (i & ~1) + u * 2, jj = (j & ~1) + v * 2;
          if (ii >= nx || jj >= nz) continue;
          const q = jj * nx + ii;
          if (known[q * LAYERS + L] === 1 && space[q] === space[k]) { a += plane[q]; n++; }
        }
        if (n) { plane[k] = a / n; has[k] = 1; }
      }
      grow(plane, has, space, true, nx, box, 6);
    }
    for (let pass = 0; pass < 2; pass++) blur(plane, tmp, space, nx, box);
    for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) has[j * nx + i] = space[j * nx + i] >= 0 ? 1 : 0;
    grow(plane, has, space, false, nx, box, 5);
    for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) {
      const k = j * nx + i, f = J.cut ? smooth(0, rim, Math.min(i, j, nx - 1 - i, nz - 1 - j)) : 1;
      out[k * LAYERS + L] = Math.round(Math.min(1, plane[k] * f) * 255);
    }
  }
  return { shade: out, ms: performance.now() - t0 };
}

function grow(v: Float32Array, has: Uint8Array, space: Int16Array, within: boolean, nx: number, box: number[], passes: number) {
  const D = [-1, 1, -nx, nx];
  const open = (k: number) => !has[k] && (space[k] >= 0) === within;
  let front: number[] = [];
  const reach = (k: number, into: number[]) => {
    for (let o = 0; o < 4; o++) {
      const q = k + D[o], i = q % nx, j = (q / nx) | 0;
      if (i < box[0] || i > box[2] || j < box[1] || j > box[3] || !open(q) || (within && space[q] !== space[k])) continue;
      has[q] = 2; into.push(q);
    }
  };
  for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) if (has[j * nx + i] === 1) reach(j * nx + i, front);
  for (let p = 0; p < passes && front.length; p++) {
    for (const k of front) {
      let a = 0, n = 0;
      for (let o = 0; o < 4; o++) { const q = k + D[o]; if (has[q] === 1 && (!within || space[q] === space[k])) { a += v[q]; n++; } }
      v[k] = n ? a / n : 0;
    }
    for (const k of front) has[k] = 1;
    const next: number[] = [];
    if (p + 1 < passes) for (const k of front) reach(k, next);
    front = next;
  }
}

function blur(v: Float32Array, t: Float32Array, space: Int16Array, nx: number, box: number[]) {
  const run = (src: Float32Array, dst: Float32Array, d: number) => {
    for (let j = box[1]; j <= box[3]; j++) for (let i = box[0]; i <= box[2]; i++) {
      const k = j * nx + i, s = space[k];
      if (s < 0) { dst[k] = 0; continue; }
      let a = src[k] * 6, w = 6;
      for (let o = -2; o <= 2; o++) {
        if (!o) continue;
        const q = k + o * d;
        if (space[q] !== s) continue;
        const g = o === 1 || o === -1 ? 4 : 1.5;
        a += src[q] * g; w += g;
      }
      dst[k] = a / w;
    }
  };
  run(v, t, 1); run(t, v, nx);
}
