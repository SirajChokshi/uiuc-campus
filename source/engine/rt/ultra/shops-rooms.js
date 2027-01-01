


const m = (v) => [0, v], f = (k, v = 0) => [k, v], end = (v) => [1, -v];
const box = (id, a, b, det = 0) => [0, id, det, ...a, ...b];
const cyl = (id, x, z, r, y0, y1, det = 0) => [1, id, det, [x[0], x[1] - r], y0, [z[0], z[1] - r], [x[0], x[1] + r], y1, [z[0], z[1] + r]];
const ball = (id, x, y, z, rx, ry, rz, det = 0) => [2, id, det, [x[0], x[1] - rx], [y[0], y[1] - ry], [z[0], z[1] - rz], [x[0], x[1] + rx], [y[0], y[1] + ry], [z[0], z[1] + rz]];
const B = (id, x0, y0, z0, x1, y1, z1, det) => box(id, [x0, y0, z0].map(w), [x1, y1, z1].map(w), det);
const w = (v) => (typeof v === 'number' ? m(v) : v);
const C = (id, x, z, r, y0, y1, det) => cyl(id, w(x), w(z), r, w(y0), w(y1), det);
const S = (id, x, y, z, rx, ry, rz, det) => ball(id, w(x), w(y), w(z), rx, ry, rz, det);

const plant = [C(1, 0.6, 0.6, 0.2, 0, 0.4, 1), S(21, 0.6, 0.85, 0.6, 0.3, 0.45, 0.3, 1)];
const counter = [
  B(1, f(0.15), 0, end(1.6), f(0.85), 1.0, end(0.9)), B(2, f(0.15, -0.04), 1.0, end(1.66), f(0.85, 0.04), 1.05, end(0.88)),
  B(3, f(0.2), 1.2, end(0.35), f(0.8), 2.1, end(0)), B(4, f(0.25), 2.25, end(0.08), f(0.75), 2.95, end(0)),
  B(5, f(0.3), 1.05, end(1.45), f(0.3, 0.7), 1.5, end(1.0), 1), B(6, f(0.55), 1.05, end(1.6), f(0.55, 1.0), 1.45, end(1.05), 1), ...plant,
];
const walls = [B(3, 0, 0, 0.8, 0.45, 2.2, end(0)), B(3, end(0.45), 0, 0.8, end(0), 2.2, end(0))];
const display = [B(1, f(0.4, -0.35), 0, 0.4, f(0.4, 0.35), 0.7, 1.0), B(12, f(0.4, -0.2), 0.7, 0.55, f(0.4, 0.2), 1.0, 0.85)];
const mannequin = (x, z) => [C(2, x, z, 0.3, 0, 0.12), S(15, x, 1.35, z, 0.21, 0.33, 0.13), S(16, x, 1.82, z, 0.09, 0.12, 0.1), C(17, [x[0], x[1] - 0.09], z, 0.075, 0.15, 1.1), C(17, [x[0], x[1] + 0.09], z, 0.075, 0.15, 1.1)];

const FIXED = [
  counter,
  [...counter, B(8, 0, 0, 0.6, 0.6, 0.45, end(2.6)), B(8, 0, 0.45, 0.6, 0.15, 1.15, end(2.6))],
  [B(1, end(1.9), 0, 1.5, end(1.3), 1.05, end(0.5)), B(2, end(2.05), 1.05, 1.4, end(1.25), 1.1, end(0.4)), B(3, end(0.3), 0.9, 1.5, end(0), 2.3, end(0.5))],
  [...walls, B(3, 0.45, 0, end(0.5), end(0.45), 2.2, end(0)), ...display],
  [B(13, 0, 0, end(0.4), end(0), 2.3, end(0)), ...mannequin(f(0.3), 0.9), ...mannequin(f(0.7), 1.2)],
  [B(1, f(0.55), 0, 1.6, end(0.6), 1.05, 2.2), B(2, f(0.55, -0.03), 1.05, 1.57, end(0.57), 1.1, 2.23), B(3, 0.5, 0, end(0.4), end(0.5), 2.0, end(0)), ...plant],
  [B(3, 0.4, 0, end(0.45), f(0.5), 1.9, end(0)), ...plant],
  [...walls, B(11, 0.45, 0, end(0.5), end(0.45), 2.2, end(0)), ...display],
  [B(8, f(0.5, -1), 0.1, end(1.0), f(0.5, 1), 0.45, end(0.1)), B(8, f(0.5, -1), 0.45, end(0.35), f(0.5, 1), 0.9, end(0.1)), B(2, f(0.5, -0.5), 0.38, end(2.0), f(0.5, 0.5), 0.42, end(1.4)),
    B(3, 0, 0, 1.5, 0.35, 1.9, 2.7), C(10, f(0.5, 1.3), end(0.5), 0.18, 1.3, 1.6), C(7, f(0.5, 1.3), end(0.5), 0.02, 0, 1.3, 1)],
  [B(4, f(0.25), 1.0, end(0.05), f(0.75), 2.2, end(0)), B(3, 0, 0, 1.5, 0.4, 1.8, end(1))],
];

const chairs = (th, back) => [-1, 1].flatMap((s) => {
  const x = s * 0.62, sh = th - 0.3, bx = x + s * 0.2;
  const l = [B(8, x - 0.2, sh - 0.04, -0.2, x + 0.2, sh, 0.2)];
  if (back) l.push(B(8, bx - 0.02, sh + 0.1, -0.19, bx + 0.02, sh + 0.42, 0.19));
  for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) l.push(B(7, x + a * 0.17 - 0.015, 0, b * 0.17 - 0.015, x + a * 0.17 + 0.015, sh, b * 0.17 + 0.015, 1));
  return l;
});
const setting = (th, top, back) => [top, C(7, 0, 0, 0.035, 0, th), ...chairs(th, back), C(9, 0.12, 0.08, 0.04, th, th + 0.12, 1), C(9, -0.15, -0.05, 0.11, th, th + 0.03, 1),
  S(10, 0, end(0.8), 0, 0.17, 0.11, 0.17), B(7, -0.006, end(0.75), -0.006, 0.006, end(0), 0.006, 1)];
const desk = (screen) => [B(2, -0.75, 0.72, -0.05, 0.75, 0.76, 0.65), B(1, -0.7, 0.3, 0.6, 0.7, 0.72, 0.63), B(8, -0.22, 0.45, -0.55, 0.22, 0.5, -0.12), B(8, -0.22, 0.5, -0.58, 0.22, 0.98, -0.54),
  B(7, -0.7, 0, 0, -0.66, 0.72, 0.6, 1), B(7, 0.66, 0, 0, 0.7, 0.72, 0.6, 1), ...(screen ? [B(19, -0.28, 0.9, 0.4, 0.28, 1.24, 0.43), B(20, -1, 0, 0.7, 1, 1.3, 0.75, 1)] : [])];
const GRID = [
  [2.3, 2.0, 0.9, 0.9, 0.8, 2.2, 0.85, setting(0.75, C(2, 0, 0, 0.38, 0.71, 0.75), true)],
  [2.3, 2.0, 1.4, 0.9, 0.8, 2.2, 0.85, setting(0.75, B(2, -0.38, 0.71, -0.38, 0.38, 0.75, 0.38), true)],
  [2.3, 2.0, 0.9, 3.0, 0.8, 0.8, 0.8, setting(1.05, C(2, 0, 0, 0.36, 1.01, 1.05), false)],
  [2.6, 2.8, 1.6, 1.6, 2.0, 1.6, 0.9, [B(2, -0.6, 0, -0.5, 0.6, 0.8, 0.5), B(12, -0.4, 0.8, -0.3, 0.1, 1.05, 0.2), B(12, 0.15, 0.8, -0.1, 0.45, 0.95, 0.3, 1)]],
  [2.4, 2.2, 0.9, 0.9, 2.4, 1.4, 0.85, [B(14, -0.8, 0.7, -0.25, 0.8, 1.6, 0.25), B(7, -0.8, 0, -0.02, -0.76, 1.65, 0.02, 1), B(7, 0.76, 0, -0.02, 0.8, 1.65, 0.02, 1)]],
  [2.2, 2.0, 0.9, 1.0, 2.6, 1.2, 0.9, [B(2, -0.9, 0.85, -0.6, -0.5, 0.9, 0.6), B(18, -0.95, 1.1, -0.4, -0.92, 2.0, 0.4), C(8, 0.1, 0, 0.28, 0.5, 0.65), B(8, 0.32, 0.6, -0.25, 0.42, 1.15, 0.25), C(5, 0.1, 0, 0.06, 0, 0.5, 1)]],
  [2.6, 2.6, 1.0, 1.0, 1.2, 1.0, 0.9, desk(true)],
  [2.6, 3.4, 1.6, 1.6, 3.0, 2.2, 1, [B(3, -0.45, 0, -1.3, 0.45, 1.6, 1.3)]],
  [4, 4, 9, 9, 9, 9, 0, []],
  [2.2, 2.0, 1.2, 1.0, 1.2, 1.4, 0.95, desk(false)],
];

const fr = Math.fround, fract = (x) => fr(x - Math.floor(x));
export function hash3(x, y) {
  let a = fract(fr(fr(x) * fr(0.1031))), b = fract(fr(fr(y) * fr(0.1030))), c = fract(fr(fr(x) * fr(0.0973)));
  const d = fr(fr(fr(a * fr(b + fr(33.33))) + fr(b * fr(a + fr(33.33)))) + fr(c * fr(c + fr(33.33))));
  a = fr(a + d); b = fr(b + d); c = fr(c + d);
  return [fract(fr(fr(a + b) * c)), fract(fr(fr(a + c) * b)), fract(fr(fr(b + a) * a))];
}
const mix = (a, b, t) => a + (b - a) * t;

export function look(kind, seed) {
  const r = hash3(seed, 1.7), l = hash3(seed, 5.5), w = hash3(seed, 9.1);
  const k = mix(0.7, 1.1, r[1]) * (kind === 2 ? 0.45 : 1);
  const wall = [0, 1, 2].map((i) => mix([0.62, 0.58, 0.52][i], [0.5, 0.52, 0.55][i], r[0]) * k);
  const t = kind === 6 || kind === 7 || kind === 9 ? 0.6 + l[0] * 0.4 : l[0] * 0.6;
  return { wall, lamp: [0, 1, 2].map((i) => mix([1, 0.72, 0.45][i], [1, 0.9, 0.8][i], t)), r: w };
}

const resolve = ([shape, id, det, ...c], ext) => {
  const v = c.map(([k, m], i) => k * ext[i % 3] + m);
  return { shape, id, det, lo: v.slice(0, 3), hi: v.slice(3) };
};
const bound = (list) => ({ lo: [0, 1, 2].map((i) => Math.min(...list.map((b) => Math.min(b.lo[i], b.hi[i]))) - 0.01), hi: [0, 1, 2].map((i) => Math.max(...list.map((b) => Math.max(b.lo[i], b.hi[i]))) + 0.01) });
const mid = (b, i) => (b.lo[i] + b.hi[i]) / 2;
const area = ({ lo, hi }) => { const [x, y, z] = hi.map((v, i) => v - lo[i]); return x * y + y * z + x * z; };

function clusters(list, most = 4) {
  if (list.length <= most) return [list];
  let best = null;
  for (let ax = 0; ax < 3; ax++) {
    const s = list.slice().sort((a, b) => mid(a, ax) - mid(b, ax));
    for (let i = 2; i <= s.length - 2; i++) {
      const A = s.slice(0, i), B = s.slice(i), c = area(bound(A)) * A.length + area(bound(B)) * B.length;
      if (!best || c < best.c) best = { c, A, B };
    }
  }
  return [...clusters(best.A, most), ...clusters(best.B, most)];
}

function emit(out, items, whole) {
  const at = () => out.length / 4, start = at();
  const one = (b) => out.push(...b.lo, b.id, ...b.hi, b.shape);
  const group = (list, body) => { const g = bound(list), o = out.length; out.push(...g.lo, -1, ...g.hi, 0); body(); out[o + 7] = at(); };
  const part = (list) => {
    if (!list.length) return;
    const near = (a, b) => mid(a[0], 2) - mid(b[0], 2);
    const body = () => {
      if (list.length <= 3) { list.slice().sort((a, b) => mid(a, 2) - mid(b, 2)).forEach(one); return; }
      for (const c of clusters(list).sort(near)) { if (c.length > 1) group(c, () => c.forEach(one)); else one(c[0]); }
    };
    if (whole && list.length > 2) group(list, body); else body();
  };
  part(items.filter((b) => !b.det));
  const coarse = at();
  part(items.filter((b) => b.det));
  return [start, coarse, at()];
}

export const ROOM_ROWS = 8;

export const BAKE = { slopes: [-2.4, -1.2, 0, 1.2, 2.4], w: 128, h: 64, dist: 12, most: 38 };

const deep = (r) => (r[2] > 6 ? 1 : 0);
const dim = (r) => (r[5] < 0.2 ? 1 : 0);
const span = (r) => (!deep(r) ? 0 : r[0] < 6.5 ? 1 : r[0] < 12 ? 2 : 3);

export function prototypes(src) {
  const n = src.length / 16, groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = Array.from(src.subarray(i * 16, i * 16 + 16)), k = [r[3], deep(r), dim(r), span(r), r[6], r[7]].join();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const med = (l, f) => l.map(f).sort((a, b) => a - b)[l.length >> 1];
  const all = [...groups.values()].sort((a, b) => b.length - a.length);
  const kept = new Set(), have = new Set();
  for (const l of all) { const k = [l[0][3], deep(l[0]), dim(l[0])].join(); if (!have.has(k)) { have.add(k); kept.add(l); } }
  for (const l of all) if (kept.size < BAKE.most) kept.add(l);
  const list = [...kept].slice(0, BAKE.most).map((l) => {
    const W = Math.min(16, Math.max(3.5, med(l, (r) => r[0]))), H = med(l, (r) => r[1]), D = med(l, (r) => r[2]);
    const ow = Math.min(W - 0.4, Math.max(0.5, med(l, (r) => r[14] - r[12]))), y0 = med(l, (r) => r[13]), y1 = Math.min(H - 0.1, med(l, (r) => r[15]));
    const r0 = l[l.length >> 1];
    const acc = [8, 9, 10].map((c) => l.reduce((s, r) => s + r[c], 0) / l.length);
    const r = [W, H, D, r0[3], r0[4], Math.max(0.04, med(l, (q) => q[5])), r0[6], r0[7], ...acc, 0, (W - ow) / 2, y0, (W + ow) / 2, y1];
    return { r, eye: deep(r) ? 1.6 : 0.6, look: look(r[3], r[4]) };
  });
  const memo = new Map();
  const of = (r) => {
    const k = [r[3], deep(r), dim(r), r[6], r[7], Math.round(Math.log(r[0]) * 6)].join();
    let best = memo.get(k);
    if (best !== undefined) return best;
    let bc = 1e9; best = 0;
    list.forEach(({ r: p }, i) => {
      const c = (p[3] !== r[3] ? 100 : 0) + (deep(p) !== deep(r) ? 30 : 0) + (dim(p) !== dim(r) ? 20 : 0) + (p[6] !== r[6] ? 3 : 0) + (p[7] !== r[7] ? 3 : 0) + Math.abs(Math.log(p[0] / r[0])) * 6;
      if (c < bc) { bc = c; best = i; }
    });
    memo.set(k, best);
    return best;
  };
  return { list, of };
}

const reach = (r) => { const a = Math.max(0.1, (r[14] - r[12]) * (r[15] - r[13])); return a / (a + 2.2 * ((r[2] * 0.5) ** 2 + 0.3)); };

export function roomTables(src, P = { list: [], of: () => 0 }) {
  const n = src.length / 16, head = FIXED.length * 4, base = head + P.list.length * 2, total = n + P.list.length;
  const out = new Array((base + total * ROOM_ROWS) * 4).fill(0);
  const put = (at, v) => { for (let i = 0; i < v.length; i++) out[at * 4 + i] = v[i]; };
  GRID.forEach((g, k) => put(k * 4, [g[0], g[1], g[6], k <= 2 ? 0.3 : 0, g[2], g[3], g[4], g[5]]));
  P.list.forEach(({ r, eye, look: L }, i) => put(head + i * 2, [r[0], r[1], r[2], eye, ...L.wall, r[5]]));
  const seen = new Map(), grids = new Map();
  const q8 = (v) => Math.round(Math.min(3.9, Math.max(0.3, v)) * 64);
  for (let i = 0; i < total; i++) {
    const r = i < n ? Array.from(src.subarray(i * 16, i * 16 + 16)) : P.list[i - n].r, ext = r.slice(0, 3), kind = Math.min(FIXED.length - 1, Math.max(0, r[3] | 0));
    const key = [kind, ...ext.map((v) => Math.round(v * 50))].join(), gk = kind + ':' + Math.round(ext[1] * 50);
    let L = seen.get(key), G = grids.get(gk);
    if (!L) seen.set(key, (L = emit(out, FIXED[kind].map((b) => resolve(b, ext)), false)));
    if (!G) grids.set(gk, (G = emit(out, GRID[kind][7].map((b) => resolve(b, ext)), true)));
    const C = look(kind, r[4]);
    let code = 0;
    if (i < n && P.list.length) {
      const j = P.of(r), p = P.list[j].r;
      code = j + q8(reach(r) / reach(p)) * 64 + q8(r[5] / p[5]) * 16384;
    }
    put(base + i * ROOM_ROWS, [...r, ...C.wall, L[0], ...C.lamp, L[1], L[2], G[0], G[1], G[2], ...C.r, code]);
  }
  return { table: new Float32Array(out), base, head, count: n };
}
