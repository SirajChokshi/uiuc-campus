
export const FORM = 2;
type V3 = [number, number, number];

export interface Part {
  P: Float32Array; N: Float32Array; idx: Uint16Array | Uint32Array;
  thin: boolean;
  out?: Float32Array;
}

interface Scale { c: V3; h: V3; texel: number; cell: number; reach: number }

const FACES = 6;

const DIRS: V3[] = [];
for (const [el, n, turn] of [[-12, 3, 30], [18, 4, 22.5], [48, 3, 30], [75, 2, 45]]) for (let i = 0; i < n; i++) for (const s of [1, -1]) {
  const e = (el * Math.PI) / 180, a = ((turn + (180 * i) / n) * Math.PI) / 180;
  DIRS.push([s * Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]);
}

export function trace(parts: Part[], head: { x: number; y: number; z: number }) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  let total = 0;
  for (const p of parts) {
    const P = p.P;
    p.out = new Float32Array((P.length / 3) * FORM).fill(1); total += P.length / 3;
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  }
  if (!total || !(hi[0] - lo[0] < 4 && hi[1] - lo[1] < 4 && hi[2] - lo[2] < 4)) return;
  const c = lo.map((v, k) => (v + hi[k]) / 2) as V3, h = lo.map((v, k) => (hi[k] - v) / 2 + 0.05) as V3, dense = total > 12000;
  const body = field({ c, h, texel: 0.02, cell: 0.03, reach: 0.45 });
  solve(body, parts, null);
  if (hi[1] < head.y + 0.05 || lo[1] > head.y) return;
  const face = field({ c: [head.x, head.y + 0.02, head.z - 0.01], h: [0.15, 0.2, 0.18], texel: dense ? 0.006 : 0.008, cell: dense ? 0.011 : 0.014, reach: 0.12 });
  const sat = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
  solve(face, parts, (x, y) => 0.9 * sat((y - head.y + 0.17) / 0.1) * sat((0.14 - Math.abs(x - head.x)) / 0.04));
}

interface Field extends Scale {
  inv: number; q: number; X: number; Y: number; Z: number;
  grid: Int32Array;
  S: Float32Array; at: Int32Array; m: number;
}

function field(sc: Scale): Field {
  const q = 1 / sc.cell, [X, Y, Z] = sc.h.map((e) => Math.ceil(2 * e * q) + 1);
  return { ...sc, inv: 1 / sc.texel, q, X, Y, Z, grid: new Int32Array(X * Y * Z * FACES).fill(-1), S: new Float32Array(2048 * 7), at: new Int32Array(2048), m: 0 };
}

const facing = (x: number, y: number, z: number) => {
  const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z);
  return a > b && a > c ? +(x < 0) : b > c ? 2 + +(y < 0) : 4 + +(z < 0);
};

type Share = ((x: number, y: number) => number) | null;

function solve(F: Field, parts: Part[], share: Share) {
  for (const p of parts) gather(F, p, share);
  if (!F.m) return;
  const S = F.S, push = F.texel * 1.4;
  for (let a = 0; a < F.m * 7; a += 7) {
    const w = 1 / S[a + 6], l = 1 / (Math.hypot(S[a + 3], S[a + 4], S[a + 5]) || 1);
    for (let k = 0; k < 3; k++) { S[a + 3 + k] *= l; S[a + k] = S[a + k] * w + S[a + 3 + k] * push; }
  }
  const cover = { pts: new Float32Array(3 * 8192), n: 0, taken: occupancy(F) };
  for (const p of parts) sprinkle(F, p, cover);
  const A = new Float32Array(F.m * FORM * 2), span = Math.ceil(2 * (Math.hypot(...F.h) + push * 2) * F.inv) + 4, depth = new Float32Array(span * span);
  for (const d of DIRS) look(F, d, cover.pts, cover.n, depth, A);
  const R = settle(F, A);
  for (const p of parts) spread(F, p, R, share);
}

function gather(F: Field, { P, N }: Part, share: Share) {
  const [cx, cy, cz] = F.c, [hx, hy, hz] = F.h, { q, X, Y, grid } = F;
  for (let j = 0; j < P.length; j += 3) {
    const x = P[j] - cx, y = P[j + 1] - cy, z = P[j + 2] - cz;
    if (share && (Math.abs(x) >= hx || Math.abs(y) >= hy || Math.abs(z) >= hz || share(P[j], P[j + 1]) <= 0)) continue;
    const nx = N[j], ny = N[j + 1], nz = N[j + 2];
    const g = (((((z + hz) * q) | 0) * Y + (((y + hy) * q) | 0)) * X + (((x + hx) * q) | 0)) * FACES + facing(nx, ny, nz);
    if (grid[g] < 0) {
      if (F.m === F.at.length) {
        const S = new Float32Array(F.S.length * 2), at = new Int32Array(F.at.length * 2);
        S.set(F.S); at.set(F.at); F.S = S; F.at = at;
      }
      F.at[F.m] = g; grid[g] = F.m++;
    }
    const S = F.S, a = grid[g] * 7;
    S[a] += x; S[a + 1] += y; S[a + 2] += z; S[a + 3] += nx; S[a + 4] += ny; S[a + 5] += nz; S[a + 6]++;
  }
}

function occupancy(F: Field) {
  const k = F.inv * 0.8, [X, Y, Z] = F.h.map((e) => Math.ceil(2 * e * k) + 1);
  return { k, X, Y, cells: new Uint8Array(X * Y * Z) };
}

function sprinkle(F: Field, { P, idx, thin }: Part, out: { pts: Float32Array; n: number; taken: ReturnType<typeof occupancy> }) {
  const [cx, cy, cz] = F.c, [hx, hy, hz] = F.h, inv = F.inv, T = out.taken;
  const add = (x: number, y: number, z: number) => {
    if (Math.abs(x) >= hx || Math.abs(y) >= hy || Math.abs(z) >= hz) return;
    if (out.n === out.pts.length) { const more = new Float32Array(out.n * 2); more.set(out.pts); out.pts = more; }
    out.pts[out.n] = x; out.pts[out.n + 1] = y; out.pts[out.n + 2] = z; out.n += 3;
  };
  for (let t = 0; t + 2 < idx.length; t += thin ? 6 : 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, d = idx[t + 2] * 3, x = P[a] - cx, y = P[a + 1] - cy, z = P[a + 2] - cz;
    if (Math.abs(x) >= hx || Math.abs(y) >= hy || Math.abs(z) >= hz) continue;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2];
    const e = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz) * inv * inv;
    if (e < 1.2) {
      const o = ((((z + hz) * T.k) | 0) * T.Y + (((y + hy) * T.k) | 0)) * T.X + (((x + hx) * T.k) | 0);
      if (T.cells[o] < 2) { T.cells[o]++; add(x + (ux + vx) / 3, y + (uy + vy) / 3, z + (uz + vz) / 3); }
      continue;
    }
    const k = Math.min(10, Math.ceil(Math.sqrt(e) * 1.3));
    for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) {
      const s = (i + 0.33) / k, r = (j + 0.33) / k;
      add(x + ux * s + vx * r, y + uy * s + vy * r, z + uz * s + vz * r);
    }
  }
}

function look(F: Field, [dx, dy, dz]: V3, pts: Float32Array, np: number, Z: Float32Array, A: Float32Array) {
  const [hx, hy, hz] = F.h, inv = F.inv, S = F.S, pad = F.texel * 3;
  const rr = Math.hypot(dx, dz), ux = -dz / rr, uz = dx / rr, vx = dy * uz, vy = -rr, vz = -dy * ux;
  const eu = Math.abs(ux) * hx + Math.abs(uz) * hz + pad, ev = Math.abs(vx) * hx + Math.abs(vy) * hy + Math.abs(vz) * hz + pad;
  const W = Math.ceil(2 * eu * inv) + 2;
  Z.fill(-1e9, 0, W * (Math.ceil(2 * ev * inv) + 2));
  for (let i = 0; i < np; i += 3) {
    const x = pts[i], y = pts[i + 1], z = pts[i + 2];
    const o = (((x * vx + y * vy + z * vz + ev) * inv) | 0) * W + (((x * ux + z * uz + eu) * inv) | 0), w = x * dx + y * dy + z * dz;
    if (w > Z[o]) Z[o] = w;
  }
  const far = 1 / F.reach, bias = F.texel, top = Math.max(0, dy - 0.2);
  for (let a = 0, b = 0; a < F.m * 7; a += 7, b += FORM * 2) {
    const w = S[a + 3] * dx + S[a + 4] * dy + S[a + 5] * dz;
    if (w <= (top > 0 ? -0.3 : 0)) continue;
    const x = S[a], y = S[a + 1], z = S[a + 2];
    const gap = Z[(((x * vx + y * vy + z * vz + ev) * inv) | 0) * W + (((x * ux + z * uz + eu) * inv) | 0)] - (x * dx + y * dy + z * dz) - bias;
    const g = gap * far, pass = g <= 0 || g > 1 ? 1 : g * g;
    if (w > 0) { A[b] += w * pass; A[b + 1] += w; }
    if (top > 0) { const l = (w + 0.6) * top; A[b + 2] += l * pass; A[b + 3] += l; }
  }
}

const NEAR = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function settle(F: Field, A: Float32Array) {
  let R = new Float32Array(F.m * FORM);
  for (let s = 0; s < F.m; s++) {
    const b = s * FORM * 2, r = s * FORM, open = A[b + 1] > 0 ? A[b] / A[b + 1] : 1;
    R[r] = open;
    R[r + 1] = (A[b + 2] + 0.15 * open) / (A[b + 3] + 0.3);
  }
  const steps = NEAR.map(([x, y, z]) => (x + y * F.X + z * F.X * F.Y) * FACES);
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(R.length);
    for (let s = 0; s < F.m; s++) {
      const r = s * FORM;
      for (let k = 0; k < FORM; k++) next[r + k] = R[r + k] * 2;
      let w = 2;
      for (const st of steps) {
        const g = F.at[s] + st, o = g >= 0 && g < F.grid.length ? F.grid[g] : -1;
        if (o < 0) continue;
        w++;
        for (let k = 0; k < FORM; k++) next[r + k] += R[o * FORM + k];
      }
      for (let k = 0; k < FORM; k++) next[r + k] /= w;
    }
    R = next;
  }
  return R;
}

function spread(F: Field, p: Part, R: Float32Array, share: Share) {
  const { P, N } = p, out = p.out!;
  const [cx, cy, cz] = F.c, [hx, hy, hz] = F.h, { q, X, Y, Z, grid } = F, acc = new Float64Array(FORM);
  for (let j = 0; j < P.length; j += 3) {
    const x = P[j] - cx, y = P[j + 1] - cy, z = P[j + 2] - cz;
    let t = 1;
    if (share) { if (Math.abs(x) >= hx || Math.abs(y) >= hy || Math.abs(z) >= hz || (t = share(P[j], P[j + 1])) <= 0) continue; }
    const gx = (x + hx) * q - 0.5, gy = (y + hy) * q - 0.5, gz = (z + hz) * q - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), z0 = Math.floor(gz), fx = gx - x0, fy = gy - y0, fz = gz - z0;
    const nx = N[j], ny = N[j + 1], nz = N[j + 2], ax = nx * nx, ay = ny * ny, az = nz * nz;
    const ix = +(nx < 0), iy = 2 + +(ny < 0), iz = 4 + +(nz < 0);
    acc.fill(0);
    let sum = 0;
    for (let c = 0; c < 8; c++) {
      const i = x0 + (c & 1), k = y0 + ((c >> 1) & 1), l = z0 + (c >> 2);
      if (i < 0 || k < 0 || l < 0 || i >= X || k >= Y || l >= Z) continue;
      const wc = (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz) + 1e-3, g = ((l * Y + k) * X + i) * FACES;
      for (let f = 0; f < 3; f++) {
        const w = wc * (f === 0 ? ax : f === 1 ? ay : az);
        if (w < 1e-4) continue;
        const s = grid[g + (f === 0 ? ix : f === 1 ? iy : iz)];
        if (s < 0) continue;
        sum += w;
        for (let v = 0; v < FORM; v++) acc[v] += R[s * FORM + v] * w;
      }
    }
    if (sum <= 0) continue;
    const o = (j / 3) * FORM;
    if (share) for (let v = 0; v < FORM; v++) out[o + v] = (out[o + v] + (1 - out[o + v]) * 0.4 * t) * (1 - (1 - acc[v] / sum) * t);
    else {
      const keep = 0.55 + 0.45 * Math.min(1, Math.max(0, (P[j + 1] - 0.7) / 0.4));
      for (let v = 0; v < FORM; v++) out[o + v] = 1 - (1 - acc[v] / sum) * keep;
    }
  }
}
