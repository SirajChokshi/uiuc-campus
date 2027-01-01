import { shade, type P3, type Surf } from './_api.ts';
import { NO, hash, type Face, type Pen } from './_university-of-illinois-college-o-kit.ts';

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a: P3, b: P3, k: number): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const lerp = (a: P3, b: P3, k: number): P3 => mix(a, sub(b, a), k);

export type Tint = (n: P3, p: P3) => number;

function quad(g: Pen, a: number, b: number, c: number, d: number) {
  const f = g.b.f, P = (i: number): P3 => [f[i * 10], f[i * 10 + 1], f[i * 10 + 2]], N = (i: number): P3 => [f[i * 10 + 3], f[i * 10 + 4], f[i * 10 + 5]];
  const n = cross(sub(P(c), P(a)), sub(P(d), P(b)));
  if (dot(n, mix(N(a), N(c), 1)) < 0) g.b.q(a, d, c, b); else g.b.q(a, b, c, d);
}
function vert(g: Pen, p: P3, n: P3, u: number, v: number, tint?: Tint) {
  if (tint) g.b.col = tint(n, p);
  return g.b.v(p[0], p[1] + g.base, p[2], n[0], n[1], n[2], u, v);
}

export function smooth(rows: number[][], per: number) {
  const out: number[][] = [], at = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < per; j++) {
    const t = j / per, t2 = t * t, t3 = t2 * t;
    out.push(rows[i].map((_, k) => {
      const a = at(i - 1)[k], b = at(i)[k], c = at(i + 1)[k], d = at(i + 2)[k];
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
    }));
  }
  out.push(rows[rows.length - 1]);
  return out;
}

export function tube(g: Pen, rows: number[][], n: number, side: P3, tint?: Tint) {
  const s = g.b.nv, col = g.b.col;
  let len = 0;
  rows.forEach((r, j) => {
    const p: P3 = [r[0], r[1], r[2]], a = rows[Math.max(0, j - 1)], b = rows[Math.min(rows.length - 1, j + 1)];
    const T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    let U = unit(mix(side, T, -dot(side, T))), V = cross(T, U);
    if (r[5]) { const c = Math.cos(r[5]), d = Math.sin(r[5]); [U, V] = [mix(mix([0, 0, 0], U, c), V, d), mix(mix([0, 0, 0], V, c), U, -d)]; }
    const r1 = Math.max(0.004, r[3]), r2 = Math.max(0.004, r[4]);
    const run = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, slope = ((a[3] + a[4]) - (b[3] + b[4])) / 2 / run;
    if (j) len += Math.hypot(r[0] - a[0], r[1] - a[1], r[2] - a[2]);
    for (let i = 0; i <= n; i++) {
      const q = (i / n) * Math.PI * 2, c = Math.cos(q), d = Math.sin(q);
      const N = unit(mix(mix(mix([0, 0, 0], U, c / r1), V, d / r2), T, (slope * 2) / (r1 + r2)));
      vert(g, mix(mix(p, U, c * r1), V, d * r2), N, (i / n) * 2, len, tint);
    }
  });
  g.b.col = col;
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) { const a = s + j * (n + 1) + i; quad(g, a, a + 1, a + n + 2, a + n + 1); }
}

export function ball(g: Pen, c: P3, r: number, n: number, tint?: Tint, squash = 1) {
  const m = Math.max(4, Math.round(n / 2)), s = g.b.nv, col = g.b.col;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const a = (j / m - 0.5) * Math.PI, q = (i / n) * Math.PI * 2;
    const N: P3 = [Math.cos(a) * Math.cos(q), Math.sin(a), Math.cos(a) * Math.sin(q)];
    vert(g, [c[0] + N[0] * r, c[1] + N[1] * r * squash, c[2] + N[2] * r], N, i / n, j / m, tint);
  }
  g.b.col = col;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = s + j * (n + 1) + i; quad(g, a, a + 1, a + n + 2, a + n + 1); }
}

export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = hash(i, j) * (1 - a) + hash(i + 1, j) * a, bot = hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a;
  return top * (1 - b) + bot * b;
}

export function faceted(g: Pen, rows: number[][], n: number, side: P3, tint: (n: P3, p: P3, id: number) => number, split = 1) {
  const col = g.b.col, F = rows.map((r, j) => {
    const p: P3 = [r[0], r[1], r[2]], a = rows[Math.max(0, j - 1)], b = rows[Math.min(rows.length - 1, j + 1)];
    const T = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    return { p, U: unit(mix(side, T, -dot(side, T))), T, r1: Math.max(0.004, r[3]), r2: Math.max(0.004, r[4]), tw: r[5] ?? 0 };
  });
  const rings = F.map(({ p, U, T, r1, r2, tw }) => { const V = cross(T, U); return Array.from({ length: n }, (_, i) => { const q = (i / n) * Math.PI * 2 + tw; return mix(mix(p, U, Math.cos(q) * r1), V, Math.sin(q) * r2); }); });
  for (let j = 0; j + 1 < rings.length; j++) {
    const A = rings[j], B = rings[j + 1], mid = lerp(F[j].p, F[j + 1].p, 0.5);
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n, m = lerp(lerp(A[i], A[k], 0.5), lerp(B[i], B[k], 0.5), 0.5);
      let N = unit(cross(sub(B[k], A[i]), sub(B[i], A[k])));
      if (dot(N, sub(m, mid)) < 0) N = [-N[0], -N[1], -N[2]];
      const s = g.b.nv, id = i + rows[0][0] * 7;
      for (let q = 0; q <= split; q++) {
        const t = q / split;
        for (const c of [i, k]) { const p = lerp(A[c], B[c], t); g.b.col = tint(N, p, id); vert(g, p, N, c === i ? 0 : 0.2, t * 0.4); }
      }
      for (let q = 0; q < split; q++) { const a = s + q * 2; quad(g, a, a + 1, a + 3, a + 2); }
    }
  }
  g.b.col = col;
}

function castFace(g: Pen, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, N: P3, k: number, damp = 0, pitch = 0.7) {
  const L = Math.hypot(bx - ax, bz - az), H = y1 - y0;
  if (L < 0.01 || H < 0.01) return;
  const base = g.b.col, s = g.b.nv, seed = ax * 1.7 + az * 0.9 + y1;
  const n = L < 0.3 ? 0 : Math.max(1, Math.round(L / (g.close ? pitch : pitch * 1.8))), w = L / Math.max(1, n);
  const cols: number[][] = [[0, 0, 1]];
  for (let i = 0; i < n; i++) {
    const r = (q: number) => hash(i * 5.31 + seed, q * 2.3);
    const hw = w * (0.12 + 0.25 * r(2)), c = w * i + hw + 0.01 + Math.max(0, w - 2 * hw - 0.02) * r(1), amt = r(3) < 0.25 ? 0.25 : 0.5 + 0.6 * r(4), reach = 0.5 + 0.9 * r(5);
    cols.push([c - hw, 0, reach], [c, amt, reach], [c + hw, 0, reach]);
  }
  cols.push([L, 0, 1]);
  const rows = !g.close ? [0, 1] : H > 1.2 ? [0, 0.45, 0.85, 1] : [0, 0.7, 1];
  const dx = (bx - ax) / L, dz = (bz - az) / L;
  for (const [t, amt, reach] of cols) {
    const x = ax + dx * t, z = az + dz * t, u = x * N[2] - z * N[0], broad = noise(u * 0.4, 1.3 + y1 * 0.1);
    for (const r of rows) {
      const y = y0 + H * r, run = Math.max(0, 1 - (1 - r) / reach);
      const v = 1.04 - k * (0.04 * broad + 0.17 * amt * (0.3 + 0.7 * run) + 0.04 * Math.max(0, (r - 0.8) / 0.2)) - damp * Math.max(0, 1 - (y - y0) / 0.8);
      g.b.col = shade(base, v);
      vert(g, [x, y, z], N, u, y);
    }
  }
  g.b.col = base;
  const m = rows.length;
  for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j + 1 < m; j++) { const a = s + i * m + j; quad(g, a, a + m, a + m + 1, a + 1); }
}

export function wornSheet(g: Pen, F: Face, t0: number, t1: number, y0: number, y1: number, o: number, holes: number[][], back: number, k = 1, c = 0.06) {
  if (g.lod) { g.sheet(F, t0, t1, y0, y1, o, holes, back); return; }
  const H = holes.map(([a, b, p, q]) => [a - c, b + c, p - c, q + c]).sort((a, b) => a[0] - b[0]);
  const N: P3 = [F.e.nx, 0, F.e.nz];
  const piece = (a: number, b: number, p: number, q: number, s = k) => { const A = F.xz(a, o), B = F.xz(b, o); castFace(g, A[0], A[1], B[0], B[1], p, q, N, s); };
  let t = t0;
  for (const [a, b, p, q] of H) { piece(t, a, y0, y1); piece(a, b, y0, p, k * 1.5); piece(a, b, q, y1, k * 0.8); t = b; }
  piece(t, t1, y0, y1);
  const P = (t: number, y: number, d: number): P3 => { const [x, z] = F.xz(t, d); return [x, y, z]; };
  const along = (s: number): P3 => [F.e.tx * F.sgn * s, 0, F.e.tz * F.sgn * s];
  holes.forEach(([a, b, p, q]) => {
    const A = a - c, B = b + c, Pp = p - c, Q = q + c, d = o - c;
    g.poly([P(A, Pp, o), P(A, Q, o), P(a, q, d), P(a, p, d)], mix(N, along(1), 1));
    g.poly([P(B, Pp, o), P(B, Q, o), P(b, q, d), P(b, p, d)], mix(N, along(-1), 1));
    g.poly([P(A, Q, o), P(B, Q, o), P(b, q, d), P(a, q, d)], mix(N, [0, -1, 0], 1));
    g.poly([P(A, Pp, o), P(B, Pp, o), P(b, p, d), P(a, p, d)], mix(N, [0, 1, 0], 1));
    g.reveal(F, a, b, p, q, back, d);
  });
}

export function block(g: Pen, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, o: { c?: number; top?: boolean; worn?: number; damp?: number } = {}) {
  const c = o.c ?? 0.03, top = o.top ?? true;
  if (g.lod || (!g.close && !o.worn)) { g.slab(x0, z0, x1, z1, y0, y1, NO.under | (top ? 0 : NO.top)); return; }
  const ring = (d: number): [number, number][] => [[x0 + c, z0 + d], [x1 - c, z0 + d], [x1 - d, z0 + c], [x1 - d, z1 - c], [x1 - c, z1 - d], [x0 + c, z1 - d], [x0 + d, z1 - c], [x0 + d, z0 + c]];
  const R = ring(0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, h = top ? y1 - c : y1, col = g.b.col;
  for (let i = 0; i < 8; i++) {
    const [ax, az] = R[i], [bx, bz] = R[(i + 1) % 8], L = Math.hypot(bx - ax, bz - az);
    const N: P3 = [(bz - az) / L, 0, -(bx - ax) / L];
    if (o.worn && i % 2 === 0) castFace(g, ax, az, bx, bz, y0, h, N, o.worn, o.damp ?? 0.08, 0.9);
    else g.poly([[ax, y0, az], [bx, y0, bz], [bx, h, bz], [ax, h, az]], N);
  }
  g.b.col = col;
  if (!top) return;
  const T = ring(c);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    g.poly([[R[i][0], h, R[i][1]], [R[j][0], h, R[j][1]], [T[j][0], y1, T[j][1]], [T[i][0], y1, T[i][1]]], [(R[i][0] + R[j][0]) / 2 - cx, 2, (R[i][1] + R[j][1]) / 2 - cz]);
  }
  g.poly(T.map(([x, z]): P3 => [x, y1, z]), [0, 1, 0]);
}

export function paving(g: Pen, xs: number[], zs: number[], H: (x: number, z: number) => number, cell: (x: number, z: number) => Surf | undefined, k?: (x: number, z: number) => number) {
  const Y = xs.map((x) => zs.map((z) => H(x, z)));
  for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
    const s = cell((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
    if (!s) continue;
    g.use(s);
    const v = (a: number, b: number) => {
      const x = xs[a], z = zs[b], a0 = Math.max(0, a - 1), a1 = Math.min(xs.length - 1, a + 1), b0 = Math.max(0, b - 1), b1 = Math.min(zs.length - 1, b + 1);
      const N = unit([-(Y[a1][b] - Y[a0][b]) / (xs[a1] - xs[a0]), 1, -(Y[a][b1] - Y[a][b0]) / (zs[b1] - zs[b0])]);
      if (k) g.b.col = shade(s.c, k(x, z));
      return vert(g, [x, Y[a][b], z], N, x, -z);
    };
    const p = v(i, j), q = v(i, j + 1), r = v(i + 1, j + 1), t = v(i + 1, j);
    g.b.q(p, q, r, t);
  }
}

export function lines(keys: number[], step: number) {
  const K = [...new Set(keys.map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b), out: number[] = [];
  K.forEach((a, i) => {
    out.push(a);
    if (i + 1 < K.length) { const n = Math.ceil((K[i + 1] - a) / step - 1e-6); for (let j = 1; j < n; j++) out.push(a + ((K[i + 1] - a) * j) / n); }
  });
  return out;
}
