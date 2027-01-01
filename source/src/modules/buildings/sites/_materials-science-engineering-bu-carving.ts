
import { TAU, clamp, curve, dims, hash, mix, onEdge, oval, piece, shrink, spiral, spline, type Chisel, type P2 } from '../realism/mf-craft-ornament-core.ts';
import { rose } from '../realism/mf-craft-ornament-relief.ts';
import { SURF, shade, type Surf } from './_api.ts';
import { IRON, LIME, NO, paint, type Pen, type Q2 } from './_materials-science-engineering-bu-kit.ts';

const PI = Math.PI, UP = PI / 2;
const CAST = paint(0x5c6066, SURF.metal);

type Box = [number, number, number, number, number];
function put(P: Pen, name: string, s: number, y: number, o: number, half: Box, draw: (g: Chisel) => void, turn = 0, surf: Surf = LIME) {
  piece(onEdge(P.k, P.e, P.base, surf), `mse-${name}`, s, y, half, { o: P.o0 + o }, surf, draw, turn);
}

function vtx(g: Chisel, x: number, y: number, z: number, nx: number, ny: number, nz: number, k: number) {
  g.m.col = shade(g.main.c, k);
  return g.v(x, y, z, nx, ny, nz, clamp((k - 0.55) * 2, 0, 1));
}

function leaf(g: Chisel, x: number, y: number, z: number, a: number, len: number, w: number, h: number, bend = 0, n = 1, k = 1.08, lift = 0) {
  const c = Math.cos(a), s = Math.sin(a);
  const V = (t: number, e: number, up: number, out: number, along: number, q: number) => {
    const o = e * w * 0.5 + bend * len * 4 * t * (1 - t);
    return vtx(g, x + c * len * t - s * o, y + s * len * t + c * o, z + lift * t + h * up, -s * out + c * along, c * out + s * along, 1, q * k);
  };
  if (n <= 1) {
    const C = V(0.5, 0, 1, 0, 0, 1.1), R = V(0, 0, 0.2, 0, -0.8, 0.72), A = V(0.45, -1.05, 0.25, -1.1, 0, 0.86), T = V(1, 0, 0.4, 0, 0.9, 1), B = V(0.45, 1.05, 0.25, 1.1, 0, 0.86);
    g.t3(R, A, C); g.t3(A, T, C); g.t3(T, B, C); g.t3(B, R, C);
    return;
  }
  for (const d of [-1, 1]) {
    const tri = (P: number, Q: number, S: number) => (d < 0 ? g.t3(P, Q, S) : g.t3(P, S, Q));
    let m0 = V(0, 0, 0.3, d * 0.3, -0.5, 0.74), e0 = -1;
    for (let i = 0; i < n; i++) {
      const t = 0.3 + (0.45 * i) / (n - 1), f = 0.8 + 0.25 * Math.sin(PI * t), al = (t - 0.5) * 1.2;
      const m1 = V(t, 0, 1, d * 0.35, al * 0.5, 1.08), e1 = V(t, d * f, 0.2, d * 1.1, al, 0.84);
      if (e0 < 0) tri(m0, e1, m1); else { tri(e0, e1, m1); tri(e0, m1, m0); }
      m0 = m1; e0 = e1;
    }
    tri(m0, e0, V(1, 0, 0.4, d * 0.4, 0.8, 1));
  }
}

function toward(g: Chisel, x0: number, y0: number, x1: number, y1: number, z: number, w: number, h: number, bend = 0, n = 1, k = 1.08) {
  leaf(g, x0, y0, z, Math.atan2(y1 - y0, x1 - x0), Math.hypot(x1 - x0, y1 - y0), w, h, bend, n, k);
}

function acanthus(g: Chisel, x: number, y: number, z: number, a: number, len: number, w: number, h: number, bend = 0, n = 3, k = 1.08) {
  const c = Math.cos(a), s = Math.sin(a);
  const at = (t: number, e: number): P2 => { const o = e * w * 0.5 + bend * len * 4 * t * (1 - t); return [x + c * len * t - s * o, y + s * len * t + c * o]; };
  const step = 0.72 / n;
  for (const d of [-1, 1]) {
    const nx = -s * d, ny = c * d;
    const V = (t: number, e: number, up: number, out: number, q: number) => { const [px, py] = at(t, e * d); return vtx(g, px, py, z + h * up, nx * out, ny * out, 1, q * k); };
    const tri = (A: number, B: number, C: number) => (d < 0 ? g.t3(A, B, C) : g.t3(A, C, B));
    let m0 = V(0, 0, 0.4, 0.3, 0.72), n0 = V(0.06, 0.35, 0.15, 1, 0.68);
    for (let i = 0; i < n; i++) {
      const t0 = i * step, t1 = t0 + step, f = 1 - (i / n) * 0.35;
      const m1 = V(t1, 0, 1 - t1 * 0.25, 0.3, 1.07), tip = V(t1 + step * 0.5, f, 0.4, 0.9, 1.02), n1 = V(t1 + step * 0.12, f * 0.55, 0.2, 1.1, 0.66);
      tri(m0, n0, tip); tri(m0, tip, m1); tri(m1, tip, n1);
      m0 = m1; n0 = n1;
    }
    tri(m0, n0, V(1, 0, 0.5, 0.4, 1.02));
  }
}

function stem(g: Chisel, path: P2[], z: number, w0: number | ((t: number) => number), w1: number, h: number, k = 1.08, flat = false) {
  const n = path.length, i0 = g.m.nv, per = flat ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = i / (n - 1);
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, hw = (typeof w0 === 'number' ? mix(w0, w1, t) : w0(t)) / 2, [x, y] = path[i];
    if (flat) {
      vtx(g, x - nx * hw, y - ny * hw, z + h, -nx * 0.9, -ny * 0.9, 0.8, k * 0.95);
      vtx(g, x + nx * hw, y + ny * hw, z + h, nx * 0.9, ny * 0.9, 0.8, k * 0.95);
    } else {
      vtx(g, x - nx * hw, y - ny * hw, z, -nx * 1.2, -ny * 1.2, 0.5, k * 0.76);
      vtx(g, x, y, z + h, 0, 0, 1, k * 1.08);
      vtx(g, x + nx * hw, y + ny * hw, z, nx * 1.2, ny * 1.2, 0.5, k * 0.76);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i0 + i * per, b = a + per;
    g.t4(a, b, b + 1, a + 1);
    if (!flat) g.t4(a + 1, b + 1, b + 2, a + 2);
  }
}

function flower(g: Chisel, x: number, y: number, z: number, r: number, h: number, n = 5, turn = 0, rich = false, k = 1.08) {
  const sp = PI / n;
  for (let i = 0; i < n; i++) {
    const a = turn + i * 2 * sp, c = Math.cos(a), s = Math.sin(a);
    const V = (q: number, R: number, up: number, out: number, t: number) => {
      const cq = Math.cos(a + q * sp), sq = Math.sin(a + q * sp);
      return vtx(g, x + cq * R * r, y + sq * R * r, z + h * up, cq * out, sq * out, 1, t * k);
    };
    const root = V(0, 0.18, 0.35, -0.3, 0.62);
    if (rich) {
      const C = vtx(g, x + c * r * 0.62, y + s * r * 0.62, z + h, c * 0.2, s * 0.2, 1, k * 1.1);
      const rim = [V(-0.95, 0.62, 0.45, 0.9, 0.8), V(-0.55, 0.95, 0.6, 1.1, 0.92), V(0.55, 0.95, 0.6, 1.1, 0.92), V(0.95, 0.62, 0.45, 0.9, 0.8)];
      g.t3(root, rim[0], C);
      for (let j = 0; j < 3; j++) g.t3(rim[j], rim[j + 1], C);
      g.t3(rim[3], root, C);
    } else g.t4(root, V(-0.8, 0.82, 0.7, 0.9, 0.95), V(0, 1.06, 1, 0.5, 1.1), V(0.8, 0.82, 0.7, 0.9, 0.95));
  }
  if (rich) g.tone(k * 0.95).bead(x, y, z + h * 0.5, r * 0.3, h * 0.7, 5);
}

const field = (g: Chisel, x0: number, x1: number, y0: number, y1: number, z: number, k: number) => g.tone(k).fill([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, 0.3);

export function rinceau(P: Pen, a: Q2, b: Q2, w: number, o: number, spare = false) {
  if (P.far) return;
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), A = w / 2, d = Math.min(0.03, w * 0.2), wide = w > 0.16 && !spare;
  put(P, `rinceau${dims(L, w)}${spare ? 's' : ''}`, a[0], a[1], o + 0.003, [0, L, -A, A, d], (g) => {
    const n = Math.max(2, Math.round(L / (w * (spare ? 1.6 : 1.45)))), p = L / n;
    if (g.lv > 0) {
      field(g, 0, L, -A, A, 0, g.lv > 1 ? 0.9 : 0.8);
      if (g.lv > 1) return;
      const few = Math.max(1, Math.round(n * 0.6)), q = L / few;
      for (let i = 0; i < few; i++) {
        const x = (i + 0.5) * q, y = (i % 2 ? 1 : -1) * A * 0.15, r = A * 0.8;
        g.tone(1.08).fill([[x - r, y], [x, y - r], [x + r, y], [x, y + r]], d * 0.5);
      }
      return;
    }
    field(g, 0, L, -A, A, 0, 0.64);
    const amp = A * 0.66, wave = (x: number) => Math.sin((x / p) * PI) * amp, per = wide ? 5 : 3;
    stem(g, curve(n * per, (t): P2 => [t * L, wave(t * L)]), 0, w * 0.12, w * 0.12, d * 0.6, 1.04, !wide);
    const N = wide ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const e = i % 2 ? -1 : 1, kind = (i + Math.round(L * 10)) % 3;
      const X = (u: number) => clamp((i + u) * p, 0, L), Y = (v: number) => e * clamp(v, -1, 1) * A;
      const cx = X(0.52), cy = Y(-0.22), r = Math.min(A * 0.6, p * 0.27);
      const grow = (u0: number, v0: number, u1: number, v1: number, k: number, bow: number, lift = 0, t = 1.06) =>
        toward(g, X(u0), Y(v0), X(u1), Y(v1), d * lift, w * k * 1.2, d * 0.8, bow * e, N, t);
      const curl = spiral(cx, cy, r * 1.12, e * UP + e * 0.5, -e, spare ? 0.5 : 0.7, wide ? 8 : spare ? 4 : 5, 0.8);
      stem(g, curl, d * 0.1, w * 0.12, w * 0.09, d * 0.65, 1.05, !wide);
      if (kind === 1 && !spare) {
        for (const q of [-0.8, 0, 0.8]) leaf(g, cx, cy - e * r * 0.8, d * (q ? 0.2 : 0.35), e * UP + q, r * (q ? 1.5 : 1.75), r * 1.05, d * 0.8, -q * 0.15, N, 1.1);
      } else if (wide) {
        flower(g, cx, cy, d * 0.2, r * 1.05, d * 0.8, 6, i, true);
        if (kind === 2) flower(g, cx, cy, d * 0.7, r * 0.58, d * 0.5, 5, 0.8, false, 1.12);
      } else flower(g, cx, cy, d * 0.2, r, d * 0.85, 5, hash(i, 3) * 1.2);
      if (kind) grow(0.0, 0.0, 0.45, 0.72, 0.26, 0.12, 0.3); else grow(0.1, 0.3, 0.3, -0.5, 0.26, 0.12, 0.3);
      if (kind !== 2) grow(1.0, 0.0, 0.62, 0.7, 0.25, -0.12, 0.25, 1.02); else grow(0.55, 0.6, 0.95, 0.75, 0.24, -0.1, 0.25, 1.02);
      grow(0.02, -0.1, 0.36, -0.72, 0.28, -0.1, 0.1, 1.02);
      grow(0.98, -0.1, 0.7, -0.75, 0.26, 0.1, 0.15);
      if (spare) continue;
      grow(0.2, 0.75, -0.1, 0.62, 0.22, 0.1, 0.05, 0.98);
      if (wide) grow(0.8, 0.75, 1.1, 0.6, 0.22, -0.1, 0.05, 0.98);
      if (wide) {
        grow(0.3, 0.55, 0.72, 0.78, 0.22, 0.1, 0.45, 1.1);
        g.tone(1.1).bead(X(0.2), Y(-0.2), d * 0.3, A * 0.16, d * 0.8, 5);
        g.tone(1.05).bead(X(0.84), Y(-0.25), d * 0.3, A * 0.14, d * 0.8, 5);
      }
    }
  }, Math.atan2(b[1] - a[1], b[0] - a[0]));
}

export function roundel(P: Pen, s: number, y: number, r: number, o: number) {
  if (!P.near) return;
  put(P, `boss${dims(r)}`, s, y, o, [-r, r, -r, r, r * 0.4], (g) => {
    if (g.lv) { g.tone(1.04).bead(0, 0, 0, r, r * 0.35, 6); return; }
    g.tone(0.6).fill(oval(0, 0, r * 1.12, r * 1.12, 10), 0.006);
    g.tone(1.06).boss(0, 0, r, r, [[1, 0.006], [0.9, r * 0.32], [0, r * 0.42]], 12, true);
  });
}

export function rosette(P: Pen, s: number, y: number, r: number, o: number) {
  if (!P.near) return;
  put(P, `rose${dims(r)}`, s, y, o + 0.004, [-r, r, -r, r, r * 0.4], (g) => {
    if (g.lv) { g.tone(0.95).bead(0, 0, 0, r * 0.9, r * 0.35, 8); return; }
    g.tone(0.62).fill(oval(0, 0, r, r, 10), 0);
    rose(g, 0, 0, 0, r * 0.95, r * 0.35, 8, false);
  });
}

export function garland(P: Pen, s: number, y0: number, y1: number, w: number, o: number) {
  if (!P.near) return;
  const L = y1 - y0, d = w * 0.3;
  put(P, `drop${dims(L, w)}`, s, y1, o + 0.004, [-w / 2, w / 2, -L, 0, d], (g) => {
    if (g.lv) { g.tone(1.04).fill([[-w * 0.15, -L], [w * 0.15, -L], [w * 0.35, 0], [-w * 0.35, 0]], d * 0.4); return; }
    const n = Math.max(2, Math.round(L / (w * 0.8))), p = L / n;
    g.tone(0.7).fill([[-w * 0.2, -L], [w * 0.2, -L], [w * 0.4, 0], [-w * 0.4, 0]], 0);
    for (let i = 0; i < n; i++) {
      const y = -i * p, k = w * (1 - (0.35 * i) / n);
      for (const e of [-1, 1]) toward(g, 0, y, e * k * 0.45, y - p, 0, k * 0.6, d * 0.8, -e * 0.1);
      toward(g, 0, y, 0, y - p * 1.15, d * 0.25, k * 0.55, d);
    }
  });
}


function scrolls(g: Chisel, L: number, h: number, spare: boolean) {
  const pairs = Math.max(1, Math.round(L / (h * 4.6))), p = L / pairs, w = h * 0.17, d = 0.022, K = 1.2;
  for (let i = 0; i < pairs; i++) {
    const x = i * p, e = i % 2 ? -1 : 1, r = Math.min(h * 0.8, p * 0.23), r1 = r * 0.88;
    const c0 = x + r + w * 0.8, c1 = x + p - r1 - w * 0.8, v1 = -e * (r - r1) * 0.6;
    const one = spiral(c0, 0, r, e * UP, e, spare ? 1.1 : 1.45, spare ? 11 : 17, 0.2).reverse();
    const two = spiral(c1, v1, r1, -e * UP, e, spare ? 1.1 : 1.4, spare ? 11 : 16, 0.2);
    const A = one[one.length - 1], B = two[0];
    const mid = curve(spare ? 4 : 6, (t): P2 => [mix(A[0], B[0], t), mix(A[1], B[1], t * t * (3 - 2 * t))]).slice(1, -1);
    stem(g, [...one, ...mid, ...two], 0, (t) => w * (0.6 + 0.8 * Math.sin(t * PI)), 0, d, K);
    for (const [c, v, q] of [[c0, 0, r], [c1, v1, r1]]) {
      if (spare) g.tone(K).bead(c, v, 0, q * 0.26, d * 1.2, 5); else flower(g, c, v, d * 0.2, q * 0.36, d * 1.1, 5, c, false, K);
    }
    const m = (c0 + c1) / 2, sp = c1 - c0;
    const grow = (u0: number, a0: number, u1: number, a1: number, k: number, bow: number, lift = 0, big = false) => {
      const X0 = m + u0 * sp, Y0 = a0 * h * e, X1 = m + u1 * sp, Y1 = a1 * h * e;
      const a = Math.atan2(Y1 - Y0, X1 - X0), l = Math.hypot(X1 - X0, Y1 - Y0);
      if (big) acanthus(g, X0, Y0, lift, a, l, h * k, d * 0.9, bow * e, spare ? 2 : 3, K);
      else leaf(g, X0, Y0, lift, a, l, h * k, d * 0.85, bow * e, spare ? 1 : 2, K);
    };
    grow(-0.15, 0.35, 0.6, 0.78, 0.7, 0.1, 0, true);
    grow(0.15, -0.35, -0.6, -0.78, 0.7, 0.1, 0, true);
    grow(0.02, -0.05, 0.3, 0.45, 0.5, 0.15, d * 0.3);
    grow(-0.02, 0.05, -0.3, -0.45, 0.5, 0.15, d * 0.3);
    grow(-0.4, 0.82, 0.02, 0.0, 0.45, -0.12, d * 0.6);
    grow(0.4, -0.82, -0.02, 0.0, 0.45, -0.12, d * 0.6);
    if (!spare) {
      grow(0.15, 0.8, 0.75, 0.6, 0.4, 0.1, d * 0.2);
      grow(-0.15, -0.8, -0.75, -0.6, 0.4, 0.1, d * 0.2);
      for (const f of [-1, 1]) stem(g, spiral(m + f * sp * 0.3, f * e * h * 0.25, h * 0.26, f > 0 ? PI : 0, -e, 0.9, 8, 0.3), d * 0.2, w * 0.7, w * 0.4, d * 0.8, K);
    }
    for (const [c, q, out] of [[c0, r, -1], [c1, r1, 1]]) for (const f of [-1, 1]) {
      if (spare && f * out < 0) continue;
      toward(g, c + out * q * 0.45, f * h * 0.6, c + out * (q + w * 0.6), f * h * 0.9, 0, h * 0.42, d * 0.7, 0.15 * f * out, 1, K);
    }
  }
}

export function scrollField(P: Pen, a: number, b: number, c: number, h: number, outward: number, spare = false) {
  const L = b - a;
  put(P, `scroll${dims(L, h)}${outward}${spare ? 's' : ''}`, outward > 0 ? a : b, c, 0.002, [-L, L, -h, h, 0.03], (g) => g.within(0, 0, 0, outward, () => {
    if (g.lv) {
      const n = Math.max(1, Math.round(L / (h * 4.4))), p = L / n;
      for (let i = 0; i < n; i++) stem(g, spiral((i + 0.5) * p, 0, h * 0.8, 0, 1, 0.8, 5, 0.4), 0, h * 0.45, h * 0.3, 0.015, 1.1, true);
      return;
    }
    scrolls(g, L, h, spare);
  }), 0, CAST);
}

export function cartouche(P: Pen, s: number, c: number, top: number, q: number) {
  const foot = top - 0.06 * q - c;
  put(P, `crest${dims(q, foot)}`, s, c, 0, [-0.2 * q, 0.2 * q, -0.2 * q, foot + 0.2 * q, 0.06], (g) => {
    const S = (pts: P2[]) => pts.map(([x, y]): P2 => [x * q, y * q]);
    const arch = (r: number, n: number) => curve(n, (t): P2 => [Math.cos(t * PI) * r * q, foot + Math.sin(t * PI) * r * q]);
    const body = spline(S([[0, -0.2], [0.06, -0.16], [0.11, -0.07], [0.12, 0.05], [0.1, 0.12], [0, 0.13], [-0.1, 0.12], [-0.12, 0.05], [-0.11, -0.07], [-0.06, -0.16], [0, -0.2]]), g.lv ? 1 : 2).slice(0, -1);
    if (g.lv) { g.tone(1).fill(body, 0.03); g.tone(0.9).fill(arch(0.16, 5), 0.02); return; }
    g.tone(1, IRON).fill(arch(0.17, 10), 0.012);
    stem(g, arch(0.155, 10), 0.012, 0.032 * q, 0.032 * q, 0.02, 1.15);
    for (let i = 0; i < 7; i++) leaf(g, 0, foot, 0.012, ((i + 0.5) / 7) * PI, 0.14 * q, 0.055 * q, 0.02, 0, 2, 1.12);
    g.tone(0.8).cut(body, 0, 0.028, 0, true);
    g.tone(1.15).dome(oval(0, -0.03 * q, 0.1 * q, 0.13 * q, 12), 0, -0.03 * q, 0.028, 0.035);
    g.tone(1.2).bead(0, 0.1 * q, 0.04, 0.035 * q, 0.03, 6);
    stem(g, curve(6, (t): P2 => [mix(-0.14, 0.14, t) * q, (0.1 + 0.025 * Math.sin(t * PI)) * q]), 0.03, 0.035 * q, 0.035 * q, 0.024, 1.15);
    for (const d of [-1, 1]) g.within(0, 0, 0, d, () => {
      stem(g, spiral(0.155 * q, 0.07 * q, 0.05 * q, PI, -1, 1.1, 10, 0.3), 0.01, 0.03 * q, 0.018 * q, 0.022, 1.15);
      acanthus(g, 0.02 * q, -0.19 * q, 0.005, 0.62, 0.22 * q, 0.09 * q, 0.024, -0.12, 3, 1.12);
      stem(g, curve(6, (t): P2 => [(0.03 + 0.14 * Math.sin(t * 2.6)) * q, (-0.2 + 0.24 * t) * q]), 0.012, 0.03 * q, 0.02 * q, 0.022, 1.15);
      leaf(g, 0.03 * q, -0.17 * q, 0.04, 1.0, 0.12 * q, 0.05 * q, 0.015, -0.15, 2, 1.15);
    });
  }, 0, CAST);
}


const bump = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => Math.exp(-(((x - cx) / rx) ** 2) - (((y - cy) / ry) ** 2));

function faceAt(X: number, y: number) {
  const x = Math.abs(X), r = Math.hypot(x / 0.64, (y + 0.04) / 0.76);
  let h = 0.5 * Math.sqrt(Math.max(0, 1 - r * r));
  h += 0.12 * bump(x, y, 0.2, 0.36, 0.2, 0.12);
  h -= 0.26 * bump(x, y, 0.26, 0.16, 0.13, 0.1);
  h += 0.24 * bump(x, y, 0, 0.1, 0.12, 0.26);
  h += 0.2 * bump(x, y, 0, -0.1, 0.16, 0.1);
  h += 0.26 * bump(x, y, 0.18, -0.3, 0.17, 0.14);
  h += 0.12 * bump(x, y, 0.42, -0.04, 0.15, 0.16);
  h -= 0.3 * bump(x, y, 0.1, -0.5, 0.22, 0.07);
  h += 0.2 * bump(x, y, 0, -0.64, 0.18, 0.1);
  return Math.max(0, h) * clamp((1.05 - r) * 5, 0, 1);
}

function grimeAt(X: number, y: number) {
  const x = Math.abs(X);
  return 1.1 - 0.7 * bump(x, y, 0.26, 0.16, 0.13, 0.1) - 0.7 * bump(x, y, 0.08, -0.5, 0.24, 0.08) - 0.55 * bump(x, y, 0.03, -0.13, 0.14, 0.08) - 0.3 * bump(x, y, 0.38, -0.32, 0.08, 0.16);
}

function lion(g: Chisel, x: number, y: number, r: number, z: number, spare = false) {
  g.within(x, y, 0, 1, () => {
    if (g.lv) { g.tone(1.04).boss(0, 0, r * 0.9, r, [[1, 0], [0.6, r * 0.5], [0, r * 0.65]], 8, true); return; }
    const D = r * 0.85;
    g.tone(0.72).boss(0, 0, r * 0.98, r * 1.02, [[1, 0], [0.7, D * 0.3], [0, D * 0.45]], 10, true);
    const locks = spare ? 12 : 14;
    for (let i = 0; i < locks; i++) {
      const a = ((i + 0.5) / locks) * TAU, c = Math.cos(a), s = Math.sin(a), side = c > 0 ? -1 : 1;
      leaf(g, c * r * 0.5, s * r * 0.56, D * 0.1, a + side * 0.6, r * 0.62, r * 0.55, D * 0.45, side * 0.2, 2, 1.0 + 0.08 * hash(i, 2), -D * 0.08);
    }
    const inner = spare ? 8 : 10;
    for (let i = 0; i < inner; i++) {
      const a = (i / inner) * TAU, c = Math.cos(a), s = Math.sin(a), side = c >= 0 ? -1 : 1;
      leaf(g, c * r * 0.48, s * r * 0.58, D * 0.35, a + side * 0.8, r * 0.48, r * 0.42, D * 0.3, side * 0.2, spare ? 1 : 2, 1.1);
    }
    const N = spare ? 8 : 12, M = spare ? 10 : 14, i0 = g.m.nv, e = 0.04;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const p = (i / N) * 2 - 1, q = (j / M) * 2 - 1, u = p * Math.sqrt(1 - (q * q) / 2) * 0.66, v = q * Math.sqrt(1 - (p * p) / 2) * 0.78 - 0.04;
      const h = faceAt(u, v), dx = (faceAt(u + e, v) - faceAt(u - e, v)) / (2 * e), dy = (faceAt(u, v + e) - faceAt(u, v - e)) / (2 * e);
      vtx(g, u * r, v * r, D * 0.3 + h * D, -dx * 0.85, -dy * 0.85, 1, grimeAt(u, v) * (0.8 + 0.22 * clamp(h * 2, 0, 1)));
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = i0 + j * (N + 1) + i; g.t4(a, a + 1, a + N + 2, a + N + 1); }
    const on = (u: number, v: number) => D * 0.3 + faceAt(u, v) * D;
    for (const d of [-1, 1]) {
      leaf(g, d * 0.42 * r, 0.45 * r, D * 0.45, UP - d * 0.8, r * 0.35, r * 0.32, D * 0.3, 0, 2, 1.08);
      g.tone(1.14).strap(curve(4, (t): P2 => [d * mix(0.08, 0.46, t) * r, (0.26 + 0.1 * Math.sin(t * 2.6)) * r]), on(0.26, 0.32) - D * 0.08, (t) => r * mix(0.15, 0.09, t), () => D * 0.2, true);
      g.tone(0.95).bead(d * 0.26 * r, 0.15 * r, on(0.26, 0.15) - D * 0.02, r * 0.06, D * 0.12, 5);
    }
    const nz = on(0, -0.1) + D * 0.04;
    g.tone(0.55).fill([[0, -0.2 * r], [0.13 * r, -0.06 * r], [-0.13 * r, -0.06 * r]], nz);
  }, z);
}

export function lionConsole(P: Pen, s: number, y0: number, y1: number, D: number) {
  const H = y1 - y0;
  put(P, `console${dims(H)}`, s, y0, D, [-0.32, 0.32, 0, H, 0.2], (g) => {
    g.tone(1.03);
    g.rect(-0.32, 0.32, H - 0.08, H, 0, 0.12);
    g.rect(-0.28, 0.28, H - 0.15, H - 0.08, 0, 0.085, 0);
    g.rect(-0.25, 0.25, 0, H - 0.15, 0, 0.05);
    const top = H - 0.3, bot = 0.2, k = 0.16, a = 0.19, b = 0.155;
    const O: P2[] = [[-b, bot], [b, bot], [b, bot + k], [a, bot + k], [a, top], [-a, top], [-a, bot + k], [-b, bot + k]];
    g.within(0, 0, 0, 1, () => {
      if (g.lv) field(g, -a, a, bot, top, 0.004, 0.86);
      else {
        g.tone(0.72).fill(shrink(O, -0.014), 0.003);
        g.tone(1.06).cut(O, 0, 0.02, 0.005);
        g.within(0, 0, 0, 1, () => {
          g.tone(0.8).fill(shrink(O, 0.03), 0.002);
          g.tone(1.08).cut(shrink(O, 0.042), 0, 0.014, 0.004);
          g.tone(1.08).boss(0, bot + 0.03, 0.06, 0.06, [[1, 0.01], [0.9, 0.028], [0, 0.032]], 10);
        }, 0.02);
        g.tone(1.04).rect(-0.075, 0.075, bot - 0.07, bot - 0.045, 0, 0.03, 0);
        for (const e of [-1, 0, 1]) leaf(g, e * 0.015, bot - 0.07, 0, -UP + e * 0.7, e ? 0.075 : 0.09, 0.06, 0.03, 0, 2);
      }
      lion(g, 0, top + 0.01, 0.13, 0.03);
    }, 0.05);
  });
}

export function lionKey(P: Pen, s: number, y0: number, y1: number) {
  const hw = 0.3, D = 0.17, H = y1 - y0;
  P.on(LIME, 1.03).cut(s - hw, s + hw, y0, y1, D, 0, 0, 0.02);
  if (!P.near) return;
  P.cut(s - hw - 0.04, s + hw + 0.04, y1 - 0.06, y1 + 0.01, D + 0.05, NO.top, D - 0.1);
  put(P, `key${dims(H)}`, s, y0, D, [-hw, hw, 0, H, 0.15], (g) => {
    field(g, -0.17, 0.17, 0.05, H - 0.06, 0.004, 0.68);
    const head = H - 0.22;
    if (!g.lv) {
      g.tone(1.04);
      for (const d of [-1, 1]) g.within(0, 0, 0, d, () => { g.rect(0.22, 0.28, 0.14, H - 0.06, 0, 0.04, 0); g.rect(0.17, 0.22, 0.06, H - 0.06, 0, 0.022, 0); });
      const L0 = 0.06, L1 = head - 0.08, n = 5, st = (L1 - L0 - 0.06) / n;
      for (const d of [-1, 1]) {
        g.tone(0.9).fill(d > 0 ? [[0, L0], [0.07, L0 + 0.04], [0.15, L1], [0, L1]] : [[0, L0], [0, L1], [-0.15, L1], [-0.07, L0 + 0.04]], 0.012);
        for (let i = 0; i < n; i++) toward(g, 0, L0 + i * st, d * mix(0.08, 0.16, i / (n - 1)), L0 + i * st + 0.1, 0.012, 0.065, 0.03, -d * 0.12, 2);
      }
      stem(g, [[0, L0], [0, L1]], 0.012, 0.03, 0.04, 0.04);
    } else g.tone(1.04).fill([[-0.08, 0.08], [0.08, 0.08], [0.13, head - 0.1], [-0.13, head - 0.1]], 0.02);
    lion(g, 0, head, 0.15, 0.004, true);
  });
}
