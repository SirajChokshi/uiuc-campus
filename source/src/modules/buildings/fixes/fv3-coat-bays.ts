
import type { Cut, MeshBuf, Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';

const SNAP = 0.03;
const HAIRLINE = 0.1;
const BEHIND = 0.02;
const GLASS = 0.09;

interface Patch { s0: number; s1: number; y0: number; y1: number; k: number }
type Corner = number[];

function lines(a: number, b: number, free: number[]) {
  const out = [a];
  for (const x of free.filter((v) => v > a && v < b - SNAP).sort((p, q) => p - q)) if (x - out[out.length - 1] >= SNAP) out.push(x);
  out.push(b);
  return out;
}

function clip(p: Corner[], axis: number, at: number, side: number) {
  const out: Corner[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], da = (a[axis] - at) * side, db = (b[axis] - at) * side;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db), c = a.map((v, k) => v + (b[k] - v) * t);
      c[axis] = at;
      out.push(c);
    }
  }
  return out;
}

export function exactCoats(m: MeshBuf, e: Edge, cuts: Cut[], s0: number, s1: number, y0: number, y1: number, from: number, row: { skin: number; pane: number; painted: number; lines: number; member: number }) {
  const glass = [row.pane, row.painted, row.lines, row.member].filter((k) => k !== m.style);
  const coats: Surf[] = [{ c: m.col & 0xffffff, s: m.surf }];
  const key = (c: number, s: number) => (c & 0xffffff) * 256 + s;
  const index = new Map<number, number>([[key(coats[0].c, coats[0].s), 0]]);
  const of = cuts.map((k) => {
    const q = key(k.coat!.c, k.coat!.s);
    let i = index.get(q);
    if (i === undefined) { index.set(q, (i = coats.length)); coats.push({ c: k.coat!.c & 0xffffff, s: k.coat!.s }); }
    return i;
  });
  if (coats.length < 2) return;
  const wide = cuts.map((k) => Math.min(k.s1 - k.s0, k.y1 - k.y0) >= HAIRLINE), drawn = cuts.filter((_, n) => wide[n]), ink = of.filter((_, n) => wide[n]);
  const xs = lines(s0, s1, drawn.flatMap((k) => [k.s0, k.s1])), ys = lines(y0, y1, drawn.flatMap((k) => [k.y0, k.y1]));

  const patches: Patch[] = [];
  let below: Patch[] = [];
  for (let j = 0; j < ys.length - 1; j++) {
    const y = (ys[j] + ys[j + 1]) / 2, row: Patch[] = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const x = (xs[i] + xs[i + 1]) / 2;
      let k = 0;
      for (let n = 0; n < drawn.length; n++) { const c = drawn[n]; if (c.s0 <= x && c.s1 >= x && c.y0 <= y && c.y1 >= y) k = ink[n]; }
      const last = row[row.length - 1];
      if (last && last.k === k) last.s1 = xs[i + 1]; else row.push({ s0: xs[i], s1: xs[i + 1], y0: ys[j], y1: ys[j + 1], k });
    }
    below = row.map((p) => {
      const under = below.find((q) => q.k === p.k && q.s0 === p.s0 && q.s1 === p.s1);
      if (under) { under.y1 = p.y1; return under; }
      patches.push(p);
      return p;
    });
  }

  const along = (i: number) => (m.f[i * 10] - e.a[0]) * e.tx + (m.f[i * 10 + 2] - e.a[1]) * e.tz;
  const out = (i: number) => (m.f[i * 10] - e.a[0]) * e.nx + (m.f[i * 10 + 2] - e.a[1]) * e.nz;
  const paint = (v: number, k: number) => { const { c, s } = coats[k], o = v * 4; m.c[o] = c >> 16; m.c[o + 1] = (c >> 8) & 255; m.c[o + 2] = c & 255; m.c[o + 3] = s; };
  const end = m.ni, later: { p: Corner[]; k: number }[] = [];
  const clampS = (s: number) => Math.min(s1, Math.max(s0, s)), clampY = (y: number) => Math.min(y1, Math.max(y0, y));
  let kept = from;

  for (let t = from; t < end;) {
    const first = m.idx[t];
    let lo = first, hi = first, u = t;
    for (; u < end; u += 3) {
      const a = m.idx[u], b = m.idx[u + 1], c = m.idx[u + 2], l = Math.min(a, b, c), h = Math.max(a, b, c);
      if (l > hi || h < lo) break;
      lo = Math.min(lo, l); hi = Math.max(hi, h);
    }
    const keep = () => { for (let i = t; i < u; i++) m.idx[kept++] = m.idx[i]; t = u; };
    const o = first * 10, style = m.f[o + 9], was = index.get(key((m.c[first * 4] << 16) | (m.c[first * 4 + 1] << 8) | m.c[first * 4 + 2], m.c[first * 4 + 3]));
    if (was === undefined) { keep(); continue; }
    let ds = 0, dy = 0;
    if (style !== m.style && style !== row.skin) {
      if (glass.includes(style)) { keep(); continue; }
      let deep = 0, proud = -Infinity;
      for (let v = lo; v <= hi; v++) { const d = out(v); deep = Math.min(deep, d); proud = Math.max(proud, d); }
      if (style !== 0) { if (proud < -GLASS) { keep(); continue; } }
      else {
        if (deep > -0.01 || proud > 0.005) { keep(); continue; }
        const ns = m.f[o + 3] * e.tx + m.f[o + 5] * e.tz, ny = m.f[o + 4], l = Math.hypot(ns, ny);
        if (l < 0.05) { keep(); continue; }
        ds = (-ns / l) * BEHIND; dy = (-ny / l) * BEHIND;
      }
    }
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let v = lo; v <= hi; v++) {
      const s = clampS(along(v) + ds), y = clampY(m.f[v * 10 + 1] + dy);
      a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, y); b1 = Math.max(b1, y);
    }
    const flatS = a1 - a0 < 2e-3, flatY = b1 - b0 < 2e-3;
    if (flatS) { a0 = a1 = Math.min(s1 - 1e-3, Math.max(s0 + 1e-3, (a0 + a1) / 2)); }
    if (flatY) { b0 = b1 = Math.min(y1 - 1e-3, Math.max(y0 + 1e-3, (b0 + b1) / 2)); }
    const over = patches.filter((p) => (flatS ? p.s0 <= a0 && p.s1 > a0 : p.s0 < a1 - 2e-3 && p.s1 > a0 + 2e-3) && (flatY ? p.y0 <= b0 && p.y1 > b0 : p.y0 < b1 - 2e-3 && p.y1 > b0 + 2e-3));
    if (!over.length) { keep(); continue; }
    if (over.every((p) => p.k === over[0].k)) {
      if (over[0].k !== was) for (let v = lo; v <= hi; v++) paint(v, over[0].k);
      keep(); continue;
    }
    const rim = patches.filter((p) => (flatS ? p.s0 <= a0 && p.s1 > a0 : p.s0 < a1 && p.s1 > a0) && (flatY ? p.y0 <= b0 && p.y1 > b0 : p.y0 < b1 && p.y1 > b0)).map((p) => ({
      k: p.k,
      s0: flatS || p.s0 === s0 ? -Infinity : p.s0, s1: flatS || p.s1 === s1 ? Infinity : p.s1,
      y0: flatY || p.y0 === y0 ? -Infinity : p.y0, y1: flatY || p.y1 === y1 ? Infinity : p.y1,
    }));
    const I = m.idx, corner = (v: number) => [along(v) + ds, m.f[v * 10 + 1] + dy, ...m.f.subarray(v * 10, v * 10 + 10)];
    const quad = u - t === 6 && I[t] === I[t + 3] && I[t + 2] === I[t + 4];
    const shapes = quad ? [[corner(I[t]), corner(I[t + 1]), corner(I[t + 2]), corner(I[t + 5])]] : [];
    if (!quad) for (let i = t; i < u; i += 3) shapes.push([corner(I[i]), corner(I[i + 1]), corner(I[i + 2])]);
    for (const tri of shapes) {
      for (const r of rim) {
        let p = tri;
        if (r.s0 > -Infinity) p = clip(p, 0, r.s0, 1);
        if (r.s1 < Infinity && p.length) p = clip(p, 0, r.s1, -1);
        if (r.y0 > -Infinity && p.length) p = clip(p, 1, r.y0, 1);
        if (r.y1 < Infinity && p.length) p = clip(p, 1, r.y1, -1);
        if (p.length > 2) later.push({ p, k: r.k });
      }
    }
    t = u;
  }
  m.ni = kept;
  const { col, surf, bay: b, style } = m;
  for (const { p, k } of later) {
    m.paint(coats[k], p[0][11], p[0][10]);
    const v = m.nv;
    for (const c of p) m.v(c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9]);
    for (let i = 1; i < p.length - 1; i++) m.tri(v, v + i, v + i + 1);
  }
  m.col = col; m.surf = surf; m.bay = b; m.style = style;
}
