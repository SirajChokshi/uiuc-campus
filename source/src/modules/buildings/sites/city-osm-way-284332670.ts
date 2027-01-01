import { SURF, at, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xcfc7b6 };
const METAL: Surf = { s: SURF.seam, c: 0x9a9c9b };
const RIB: Surf = { s: SURF.metal, c: 0x7d7f7e };
const PAVE: Surf = { s: SURF.concrete, c: 0xa9a59c };

function block(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else k.m.wall(e, s0, s1, y0, y1, s0, y0, k.lod === 2 ? d + 0.08 : d);
}

function pier(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open: number, cap = false) {
  const m = k.m;
  if (k.lod === 0) { m.ebox(e, s0, s1, y0, y1, o0, o1, open); return; }
  m.wall(e, s0, s1, y0, y1, s0, y0, o1);
  if (k.lod === 2) return;
  if (cap) { m.faceTo([at(e, s0, y1, o1), at(e, s1, y1, o1), at(e, s1, y1, o0), at(e, s0, y1, o0)], 0, 1, 0); return; }
  m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, o1), at(e, s0, y1, o1), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, o1), at(e, s1, y1, o1), at(e, s1, y1, o0)], e.tx, 0, e.tz);
}

function gable(k: MassSite, x0: number, x1: number, zc: number, hw: number, rise: number, brick: Surf, east = true) {
  const m = k.m, y = k.mass.y1, t = y + rise;
  m.paint(METAL);
  for (const g of [-1, 1]) m.faceTo([[x0, y, zc + g * hw], [x1, y, zc + g * hw], [x1, t, zc], [x0, t, zc]], 0, hw, g * rise);
  m.paint(brick).faceTo([[x0, y, zc - hw], [x0, y, zc + hw], [x0, t, zc]], -1, 0, 0);
  if (east || k.lod === 0) m.faceTo([[x1, y, zc - hw], [x1, y, zc + hw], [x1, t, zc]], 1, 0, 0);
  if (k.lod === 0) {
    m.paint(RIB).box((x0 + x1) / 2, t - 0.08, zc, x1 - x0, 0.16, 0.5);
    for (let x = x0 + 1.2; x < x1 - 0.5; x += 2.4) for (const g of [-1, 1]) {
      const a: P3 = [x, y + 0.03, zc + g * hw], b: P3 = [x, t + 0.03, zc];
      m.faceTo([a, [x + 0.06, a[1], a[2]], [x + 0.06, b[1], b[2]], b], 0, hw, g * rise);
    }
  }
}

function parapet(k: MassSite, e: Edge, prof: [number, number][], y0: number, th: number, brick: Surf) {
  const m = k.m;
  for (let i = 0; i < prof.length - 1; i++) {
    const [a, ya] = prof[i], [b, yb] = prof[i + 1];
    if (b - a < 0.01) {
      if (k.lod === 2 || (k.lod === 1 && Math.abs(yb - ya) < 0.3)) continue;
      const g = yb > ya ? -1 : 1, lo = Math.min(ya, yb), hi = Math.max(ya, yb);
      m.paint(brick).faceTo([at(e, a, lo, 0), at(e, a, lo, -th), at(e, a, hi, -th), at(e, a, hi, 0)], e.tx * g, 0, e.tz * g);
      continue;
    }
    m.paint(brick).faceTo([at(e, a, y0), at(e, b, y0), at(e, b, yb), at(e, a, ya)], e.nx, 0, e.nz);
    if (k.lod < 2) m.faceTo([at(e, a, y0, -th), at(e, b, y0, -th), at(e, b, yb, -th), at(e, a, ya, -th)], -e.nx, 0, -e.nz);
    if (k.lod === 2) continue;
    m.paint(STONE).faceTo([at(e, a, ya, 0.05), at(e, b, yb, 0.05), at(e, b, yb, -th - 0.05), at(e, a, ya, -th - 0.05)], 0, 1, 0);
    m.faceTo([at(e, a, ya - 0.18, 0.05), at(e, b, yb - 0.18, 0.05), at(e, b, yb, 0.05), at(e, a, ya, 0.05)], e.nx, 0, e.nz);
  }
}

function coping(k: MassSite, w: Wall) {
  const e = w.e;
  if (k.lod === 2) return;
  k.m.paint(STONE);
  if (k.lod === 0) { for (const r of w.runs) if (r.hide <= k.top - 0.3) k.m.ebox(e, r.s0, r.s1, k.top - 0.2, k.top + 0.03, -0.35, 0.06); return; }
  let a = -1, b = -1;
  for (const r of w.runs) {
    if (r.hide > k.top - 0.3) continue;
    if (a >= 0 && Math.abs(r.s0 - b) < 0.05) { b = r.s1; continue; }
    if (a >= 0) block(k, e, a, b, k.top - 0.2, k.top + 0.03, 0.06);
    a = r.s0; b = r.s1;
  }
  if (a >= 0) block(k, e, a, b, k.top - 0.2, k.top + 0.03, 0.06);
}

interface Bays { groups: { a: number; b: number; y0: number; y1: number }[]; spots: number[] }
const laid = new WeakMap<Wall, Bays>();
function baysOf(k: MassSite, w: Wall, foot: number): Bays {
  const had = laid.get(w);
  if (had) return had;
  const e = w.e, wins = D.windows(k, w).sort((a, b) => a.s - b.s);
  const out: Bays = { groups: [], spots: [] }, groups = out.groups;
  laid.set(w, out);
  if (!wins.length) return out;
  for (const o of wins) {
    const g = groups[groups.length - 1];
    if (g && o.s0 - g.b < 1.2 && Math.abs(o.y0 - g.y0) < 0.2) g.b = o.s1;
    else groups.push({ a: o.s0, b: o.s1, y0: o.y0, y1: o.y1 });
  }
  const spots: number[] = [];
  for (let i = 0; i < groups.length - 1; i++) { const gap = groups[i + 1].a - groups[i].b; if (gap > 1 && gap < 5) spots.push(groups[i].b + gap / 2); }
  const first = groups[0].a - 1.1, last = groups[groups.length - 1].b + 1.1;
  if (first > 0.4) spots.push(first);
  if (last < e.len - 0.4) spots.push(last);
  for (const s of spots) {
    if (k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < 4.2)) continue;
    const r = w.runs.find((q) => s > q.s0 && s < q.s1);
    if (r && r.hide <= foot + 0.3) out.spots.push(s);
  }
  return out;
}
function bays(k: MassSite, w: Wall, foot: number, head: number, street: boolean, piers = true) {
  if (k.lod === 2 || (k.lod === 1 && !street)) return;
  const e = w.e, { groups, spots } = baysOf(k, w, foot);
  if (!groups.length) return;
  k.m.paint(STONE);
  for (const g of groups) {
    block(k, e, g.a - 0.12, g.b + 0.12, g.y0 - 0.16, g.y0, 0.1);
    if (piers) block(k, e, g.a - 0.12, g.b + 0.12, g.y1, g.y1 + 0.22, 0.05);
  }
  if (!piers) return;
  const brick = w.style.wall;
  if (k.lod === 1) return;
  for (const s of spots) {
    k.m.paint(brick); block(k, e, s - 0.35, s + 0.35, foot, head, 0.22);
    k.m.paint(STONE); block(k, e, s - 0.4, s + 0.4, head, head + 0.18, 0.27);
  }
}

function entry(k: MassSite, d: Door, hw: number, rise: number, deep: number) {
  const m = k.m, e = d.wall.e, c = d.s, brick = d.wall.style.wall, top = k.top;
  const g = d.ground + d.rise, head = g + d.h, j = d.w / 2;
  parapet(k, e, [[c - hw - 1.4, top + rise * 0.5], [c - hw, top + rise * 0.5], [c - hw, top + rise], [c + hw, top + rise], [c + hw, top + rise * 0.5], [c + hw + 1.4, top + rise * 0.5]], top - 0.5, 0.4, brick);
  for (const s of [-1, 1]) {
    const x = c + s * (hw + 1.4);
    if (k.lod < 2) m.paint(brick).faceTo([at(e, x, top - 0.5), at(e, x, top - 0.5, -0.4), at(e, x, top + rise * 0.5, -0.4), at(e, x, top + rise * 0.5)], e.tx * s, 0, e.tz * s);
    const p = c + s * (hw - 0.4);
    m.paint(brick); pier(k, e, p - 0.4, p + 0.4, k.lod === 2 ? top : d.ground - 0.5, top + rise + (k.lod === 2 ? 0.65 : 0.45), -0.4, 0.3, 1);
    if (k.lod < 2) { m.paint(STONE); pier(k, e, p - 0.46, p + 0.46, top + rise + 0.45, top + rise + 0.65, -0.46, 0.36, 0, true); }
  }
  m.paint(STONE);
  if (k.lod === 2) { block(k, e, c - j - 0.8, c + j + 0.8, d.ground - 0.3, head + 0.5, 0.08); return; }
  block(k, e, c - j - 0.8, c - j, d.ground - 0.3, head, 0.08);
  block(k, e, c + j, c + j + 0.8, d.ground - 0.3, head, 0.08);
  block(k, e, c - j - 0.8, c + j + 0.8, head, head + (k.lod ? 0.62 : 0.5), 0.12);
  if (k.lod < 2) {
    const P = (s: number, o: number, dy = 0): P3 => { const p = at(e, s, 0, o); return [p[0], k.groundY(p[0], p[2]) + 0.08 + dy, p[2]]; };
    const n = k.lod ? 1 : Math.ceil(e.len / 4), far = deep + 1.0;
    m.paint(PAVE);
    for (let i = 0; i < n; i++) {
      const a = (e.len * i) / n, b = (e.len * (i + 1)) / n;
      m.faceTo([P(a, -0.1), P(b, -0.1), P(b, far), P(a, far)], 0, 1, 0);
      if (k.lod === 0) m.faceTo([P(a, far), P(b, far), P(b, far, -0.5), P(a, far, -0.5)], e.nx, 0, e.nz);
    }
    if (k.lod) return;
    m.paint(STONE);
    block(k, e, c - j - 0.9, c + j + 0.9, head + 0.5, head + 0.62, 0.2);
  }
}

function plainUnits(k: MassSite) {
  const m = k.m, n = (k.detail.elements ?? []).reduce((t, el) => t + (el.kind === 'hvac' ? el.count ?? 1 : 0), 0);
  const V = 76, I = 120, v0 = m.nv - n * V, i0 = m.ni - n * I;
  if (!n || v0 < 0 || i0 < 0 || m.facade) return;
  const f = m.f, { ux, uz } = k.detail.roof.box;
  const units: number[][] = [];
  for (let u = 0; u < n; u++) {
    const v = v0 + u * V;
    if (f[v * 10 + 9] !== -7101 || f[(v + 20) * 10 + 9] !== -7103 || f[(v + 68) * 10 + 9] !== -7104 || Math.min(m.idx[i0 + u * I], m.idx[i0 + u * I + 1], m.idx[i0 + u * I + 2]) !== v) return;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = v * 10; i < (v + 68) * 10; i += 10) {
      const a = f[i] * ux + f[i + 2] * uz, b = f[i + 2] * ux - f[i] * uz;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]);
    }
    const c = (v + 16) * 4;
    units.push([(a0 + a1) / 2, (b0 + b1) / 2, a1 - a0, b1 - b0, y0, y1, (m.c[c] << 16) | (m.c[c + 1] << 8) | m.c[c + 2]]);
  }
  m.nv = v0; m.ni = i0;
  for (const [a, b, sa, sb, y0, y1, c] of units) m.paint({ c: shade(c, 0.93), s: SURF.plain }, -7101).box(a * ux - b * uz, y0, a * uz + b * ux, sa, y1 - y0, sb, ux, uz, 1);
  m.style = 0;
}

function build(k: MassSite) {
  if (k.lod === 1) plainUnits(k);
  const q = k.mass, base = k.model.base, brick = k.detail.style.wall, m = k.m;
  const zc = -1059;
  if (q.part === 6) {
    if (k.lod < 2) m.paint(STONE).box(-907.4, q.y1 - 0.5, zc, 1.8, 0.3, 2.0, 1, 0, k.lod ? 3 : 0);
    return;
  }
  if (q.part === 0) {
    gable(k, -900.6, -862.4, zc, 11, 3.6, brick);
    for (const w of k.detail.walls) {
      const e = w.e;
      if (e.nx > 0.9) {
        const c = e.len / 2, y = (o: number) => base + 9.4 + Math.max(0, 3.6 * (1 - Math.abs(o) / 11));
        const prof: [number, number][] = [[-c, base + 9.3], [-11, base + 9.3], [-11, y(11)], [-2.2, y(2.2)], [-2.2, base + 13.2], [2.2, base + 13.2], [2.2, y(2.2)], [11, y(11)], [11, base + 9.3], [c, base + 9.3]];
        if (k.lod === 2) { prof.splice(7, 1); prof.splice(2, 1); }
        parapet(k, e, prof.map(([o, h]) => [c + o, h]), q.y1 - 0.1, 0.4, brick);
        if (k.lod < 2) for (const s of [0, e.len]) m.paint(brick).faceTo([at(e, s, q.y1), at(e, s, q.y1, -0.4), at(e, s, base + 9.3, -0.4), at(e, s, base + 9.3)], e.tx * (s ? 1 : -1), 0, e.tz * (s ? 1 : -1));
        for (const [o, h] of [[1.3, 14.1], [3.9, 13.3]]) for (const g of [-1, 1]) {
          const s = c + g * o, hw = 0.4, d = 0.45;
          m.paint(brick); pier(k, e, s - hw, s + hw, k.lod === 2 ? base + 11 : base + 3.7, base + h - 0.3, -0.4, d, 1);
          m.paint(STONE); pier(k, e, s - hw - 0.05, s + hw + 0.05, base + h - 0.3, base + h, -0.45, d + 0.05, 0, true);
        }
        bays(k, w, base + 3.8, base + 8.5, true);
        continue;
      }
      coping(k, w);
      bays(k, w, base + 3.8, base + 8.5, true);
    }
    return;
  }
  if (q.part === 5) {
    gable(k, -906.7, -900.6, zc, 6.5, 2.3, brick, false);
    for (const w of k.detail.walls) { coping(k, w); bays(k, w, base + 3.8, base + 8.5, false); }
    return;
  }
  for (const d of k.doors) entry(k, d, d.main ? 3.4 : 3.0, d.main ? 1.1 : 0.9, d.main ? 1.4 : 1.8);
  for (const w of k.detail.walls) {
    const street = w.e.nz < -0.9 || w.e.nx > 0.9;
    coping(k, w);
    bays(k, w, base - 0.3, base + 3.5, street, false);
  }
}

export default {
  id: 'osm:way/284332670',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSign: true }); },
  draw: build,
} satisfies Site;
