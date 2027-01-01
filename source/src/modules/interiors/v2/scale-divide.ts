import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, clamp, cleanPoly, maxRect, overlaps, polyArea, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';

export interface Way { at: XZ; n: XZ; w: number;   rank: number;   need: number; span?: [XZ, XZ];   inside?: boolean }
export interface Frontage { p: XZ; q: XZ; n: XZ; id: number }
export interface Grain {
  keep: number;
  lead: boolean;
  cell: number;
  hall: number;
  side: number;
  behind: boolean;
  split?: boolean;
  apart?: boolean;
  rim?: boolean;
  small?: number;
  across?: boolean;
}
export type Role = 'keep' | 'hall' | 'cell';
export interface Part { poly: Polygon; role: Role; area: number; box: Rect;   clear: number;   crossed: number; order: number }
export interface Link { a: number; b: number; at: XZ; n: XZ; len: number }
export interface Division { parts: Part[]; links: Link[];   ways: { part: number; at: XZ }[];   out: { part: number; id: number; at: XZ; n: XZ }[] }

interface Zone { r: Rect; role: Role; g: number }

class Cover {
  g: Grid; m: Uint8Array; s: Int32Array; box: Rect; area: number; xs: number[] = []; zs: number[] = [];
  constructor(p: Polygon) {
    this.box = rectOf(p[0]); this.area = polyArea(p);
    const c = clamp(Math.sqrt(rArea(this.box) / 6000), 0.25, 0.75), g = (this.g = new Grid(this.box, c, 0));
    this.m = new Uint8Array(g.n); g.fill(p, (k) => (this.m[k] = 1));
    const W = g.w + 1, s = (this.s = new Int32Array(W * (g.h + 1)));
    for (let j = 0; j < g.h; j++) for (let i = 0, row = 0; i < g.w; i++) { row += this.m[j * g.w + i]; s[(j + 1) * W + i + 1] = s[j * W + i + 1] + row; }
    for (const r of p) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      if (Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) > 1) this.xs.push(a[0]);
      if (Math.abs(a[1] - b[1]) < 0.05 && Math.abs(a[0] - b[0]) > 1) this.zs.push(a[1]);
    }
  }
  in(r: Rect) {
    const g = this.g, W = g.w + 1, c = g.cell;
    const i0 = clamp(Math.round((r.x0 - g.x0) / c), 0, g.w), i1 = clamp(Math.round((r.x1 - g.x0) / c), 0, g.w), j0 = clamp(Math.round((r.z0 - g.z0) / c), 0, g.h), j1 = clamp(Math.round((r.z1 - g.z0) / c), 0, g.h);
    if (i1 <= i0 || j1 <= j0) return 0;
    return (this.s[j1 * W + i1] - this.s[j0 * W + i1] - this.s[j1 * W + i0] + this.s[j0 * W + i0]) * c * c;
  }
  rect(q: number[]): Rect {
    const g = this.g, snap = (v: number, l: number[]) => { let b = v, d = g.cell * 1.1; for (const x of l) if (Math.abs(x - v) < d) { d = Math.abs(x - v); b = x; } return b; };
    return { x0: snap(g.x0 + q[0] * g.cell, this.xs), z0: snap(g.z0 + q[1] * g.cell, this.zs), x1: snap(g.x0 + q[2] * g.cell, this.xs), z1: snap(g.z0 + q[3] * g.cell, this.zs) };
  }
}

const lo = (r: Rect, ax: number) => (ax ? r.z0 : r.x0), hi = (r: Rect, ax: number) => (ax ? r.z1 : r.x1), ext = (r: Rect, ax: number) => hi(r, ax) - lo(r, ax);
const mk = (ax: number, u0: number, u1: number, v0: number, v1: number): Rect => (ax ? { x0: v0, x1: v1, z0: u0, z1: u1 } : { x0: u0, x1: u1, z0: v0, z1: v1 });
const holds = (r: Rect, p: XZ, pad = 0) => p[0] >= r.x0 - pad && p[0] <= r.x1 + pad && p[1] >= r.z0 - pad && p[1] <= r.z1 + pad;
const off = (r: Rect, p: XZ) => Math.hypot(Math.max(r.x0 - p[0], 0, p[0] - r.x1), Math.max(r.z0 - p[1], 0, p[1] - r.z1));
const into = (w: Way, d = 0.6): XZ => (w.inside ? w.at : [w.at[0] + w.n[0] * d, w.at[1] + w.n[1] * d]);

function less(a: Rect, b: Rect): Rect[] {
  if (b.x0 >= a.x1 - 0.01 || b.x1 <= a.x0 + 0.01 || b.z0 >= a.z1 - 0.01 || b.z1 <= a.z0 + 0.01) return [a];
  const out: Rect[] = [], x0 = Math.max(a.x0, b.x0), x1 = Math.min(a.x1, b.x1);
  if (b.z0 > a.z0 + 0.01) out.push({ ...a, z1: b.z0 });
  if (b.z1 < a.z1 - 0.01) out.push({ ...a, z0: b.z1 });
  if (b.x0 > a.x0 + 0.01) out.push({ x0: a.x0, x1: x0, z0: Math.max(a.z0, b.z0), z1: Math.min(a.z1, b.z1) });
  if (b.x1 < a.x1 - 0.01) out.push({ x0: x1, x1: a.x1, z0: Math.max(a.z0, b.z0), z1: Math.min(a.z1, b.z1) });
  return out;
}
function lessZ(a: Rect, b: Rect): Rect[] {
  const t = (r: Rect): Rect => ({ x0: r.z0, x1: r.z1, z0: r.x0, z1: r.x1 });
  return less(t(a), t(b)).map(t);
}

function touch(a: Rect, b: Rect, tol = 0.05): { len: number; ax: number } {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  if (ox > 0.05 && Math.abs(oz) <= tol) return { len: ox, ax: 0 };
  if (oz > 0.05 && Math.abs(ox) <= tol) return { len: oz, ax: 1 };
  return { len: 0, ax: 0 };
}

function blocksOf(C: Cover, side: number): Rect[] {
  const g = C.g, m = C.m.slice(), out: Rect[] = [];
  for (let n = 0; n < 5; n++) {
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    if (!q) break;
    const r = C.rect(q);
    if (n && (Math.min(rw(r), rd(r)) < side || rArea(r) < Math.max(12, C.area * 0.06))) break;
    out.push(r);
    for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]);
  }
  for (const r of out) for (const ax of [0, 1]) for (const sg of [-1, 1]) {
    const edge = sg < 0 ? lo(r, ax) : hi(r, ax), bound = sg < 0 ? lo(C.box, ax) : hi(C.box, ax);
    let stop = bound;
    for (const o of out) if (o !== r && Math.min(hi(o, 1 - ax), hi(r, 1 - ax)) - Math.max(lo(o, 1 - ax), lo(r, 1 - ax)) > 0.1) {
      if (sg < 0 && hi(o, ax) <= edge + 0.1) stop = Math.max(stop, hi(o, ax));
      if (sg > 0 && lo(o, ax) >= edge - 0.1) stop = Math.min(stop, lo(o, ax));
    }
    const gap = Math.abs(stop - edge);
    if (gap < 0.01) continue;
    const strip = sg < 0 ? mk(ax, stop, edge, lo(r, 1 - ax), hi(r, 1 - ax)) : mk(ax, edge, stop, lo(r, 1 - ax), hi(r, 1 - ax));
    if (gap > side * 1.2 && C.in(strip) > rArea(strip) * 0.5) continue;
    Object.assign(r, sg < 0 ? mk(ax, stop, hi(r, ax), lo(r, 1 - ax), hi(r, 1 - ax)) : mk(ax, lo(r, ax), stop, lo(r, 1 - ax), hi(r, 1 - ax)));
  }
  return out;
}

interface Draft { zones: Zone[]; front?: Frontage; score: number }

export function divide(poly: Polygon, ways: Way[], frontage: Frontage[], G: Grain): Division | null {
  if (!ways.length) return null;
  if (G.rim) return rim(poly, ways, G);
  const got = attempt(poly, ways, frontage, G, false, false);
  if (G.apart) return got && sound(got, G) ? got : null;
  if (got && (!G.split || !got.parts.some((p) => p.role === 'hall'))) return got;
  if (G.split) { const cut = attempt(poly, ways, frontage, { ...G, behind: true, lead: true }, true, !G.lead && G.keep >= G.cell * 0.8); if (cut) return cut; }
  return got ?? attempt(poly, ways, frontage, { ...G, behind: true, lead: true }, true, false);
}

const RUN = 18;
const SHALLOWEST = 5.5;

function rim(poly: Polygon, ways: Way[], G: Grain): Division | null {
  const C = new Cover(poly), B = blocksOf(C, G.side)[0];
  if (!B) return null;
  const main = ways.slice().sort((a, b) => b.rank - a.rank)[0], holes = poly.slice(1).map(rectOf);
  const options: { d: Draft; s: number }[] = [];
  for (const ax of [0, 1]) for (const end of [0, 1]) {
    const W = ext(B, 1 - ax), L = ext(B, ax), depth = clamp(Math.sqrt(G.cell), 4, 5);
    if (L - depth < 7 || W < G.side * 2) continue;
    const n = Math.max(2, Math.min(4, Math.round((W * depth) / G.cell), Math.floor(W / 3.2))), each = Math.min(W / n, 6.5), len = each * n;
    if (each < 3) continue;
    const u0 = end ? hi(B, ax) - depth : lo(B, ax);
    for (const v0 of len < W - 0.1 ? [lo(B, 1 - ax), hi(B, 1 - ax) - len] : [lo(B, 1 - ax)]) {
      const row = mk(ax, u0, u0 + depth, v0, v0 + len);
      if (C.in(row) < rArea(row) * 0.95 || C.in(row) > C.area * 0.42 || holes.some((h) => overlaps(h, row))) continue;
      if (ways.some((w) => holds(row, into(w), w === main ? 2 : 0.8))) continue;
      const zones: Zone[] = [{ r: C.box, role: 'keep', g: 0 }];
      for (let i = 0; i < n; i++) zones.push({ r: mk(ax, u0, u0 + depth, v0 + each * i, v0 + each * (i + 1)), role: 'cell', g: 1 });
      options.push({ d: { zones, score: 0 }, s: off(row, main.at) + n * 2 });
    }
  }
  for (const o of options.sort((a, b) => b.s - a.s).slice(0, 3)) {
    const got = realize(poly, o.d, ways, { ...G, lead: true, behind: true }, into(main), false);
    if (got && got.links.every((l) => got.parts[l.b].role === 'keep') && got.parts.every((p) => p.role === 'keep' || !p.crossed)) return got;
  }
  return null;
}

function sound(D: Division, G: Grain) {
  const hall = (i: number) => D.parts[i].role === 'hall';
  return D.links.every((l) => hall(l.a) || hall(l.b)) && D.parts.every((p) => p.role === 'hall' || (p.clear >= G.side - 0.5 && p.area >= Math.min(12, G.cell * 0.6)));
}

export function ensuite(poly: Polygon, ways: Way[]): Division | null {
  const w = ways[0], B = rectOf(poly[0]);
  if (ways.length !== 1 || w.inside || !w.span || poly.length > 1 || polyArea(poly) < rArea(B) * 0.98) return null;
  const d = Math.abs(w.n[0]) > Math.abs(w.n[1]) ? 0 : 1, ax = 1 - d, W = ext(B, ax), D = ext(B, d);
  if (W < 3.9 || D < 8 || D < W * 1.8) return null;
  const pass = 1.9, bw = Math.min(W - pass, 2.8), bd = Math.max(clamp(D - 6.2, 2.8, 3.6), 7.4 / bw);
  if (bd > 3.9 || D - bd < 5.4) return null;
  const fwd = w.n[d] > 0, e = fwd ? lo(B, d) : hi(B, d), far = fwd ? e + bd : e - bd;
  const pt = (u: number, v: number): XZ => (ax ? [v, u] : [u, v]);
  const left = w.at[ax] <= (lo(B, ax) + hi(B, ax)) / 2 + 0.01;
  const c0 = left ? lo(B, ax) : hi(B, ax) - pass, at = pt(c0 + pass / 2, e);
  const [s0, s1] = [Math.min(w.span[0][ax], w.span[1][ax]), Math.max(w.span[0][ax], w.span[1][ax])];
  if (at[ax] - 0.75 < s0 || at[ax] + 0.75 > s1) return null;
  const bath = mk(ax, left ? hi(B, ax) - bw : lo(B, ax), left ? hi(B, ax) : lo(B, ax) + bw, Math.min(e, far), Math.max(e, far));
  const P = new Partition(poly, [bath.x0, bath.x1].filter((x) => x > B.x0 + 0.05 && x < B.x1 - 0.05), [bath.z0, bath.z1].filter((z) => z > B.z0 + 0.05 && z < B.z1 - 0.05));
  const merged = P.merge(P.pieces.map((q) => (holds(bath, [q.cx, q.cz]) ? 1 : 0)));
  const parts: Part[] = [];
  for (const i of [0, 1]) {
    const ps = merged.get(i) ?? [], q = ps.length === 1 ? cleanPoly(ps[0], 0.01) : null;
    if (!q) return null;
    parts.push({ poly: q, role: i ? 'cell' : 'keep', area: polyArea(q), box: rectOf(q[0]), clear: i ? bw : W, crossed: 0, order: i });
  }
  const door = pt((lo(bath, ax) + hi(bath, ax)) / 2, far), n: XZ = d ? [0, fwd ? -1 : 1] : [fwd ? -1 : 1, 0];
  return { parts, links: [{ a: 1, b: 0, at: door, n, len: bw }], ways: [{ part: 0, at }], out: [] };
}

function attempt(poly: Polygon, ways: Way[], frontage: Frontage[], G: Grain, loose: boolean, even: boolean): Division | null {
  const plainCut = loose && !!G.split;
  const holes = G.lead ? poly.slice(1).map(rectOf) : [];
  const C = new Cover(holes.length ? [poly[0]] : poly), blocks = blocksOf(C, G.side);
  if (!blocks.length) return null;
  ways = ways.slice().sort((a, b) => b.rank - a.rank);
  const main = ways[0], A = into(main);
  let first = blocks.reduce((b, r) => (off(r, A) < off(b, A) ? r : b), blocks[0]);
  if (rArea(first) < rArea(blocks[0]) * 0.35) first = blocks[0];
  const rest = blocks.filter((r) => r !== first);
  const deep = Math.max(G.side * 2.2, Math.sqrt(G.cell) * 1.55);

  const drafts: Draft[] = [];
  const add = (zones: Zone[] | null, front?: Frontage) => {
    if (!zones) return;
    const d = finish(zones, front);
    if (d) drafts.push(d);
  };

  function finish(skel: Zone[], front?: Frontage): Draft | null {
    const zones = skel.slice();
    const route = () => zones.filter((z) => z.role === 'hall' || (z.role === 'keep' && G.lead));
    const done = [first], todo = rest.slice();
    while (todo.length) {
      let bi = -1, bt = { len: 0, ax: 0 }, host = first;
      todo.forEach((r, i) => { for (const h of done) { const t = touch(r, h, 0.3); if (t.len > bt.len) { bt = t; bi = i; host = h; } } });
      if (bi < 0 || bt.len < G.hall) break;
      const S = todo.splice(bi, 1)[0];
      done.push(S);
      if (!plainCut) annex(zones, S, host, bt.ax, route());
    }
    for (const w of ways) {
      if (w.need < 3 || plainCut || holes.some((h) => holds(h, w.at, 0.5)) || route().some((z) => reaches(z.r, w))) continue;
      const p = into(w), home = done.find((r) => holds(r, p, 0.5));
      if (!home) continue;
      const br = branch(home, p, w, route());
      if (br) zones.push({ r: br, role: 'hall', g: 0 });
    }
    for (let n = 0; n < 4 && !plainCut; n++) {
      const R0 = route();
      let worst: Rect | null = null, wa = G.cell * 2.2;
      for (const B of done) {
        let free = [B];
        for (const z of zones) free = free.flatMap((f) => less(f, z.r));
        for (const f of free) {
          const a = C.in(f);
          if (a <= wa) continue;
          const c = contactOf(f, R0, front), ax = c[0] >= c[1] ? 0 : 1;
          if (!c[ax] || ext(f, 1 - ax) > deep * (front ? 1.5 : 1.35) || c[ax] < ext(f, ax) * 0.5) { worst = f; wa = a; }
        }
      }
      if (!worst || !serve(zones, worst, R0, front)) break;
    }
    const R = route();
    const cells: Zone[] = [];
    for (const B of done) {
      let best: Zone[] | null = null, bs = -Infinity;
      for (const cut of [less, lessZ]) {
        let free = [B];
        for (const z of zones) free = free.flatMap((f) => cut(f, z.r));
        free = joinFree(free);
        const got: Zone[] = [];
        let sc = 0;
        nook = !!G.small;
        for (const f of free) {
          const a = C.in(f);
          if (a < 2) continue;
          const thin = Math.min(rw(f), rd(f));
          if (thin < G.side * 0.8 || a < G.cell * 0.35) { sc -= a * 3; continue; }
          const parts = slice(f, R, front);
          if (!parts && loose) {
            const ax = rw(f) > rd(f) ? 0 : 1, L = ext(f, ax), n = Math.max(1, Math.min(Math.round(a / G.cell), Math.floor(L / G.side)));
            for (let i = 0; i < n; i++) got.push({ r: mk(ax, lo(f, ax) + (L * i) / n, lo(f, ax) + (L * (i + 1)) / n, lo(f, 1 - ax), hi(f, 1 - ax)), role: 'cell', g: 1 });
            continue;
          }
          if (!parts) { sc -= a * 2; got.push({ r: f, role: 'cell', g: 2 }); continue; }
          for (const c of parts) { got.push({ r: c, role: 'cell', g: 1 }); sc -= misfit(c); }
        }
        if (sc > bs) { bs = sc; best = got; }
      }
      cells.push(...best!);
    }
    if (!cells.length) return null;
    let score = 0;
    if (!zones.some((z) => z.role === 'keep')) {
      const roomy = cells.filter((c) => !G.small || C.in(c.r) > G.cell * 0.7);
      const k = (roomy.length ? roomy : cells.slice()).sort((a, b) => Math.abs(C.in(a.r) - G.keep) / G.keep + off(a.r, A) * 0.04 - (Math.abs(C.in(b.r) - G.keep) / G.keep + off(b.r, A) * 0.04))[0];
      k.role = 'keep';
    }
    const all = [...cells, ...zones];
    const halls = zones.filter((z) => z.role === 'hall');
    if (halls.some((z) => Math.max(rw(z.r), rd(z.r)) > RUN) || halls.reduce((s, z) => s + C.in(z.r), 0) > G.hall * RUN * 1.5) return null;
    for (const z of halls) score -= C.in(z.r) * 1.1 + 6;
    for (const c of cells) score -= misfit(c.r) + (c.g === 2 ? C.in(c.r) * 1.5 : 0);
    const covered = all.reduce((s, z) => s + C.in(z.r), 0);
    score -= Math.max(0, C.area - covered) * 1.5;
    for (const h of holes) {
      const k = all.find((z) => z.role === 'keep')!.r;
      if (h.x0 < k.x0 - 0.1 || h.x1 > k.x1 + 0.1 || h.z0 < k.z0 - 0.1 || h.z1 > k.z1 + 0.1 || zones.some((z) => z.role === 'hall' && overlaps(z.r, h))) return null;
    }
    for (const z of all) if (z.role === 'keep') {
      const a = C.in(z.r), asp = Math.max(rw(z.r), rd(z.r)) / Math.min(rw(z.r), rd(z.r));
      score -= Math.abs(Math.log(Math.max(a, 1) / G.keep)) * G.keep * 0.8 + Math.max(0, asp - 2) * G.keep * 0.8;
      if (G.lead && !reaches(z.r, main)) score -= plainCut ? 200 : 60;
      if (G.lead && G.behind && Math.abs(rw(z.r) - rw(first)) > 0.1 && Math.abs(rd(z.r) - rd(first)) > 0.1) score -= G.keep * 0.3;
    }
    for (const w of ways) {
      if (!w.need || R.some((z) => reaches(z.r, w))) continue;
      if (front && w.span && onFront(front, w.at)) continue;
      score -= w.need * (G.lead && G.behind && !plainCut ? 30 : 14);
    }
    return { zones: all, front, score };
  }

  function misfit(r: Rect) {
    const a = C.in(r), s = Math.min(rw(r), rd(r)), l = Math.max(rw(r), rd(r));
    return Math.abs(Math.log(Math.max(a, 1) / G.cell)) * G.cell * 0.35 + Math.max(0, a - G.cell * 1.7) * 1.2 + Math.max(0, l / s - 2) * 12 + Math.max(0, G.side - s) * 15;
  }

  function contactOf(f: Rect, R: Zone[], front?: Frontage) {
    const contact = [0, 0];
    for (const z of R) {
      if (z.role === 'keep' && !G.behind && R.some((o) => o.role === 'hall' && touch(f, o.r, 0.3).len >= 1.8)) continue;
      const t = touch(f, z.r, 0.3);
      if (t.len >= 1.8) contact[t.ax] = Math.max(contact[t.ax], t.len);
    }
    if (front) { const t = along(f, front); if (t.len >= 1.8) contact[t.ax] = Math.max(contact[t.ax], t.len); }
    return contact;
  }

  function serve(zones: Zone[], f: Rect, R: Zone[], front?: Frontage) {
    let best: { r: Rect[]; s: number } | null = null;
    const sources: { r: Rect; t: { len: number; ax: number } }[] = R.map((z) => ({ r: z.r, t: touch(f, z.r, 0.3) }));
    if (front) {
      const t = along(f, front);
      if (t.len) { const e = front.n[1 - t.ax] > 0 ? lo(f, 1 - t.ax) : hi(f, 1 - t.ax); sources.push({ r: front.n[1 - t.ax] > 0 ? mk(t.ax, t.a, t.b, e - 1, e) : mk(t.ax, t.a, t.b, e, e + 1), t }); }
    }
    for (const { r, t } of sources) {
      if (t.len < G.hall * 0.9) continue;
      const ax = t.ax, d = 1 - ax, D = ext(f, d), W = ext(f, ax), fwd = lo(f, d) >= hi(r, d) - 0.3, e = fwd ? lo(f, d) : hi(f, d);
      const c0 = Math.max(lo(f, ax), lo(r, ax)), c1 = Math.min(hi(f, ax), hi(r, ax));
      const inward = (len: number, v: number) => (fwd ? mk(d, e, e + len, v, v + G.hall) : mk(d, e - len, e, v, v + G.hall));
      const offer = (rs: Rect[], s: number) => { if (rs.every((q) => C.in(q) > rArea(q) * 0.8) && (!best || s > best.s)) best = { r: rs, s }; };
      if (W >= G.hall + G.side && D >= G.side) {
        const len = D > deep + G.side ? D - Math.min(deep * 0.75, Math.sqrt(G.cell)) : D;
        const opts = W >= G.hall + 2 * G.side ? [lo(f, ax) + (W - G.hall) / 2, c0, c1 - G.hall] : [lo(f, ax), hi(f, ax) - G.hall];
        for (const o of opts) {
          let v = clamp(o, c0, Math.max(c0, c1 - G.hall));
          const a = v - lo(f, ax), b = hi(f, ax) - v - G.hall;
          if (a > 0.01 && a < G.side) v = lo(f, ax) >= c0 - 0.3 ? lo(f, ax) : NaN; else if (b > 0.01 && b < G.side) v = hi(f, ax) <= c1 + 0.3 ? hi(f, ax) - G.hall : NaN;
          if (Number.isNaN(v)) continue;
          const l = v - lo(f, ax), m = hi(f, ax) - v - G.hall;
          offer([inward(len, v)], -Math.max(0, l - deep) - Math.max(0, m - deep) - Math.abs(l - m) * 0.2 + (D >= W ? 3 : 0));
        }
      }
      if (D >= G.hall + G.side && W > D) {
        const o = D >= G.hall + 2 * G.side ? (D - G.hall) / 2 : 0, u0 = fwd ? e + o : e - o - G.hall;
        const rs = [mk(ax, lo(f, ax), hi(f, ax), u0, u0 + G.hall)];
        if (o > 0) { let v = c0; if (v - lo(f, ax) < G.side && v > lo(f, ax) + 0.01) v = Math.min(c1 - G.hall, lo(f, ax) + G.side); rs.push(inward(o, v)); }
        offer(rs, 4 - Math.max(0, (o || D - G.hall) - deep));
      }
    }
    if (!best) return false;
    for (const r of (best as { r: Rect[] }).r) zones.push({ r, role: 'hall', g: 0 });
    return true;
  }

  function reaches(r: Rect, w: Way) {
    if (holds(r, into(w), 0.3) || (!w.inside && off(r, w.at) < 0.4)) return true;
    return !!w.span && !!slide(r, w);
  }

  function slide(r: Rect, w: Way): XZ | null {
    if (!w.span) return null;
    const [p, q] = w.span, ax = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]) ? 0 : 1, line = p[1 - ax] + w.n[1 - ax] * 0.6;
    if (line < lo(r, 1 - ax) || line > hi(r, 1 - ax)) return null;
    const half = Math.min(w.w, 2) / 2 + 0.2, a = Math.max(Math.min(p[ax], q[ax]), lo(r, ax)) + half, b = Math.min(Math.max(p[ax], q[ax]), hi(r, ax)) - half;
    if (b < a - 0.3) return null;
    const t = clamp(w.at[ax], Math.min(a, b), Math.max(a, b));
    return ax ? [p[0], t] : [t, p[1]];
  }

  function branch(B: Rect, p: XZ, w: Way | null, R: Zone[]): Rect | null {
    let best: Rect | null = null, bl = Infinity;
    for (const z of R) for (const ax of [0, 1]) {
      const c = p[1 - ax];
      if (c < lo(z.r, 1 - ax) - G.hall / 2 || c > hi(z.r, 1 - ax) + G.hall / 2) continue;
      const target = p[ax] < lo(z.r, ax) ? lo(z.r, ax) : p[ax] > hi(z.r, ax) ? hi(z.r, ax) : NaN;
      if (Number.isNaN(target)) continue;
      const len = Math.abs(target - p[ax]);
      if (len >= bl) continue;
      let v0 = clamp(c - G.hall / 2, lo(B, 1 - ax), hi(B, 1 - ax) - G.hall);
      if (v0 - lo(B, 1 - ax) < G.side * 0.8) v0 = lo(B, 1 - ax); else if (hi(B, 1 - ax) - v0 - G.hall < G.side * 0.8) v0 = hi(B, 1 - ax) - G.hall;
      if (Math.min(v0 + G.hall, hi(z.r, 1 - ax)) - Math.max(v0, lo(z.r, 1 - ax)) < G.hall * 0.7) continue;
      let u0 = Math.min(target, p[ax]), u1 = Math.max(target, p[ax]);
      const back = w && !w.inside && Math.abs(w.n[ax]) > 0.7 ? 1 : G.hall / 2;
      if (p[ax] < target) { u0 = Math.max(lo(B, ax), u0 - back); if (u0 - lo(B, ax) < G.side * 0.8) u0 = lo(B, ax); }
      else { u1 = Math.min(hi(B, ax), u1 + back); if (hi(B, ax) - u1 < G.side * 0.8) u1 = hi(B, ax); }
      const r = mk(ax, u0, u1, v0, v0 + G.hall);
      if (C.in(r) < rArea(r) * 0.8) continue;
      best = r; bl = len;
    }
    return best;
  }

  function annex(zones: Zone[], S: Rect, host: Rect, ax: number, R: Zone[]) {
    const d = 1 - ax, depth = ext(S, d), width = ext(S, ax), fwd = lo(S, d) >= hi(host, d) - 0.3;
    const edge = fwd ? lo(S, d) : hi(S, d), c0 = Math.max(lo(S, ax), lo(host, ax)), c1 = Math.min(hi(S, ax), hi(host, ax));
    const facing = R.filter((z) => Math.abs((fwd ? hi(z.r, d) : lo(z.r, d)) - edge) < 0.3).map((z) => [Math.max(c0, lo(z.r, ax)), Math.min(c1, hi(z.r, ax))]).filter(([a, b]) => b - a >= G.hall * 0.8);
    const open = facing.reduce((s, [a, b]) => s + b - a, 0);
    const wants = ways.some((w) => w.need >= 2 && holds(S, into(w), 0.3));
    if (!wants && open >= width * 0.6 && depth <= deep * 1.3) return;
    if (!wants && rArea(S) < G.cell * 1.6 && open >= 2) return;
    if (!R.length) return;
    let at = (c0 + c1) / 2;
    const arrive = facing.sort((a, b) => Math.abs((a[0] + a[1]) / 2 - at) - Math.abs((b[0] + b[1]) / 2 - at))[0];
    if (arrive) at = arrive[1] - arrive[0] < G.hall * 1.5 ? (arrive[0] + arrive[1]) / 2 : clamp(at, arrive[0] + G.hall / 2, arrive[1] - G.hall / 2);
    const run = (v: number, len: number) => {
      let v0 = clamp(v - G.hall / 2, lo(S, ax), Math.max(lo(S, ax), hi(S, ax) - G.hall));
      if (v0 - lo(S, ax) < G.side * 0.8) v0 = lo(S, ax); else if (hi(S, ax) - v0 - G.hall < G.side * 0.8) v0 = hi(S, ax) - G.hall;
      return { v0, r: fwd ? mk(d, edge, edge + len, v0, v0 + G.hall) : mk(d, edge - len, edge, v0, v0 + G.hall) };
    };
    const wide = width > depth * 1.3 && depth >= G.hall + G.side;
    const stop = depth > G.side * 3 && !wants ? depth - Math.min(deep * 0.7, Math.sqrt(G.cell)) : depth;
    if (wide) {
      const o = depth >= G.hall + 2 * G.side ? (depth - G.hall) / 2 : 0;
      const u0 = fwd ? edge + o : edge - o - G.hall;
      const bar = mk(ax, lo(S, ax), hi(S, ax), u0, u0 + G.hall);
      zones.push({ r: bar, role: 'hall', g: 0 });
      if (o > 0) zones.push({ r: run(at, o).r, role: 'hall', g: 0 });
    } else if (width >= G.hall + G.side) zones.push({ r: run(at, stop).r, role: 'hall', g: 0 });
    else if (wants) zones.push({ r: run(at, depth).r, role: 'hall', g: 0 });
    else if (open >= 2) return;
    else zones.push({ r: run(at, Math.min(depth, G.hall)).r, role: 'hall', g: 0 });
    if (!arrive) {
      const v = run(at, 1).v0 + G.hall / 2, e = fwd ? edge - 0.1 : edge + 0.1, p: XZ = d ? [v, e] : [e, v];
      const br = branch(host, p, null, R);
      if (br) zones.push({ r: br, role: 'hall', g: 0 });
    }
  }

  let nook = false;
  function slice(f: Rect, R: Zone[], front?: Frontage): Rect[] | null {
    const contact = contactOf(f, R, front);
    if (!contact[0] && !contact[1]) return null;
    const ax = contact[0] >= contact[1] ? 0 : 1, D = ext(f, 1 - ax);
    let L = ext(f, ax), u0 = lo(f, ax), small: Rect | null = null;
    const k = G.small ? Math.max(2.4, G.small / D) : 0;
    if (nook && D <= 6.5 && L - k >= G.side && contact[ax] > L - 0.5) { small = mk(ax, u0, u0 + k, lo(f, 1 - ax), hi(f, 1 - ax)); u0 += k; L -= k; nook = false; }
    const n = Math.max(1, Math.min(Math.round((C.in(f) - (small ? rArea(small) : 0)) / G.cell), Math.floor(L / G.side), Math.floor(L / Math.max(G.side, D / (G.apart && front ? 3.4 : 2.4)))));
    const out: Rect[] = [];
    for (let i = 0; i < n; i++) out.push(mk(ax, u0 + (L * i) / n, u0 + (L * (i + 1)) / n, lo(f, 1 - ax), hi(f, 1 - ax)));
    const served = (r: Rect) => R.some((z) => touch(r, z.r, 0.3).len >= 1.8) || (!!front && along(r, front).len >= 1.8);
    if (loose) return small ? [small, ...out] : out;
    for (let i = 0; i < out.length && out.length > 1;) {
      if (served(out[i])) { i++; continue; }
      const j = i ? i - 1 : 1, a = out[Math.min(i, j)], b = out[Math.max(i, j)];
      out.splice(Math.min(i, j), 2, mk(ax, lo(a, ax), hi(b, ax), lo(f, 1 - ax), hi(f, 1 - ax)));
      i = Math.max(0, i - 1);
    }
    return small ? [small, ...out] : out;
  }

  const B = first;
  const inward = G.across && !main.inside && Math.max(Math.abs(main.n[0]), Math.abs(main.n[1])) > 0.9 ? (Math.abs(main.n[0]) > Math.abs(main.n[1]) ? 0 : 1) : -1;
  const across = inward >= 0 && G.keep / ext(B, 1 - inward) >= Math.max(SHALLOWEST, ext(B, 1 - inward) * 0.4);
  for (const fr of across ? [] : frontage) {
    const t = along(B, fr);
    if (t.len < ext(B, t.ax) * (loose ? 0.3 : G.split ? 0.45 : 0.6) || ext(B, 1 - t.ax) > deep * (G.apart ? 1.9 : G.lead ? 1.45 : 1.1) || (G.lead && !G.behind)) continue;
    if (G.lead && G.keep > G.cell * 1.3) {
      const ax = t.ax, L = ext(B, ax), k = clamp(G.keep / ext(B, 1 - ax), G.side, L - G.side);
      const u0 = place(B, ax, A[ax], k);
      add([{ r: mk(ax, u0, u0 + k, lo(B, 1 - ax), hi(B, 1 - ax)), role: 'keep', g: 0 }], fr);
    } else add([], fr);
  }

  for (const ax of across ? [inward] : [0, 1]) {
    const L = ext(B, ax), W = ext(B, 1 - ax), u = clamp(A[ax], lo(B, ax), hi(B, ax)), v = clamp(A[1 - ax], lo(B, 1 - ax), hi(B, 1 - ax));
    const keeps: (Rect | null)[] = [];
    if (G.lead) {
      let k = clamp(even ? L / Math.max(2, Math.round(C.in(B) / G.cell)) : G.keep / W, G.side, L);
      if (across && L - k < G.side + 0.3 && L - G.side - 0.3 >= Math.max(SHALLOWEST, k * 0.75)) k = L - G.side - 0.3;
      if (L - k >= G.side) keeps.push(mk(ax, place(B, ax, u, k), place(B, ax, u, k) + k, lo(B, 1 - ax), hi(B, 1 - ax)));
      if (!even && !across && G.keep / W < Math.max(G.side, Math.sqrt(G.keep) * 0.75) && W > G.side * 2.5) {
        const kd = Math.min(L - G.side, Math.max(G.side, Math.sqrt(G.keep) * 0.9)), kw = clamp(G.keep / kd, G.side, W - G.side);
        if (kd >= G.side) { const a = place(B, ax, u, kd), b = place(B, 1 - ax, v, kw); keeps.push(mk(ax, a, a + kd, b, b + kw)); }
      }
    } else keeps.push(null);
    if (G.lead && holes.length) for (const K of keeps.slice()) {
      if (!K || ext(K, 1 - ax) < W - 0.1) continue;
      let a = Math.min(lo(K, ax), ...holes.map((h) => lo(h, ax) - 1.5)), b = Math.max(hi(K, ax), ...holes.map((h) => hi(h, ax) + 1.5));
      if (a - lo(B, ax) < G.side) a = lo(B, ax);
      if (hi(B, ax) - b < G.side) b = hi(B, ax);
      if (b - a < L - 0.1 && (a < lo(K, ax) - 0.1 || b > hi(K, ax) + 0.1)) keeps.push(mk(ax, a, b, lo(B, 1 - ax), hi(B, 1 - ax)));
    }
    for (const K of keeps) {
      const base: Zone[] = K ? [{ r: K, role: 'keep', g: 0 }] : [];
      if (K && G.behind) {
        add(base);
        if (!plainCut && ext(K, 1 - ax) > W - 0.1 && W >= G.hall + G.side) {
          const fwd = hi(K, ax) < hi(B, ax) - 0.1, s0 = fwd ? hi(K, ax) : lo(B, ax), s1 = fwd ? hi(B, ax) : lo(K, ax);
          const back = ways.filter((w) => w !== main && w.at[ax] > s0 - 0.5 && w.at[ax] < s1 + 0.5 && !reaches(K, w));
          if (back.length && (lo(K, ax) < lo(B, ax) + 0.1 || hi(K, ax) > hi(B, ax) - 0.1)) {
            const spots = [lo(B, 1 - ax), hi(B, 1 - ax) - G.hall, ...back.map((w) => clamp(w.at[1 - ax] - G.hall / 2, lo(B, 1 - ax), hi(B, 1 - ax) - G.hall))];
            for (const s of spots) {
              const l = s - lo(B, 1 - ax), r = hi(B, 1 - ax) - s - G.hall;
              if ((l > 0.01 && l < G.side) || (r > 0.01 && r < G.side)) continue;
              const spine: Zone = { r: mk(ax, s0, s1, s, s + G.hall), role: 'hall', g: 0 };
              add([...base, spine]);
              if (s1 - s0 >= G.hall + G.side) add([...base, spine, { r: mk(ax, fwd ? s1 - G.hall : s0, fwd ? s1 : s0 + G.hall, lo(B, 1 - ax), hi(B, 1 - ax)), role: 'hall', g: 0 }]);
            }
          }
        }
      }
      if (K && loose) add([{ r: K, role: 'keep', g: 0 }], frontage[0]);
      if (W < G.hall + G.side || plainCut) continue;
      const spots: number[] = [];
      if (W >= G.hall + 2 * G.side) spots.push(lo(B, 1 - ax) + (W - G.hall) / 2);
      if (W - G.hall <= deep * 1.4) spots.push(lo(B, 1 - ax), hi(B, 1 - ax) - G.hall);
      for (const w of ways) if ((w === main || w.need >= 2) && !w.inside && Math.abs(w.n[ax]) > 0.7) {
        const s = w.at[1 - ax] - G.hall / 2, a = s - lo(B, 1 - ax), b = hi(B, 1 - ax) - s - G.hall;
        if (a >= G.side && b >= G.side && !spots.some((o) => Math.abs(o - s) < 1)) spots.push(s);
      }
      const modules = Math.ceil(W / (G.hall + 2 * deep * 1.25));
      const sets: number[][] = spots.map((s) => [s]);
      if (modules > 1 && W / modules >= G.hall + 2 * G.side) sets.push(Array.from({ length: modules }, (_, i) => lo(B, 1 - ax) + ((i + 0.5) * W) / modules - G.hall / 2));
      for (const set of sets) for (const cap of [false, true]) {
        const z = base.slice();
        const spans: [number, number, boolean, boolean][] = [];
        if (K && ext(K, 1 - ax) > W - 0.1) {
          if (lo(K, ax) - lo(B, ax) > 0.1) spans.push([lo(B, ax), lo(K, ax), true, false]);
          if (hi(B, ax) - hi(K, ax) > 0.1) spans.push([hi(K, ax), hi(B, ax), false, true]);
        } else spans.push([lo(B, ax), hi(B, ax), true, true]);
        let ok = true;
        for (const [s0, s1, endA, endB] of spans) {
          const end = clamp(Math.sqrt(G.cell) * 0.9, G.side, 6);
          let a = s0, b = s1;
          if (cap) {
            if (s1 - s0 < end * 2 + 2) { ok = false; break; }
            const busy = (from: number, to: number) => ways.some((w) => (w === main || w.need >= 2) && w.at[ax] > from - 1 && w.at[ax] < to + 1) || rest.some((r) => touch(r, mk(ax, from, to, lo(B, 1 - ax), hi(B, 1 - ax)), 0.3).len > 0);
            if (endA && !busy(s0, s0 + end)) a += end;
            if (endB && !busy(s1 - end, s1)) b -= end;
            if (a === s0 && b === s1) { ok = false; break; }
          }
          for (const s of set) {
            let r = mk(ax, a, b, s, s + G.hall);
            if (K) { const l = less(r, K); if (l.length !== 1 || rArea(l[0]) < rArea(r) * 0.4) { if (l.length > 1) { for (const q of l) if (ext(q, 1 - ax) > G.hall * 0.9) z.push({ r: q, role: 'hall', g: 0 }); continue; } if (!l.length) { ok = false; break; } r = l[0]; } }
            z.push({ r, role: 'hall', g: 0 });
          }
          if (set.length > 1) {
            const c = !endA ? s0 : !endB ? s1 - G.hall : clamp(u - G.hall / 2, a, b - G.hall);
            if (!K || ext(K, 1 - ax) < W - 0.1) z.push({ r: mk(ax, c, c + G.hall, set[0], set[set.length - 1] + G.hall), role: 'hall', g: 0 });
          }
        }
        if (!ok) continue;
        const R = z.filter((q) => q.role === 'hall' || G.lead);
        if (!R.some((q) => reaches(q.r, main))) {
          const br = branch(B, A, main, R);
          if (br) z.push({ r: br, role: 'hall', g: 0 }); else if (!loose) continue;
        }
        add(z);
      }
    }
  }
  if (!drafts.length) return null;
  drafts.sort((a, b) => b.score - a.score);
  for (const d of drafts.slice(0, G.apart ? 5 : 4)) {
    const got = realize(poly, d, ways, G, A, loose);
    if (got && got.parts.some((p) => p.role === 'hall' && (Math.max(rw(p.box), rd(p.box)) > RUN + 1 || p.area > G.hall * RUN * 1.6))) continue;
    if (got && (!G.apart || sound(got, G)) && got.parts.reduce((s, p) => s + (p.role === 'hall' ? p.area : 0), 0) <= Math.max(C.area * 0.38, 16)) return got;
  }
  return null;

  function place(r: Rect, ax: number, c: number, k: number) {
    const a = lo(r, ax), b = hi(r, ax) - k;
    let s = clamp(c - k / 2, a, b);
    const snap = Math.max(G.side, 0.25 * (b - a));
    if (s - a < snap && s - a <= b - s) s = a; else if (b - s < snap) s = b;
    return s;
  }
}

const onFront = (f: Frontage, p: XZ) => {
  const ax = Math.abs(f.p[0] - f.q[0]) > Math.abs(f.p[1] - f.q[1]) ? 0 : 1;
  return Math.abs(p[1 - ax] - f.p[1 - ax]) < 0.5 && p[ax] > Math.min(f.p[ax], f.q[ax]) - 0.3 && p[ax] < Math.max(f.p[ax], f.q[ax]) + 0.3;
};
function along(r: Rect, f: Frontage) {
  const ax = Math.abs(f.p[0] - f.q[0]) > Math.abs(f.p[1] - f.q[1]) ? 0 : 1, line = f.p[1 - ax], edge = f.n[1 - ax] > 0 ? lo(r, 1 - ax) : hi(r, 1 - ax);
  if (Math.abs(line - edge) > 1.2 || Math.abs(f.n[1 - ax]) < 0.9) return { len: 0, ax, a: 0, b: 0 };
  const a = Math.max(lo(r, ax), Math.min(f.p[ax], f.q[ax])), b = Math.min(hi(r, ax), Math.max(f.p[ax], f.q[ax]));
  return { len: Math.max(0, b - a), ax, a, b };
}

function joinFree(list: Rect[]): Rect[] {
  const out = list.slice();
  for (let more = true; more;) {
    more = false;
    outer: for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j], e = (p: number, q: number) => Math.abs(p - q) < 0.02;
      if ((e(a.x0, b.x0) && e(a.x1, b.x1) && (e(a.z1, b.z0) || e(b.z1, a.z0))) || (e(a.z0, b.z0) && e(a.z1, b.z1) && (e(a.x1, b.x0) || e(b.x1, a.x0)))) {
        out[i] = { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) };
        out.splice(j, 1); more = true; break outer;
      }
    }
  }
  return out;
}

function realize(poly: Polygon, d: Draft, ways: Way[], G: Grain, A: XZ, loose: boolean): Division | null {
  const lines = (vals: number[]) => { const s = vals.sort((a, b) => a - b), o: number[] = []; for (const v of s) if (!o.length || v - o[o.length - 1] > 0.05) o.push(v); return o; };
  const P = new Partition(poly, lines(d.zones.flatMap((z) => [z.r.x0, z.r.x1])), lines(d.zones.flatMap((z) => [z.r.z0, z.r.z1])));
  const n = P.pieces.length;
  if (!n || n > 6000) return null;
  const HALL = d.zones.length, roles: Role[] = [...d.zones.map((z) => z.role), 'hall'];
  const lab = P.pieces.map((q) => {
    for (let i = d.zones.length - 1; i >= 0; i--) if (holds(d.zones[i].r, [q.cx, q.cz])) return d.zones[i].role === 'hall' ? HALL : i;
    return -1;
  });
  type Comp = { l: number; m: number[]; a: number; b: Rect; nb: Map<number, number> };
  const comps = () => {
    const id = new Int32Array(n).fill(-1), cs: Comp[] = [];
    for (let i = 0; i < n; i++) {
      if (id[i] >= 0) continue;
      const c: Comp = { l: lab[i], m: [i], a: 0, b: { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }, nb: new Map() };
      id[i] = cs.length; cs.push(c);
      for (let h = 0; h < c.m.length; h++) {
        const q = P.pieces[c.m[h]];
        c.a += q.area;
        c.b.x0 = Math.min(c.b.x0, q.xa / 200); c.b.x1 = Math.max(c.b.x1, q.xb / 200); c.b.z0 = Math.min(c.b.z0, q.t0 / 200, q.t1 / 200); c.b.z1 = Math.max(c.b.z1, q.b0 / 200, q.b1 / 200);
        for (const o of q.nb) if (lab[o.p] === c.l && id[o.p] < 0) { id[o.p] = id[i]; c.m.push(o.p); }
      }
    }
    for (let i = 0; i < n; i++) for (const o of P.pieces[i].nb) if (id[o.p] !== id[i]) cs[id[i]].nb.set(id[o.p], (cs[id[i]].nb.get(id[o.p]) ?? 0) + o.len);
    cs.forEach((c, i) => { for (const m of c.m) lab[m] = i; });
    const r2 = cs.map((c) => (c.l < 0 ? null : roles[c.l]));
    roles.length = 0; for (const r of r2) roles.push(r as Role);
    cs.forEach((c, i) => (c.l = i));
    return cs;
  };
  let cs = comps();
  const role = (c: Comp): Role | null => roles[c.l];
  const biggest = (r: Role) => cs.filter((c) => role(c) === r).sort((a, b) => b.a - a.a)[0];
  const give = (c: Comp, to: Comp) => { for (const m of c.m) lab[m] = to.l; };
  const heir = (c: Comp, ok: (o: Comp) => boolean) => {
    let best: Comp | undefined, bs = 0;
    for (const [o, len] of c.nb) { const q = cs[o]; if (!ok(q)) continue; const s = len * (role(q) === 'hall' ? (Math.min(rw(c.b), rd(c.b)) < 1.2 ? 0.6 : 0.15) : 1); if (s > bs) { bs = s; best = q; } }
    return best;
  };
  for (let pass = 0; pass < 8; pass++) {
    const keep = biggest('keep');
    if (!keep) return null;
    let changed = false;
    const gone = new Set<number>();
    for (const c of cs.slice().sort((a, b) => a.a - b.a)) {
      if (c === keep || gone.has(c.l)) continue;
      const r = role(c), thin = Math.min(rw(c.b), rd(c.b));
      const scrap = r === null || r === 'keep' || (r === 'hall' ? c.a < G.hall * G.hall * 0.8 || thin < 1.3 || (G.lead && G.behind && c.a < 12 && c.nb.has(keep.l)) : c.a < Math.max(5, Math.min(G.small ?? 99, G.cell) * 0.6, G.small ? 0 : G.cell * 0.3) || thin < Math.min(G.side * 0.7, 2.1));
      if (!scrap) continue;
      const to = heir(c, (o) => role(o) !== null && !gone.has(o.l));
      if (!to) { if (r === null && c.a >= 8 && thin >= G.side * 0.7) { roles[c.l] = 'cell'; } continue; }
      give(c, to); gone.add(c.l); gone.add(to.l); changed = true;
    }
    if (!changed) break;
    cs = comps();
  }
  if (cs.some((c) => role(c) === null)) return null;

  type Seg = { a: number; b: number; p: XZ; q: XZ; len: number };
  const segs = (): Seg[] => {
    const runs = new Map<string, { a: number; b: number; ax: number; line: number; s: [number, number][] }>(), loose: Seg[] = [];
    for (let i = 0; i < n; i++) for (const o of P.pieces[i].nb) {
      if (o.p < i || lab[i] === lab[o.p]) continue;
      const p = P.pieces[i], q = P.pieces[o.p], a = Math.min(lab[i], lab[o.p]), b = Math.max(lab[i], lab[o.p]);
      let ax: number, line: number, s0: number, s1: number;
      if (p.i === q.i) {
        const [t, u] = p.down === o.p ? [p, q] : [q, p];
        if (t.b0 !== t.b1) { loose.push({ a, b, p: [t.xa / 200, t.b0 / 200], q: [t.xb / 200, t.b1 / 200], len: o.len }); continue; }
        ax = 0; line = u.t0; s0 = t.xa; s1 = t.xb;
      } else { const [l, r] = p.i < q.i ? [p, q] : [q, p]; ax = 1; line = l.xb; s0 = Math.max(l.t1, r.t0); s1 = Math.min(l.b1, r.b0); }
      const k = `${a}/${b}/${ax}/${line}`;
      (runs.get(k) ?? runs.set(k, { a, b, ax, line, s: [] }).get(k)!).s.push([s0, s1]);
    }
    for (const { a, b, ax, line, s } of runs.values()) {
      s.sort((x, y) => x[0] - y[0]);
      let [s0, s1] = s[0];
      const flush = () => { const pt = (t: number): XZ => (ax ? [line / 200, t / 200] : [t / 200, line / 200]); loose.push({ a, b, p: pt(s0), q: pt(s1), len: (s1 - s0) / 200 }); };
      for (const [x, y] of s.slice(1)) { if (x - s1 < 4) s1 = Math.max(s1, y); else { flush(); s0 = x; s1 = y; } }
      flush();
    }
    return loose;
  };
  const pieceAt = (p: XZ) => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const q = P.pieces[i], x = p[0] * 200, z = p[1] * 200;
      const dx = Math.max(q.xa - x, 0, x - q.xb), dz = Math.max(Math.min(q.t0, q.t1) - z, 0, z - Math.max(q.b0, q.b1)), dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = i; if (!dd) break; }
    }
    return lab[best];
  };
  const isRoute = (l: number) => roles[l] === 'hall' || (roles[l] === 'keep' && G.lead);

  const out: Division['out'] = [];
  for (let pass = 0; pass < 6; pass++) {
    const S = segs();
    const start = isRoute(pieceAt(A)) ? pieceAt(A) : (cs.find((c) => isRoute(c.l)) ?? biggest('keep')).l;
    const seen = new Set([start]), links: Link[] = [];
    out.length = 0;
    if (d.front) for (const c of cs) {
      const t = along(c.b, d.front);
      if (t.len < 1.8) continue;
      const m = (t.a + t.b) / 2, at: XZ = t.ax ? [d.front.p[0], m] : [m, d.front.p[1]];
      if (pieceAt([at[0] + d.front.n[0] * 0.6, at[1] + d.front.n[1] * 0.6]) !== c.l) continue;
      out.push({ part: c.l, id: d.front.id, at, n: d.front.n }); seen.add(c.l);
    }
    const rank = (s: Seg, from: number, to: number) => (roles[from] === 'hall' ? 30 : 0) + (isRoute(to) ? 100 : 0) + (isRoute(from) ? 20 : 0) + Math.min(s.len, 8);
    for (;;) {
      let best: Seg | undefined, bs = -1;
      for (const s of S) {
        if (seen.has(s.a) === seen.has(s.b) || s.len < 1.5) continue;
        const [f, t] = seen.has(s.a) ? [s.a, s.b] : [s.b, s.a], v = rank(s, f, t);
        if (v > bs) { bs = v; best = s; }
      }
      if (!best) break;
      const [f, t] = seen.has(best.a) ? [best.a, best.b] : [best.b, best.a];
      seen.add(t);
      const dx = (best.q[0] - best.p[0]) / best.len, dz = (best.q[1] - best.p[1]) / best.len;
      const k = isRoute(t) || best.len < 3.2 ? best.len / 2 : 1.3;
      const at: XZ = [best.p[0] + dx * k, best.p[1] + dz * k];
      let nn: XZ = [-dz, dx];
      if (pieceAt([at[0] + nn[0] * 0.3, at[1] + nn[1] * 0.3]) !== t) nn = [dz, -dx];
      links.push({ a: t, b: f, at, n: nn, len: best.len });
    }
    const lost = cs.filter((c) => !seen.has(c.l));
    if (lost.length) {
      for (const c of lost) { const to = heir(c, (o) => seen.has(o.l)); if (to) give(c, to); }
      cs = comps();
      if (pass === 5) return null;
      continue;
    }
    const chained = links.filter((l) => !isRoute(l.b) && !isRoute(l.a) && roles[l.b] !== 'keep' && cs[l.a].a + cs[l.b].a < G.cell * 2.2);
    if (chained.length && pass < 4 && !loose) { const l = chained[0]; give(cs[l.a], cs[l.b]); cs = comps(); continue; }

    const merged = P.merge(lab), parts: Part[] = [];
    for (const c of cs) {
      const ps = merged.get(c.l) ?? [];
      const q = ps.length === 1 ? cleanPoly(ps[0], 0.01) : null;
      if (!q) return null;
      const b = rectOf(q[0]), g = new Grid(b, Math.max(0.4, Math.sqrt(rArea(b) / 500)), 0), m = new Uint8Array(g.n);
      g.fill(q, (k) => (m[k] = 1));
      const r = maxRect(m, g.w, [0, 0, g.w, g.h]);
      parts.push({ poly: q, role: roles[c.l], area: polyArea(q), box: b, clear: r ? Math.min(r[2] - r[0], r[3] - r[1]) * g.cell : 0, crossed: 0, order: off(b, A) });
    }
    if (G.lead && parts.some((p) => p.role !== 'keep' && p.poly.length > 1)) return null;
    if (parts.length < 2 || Math.abs(parts.reduce((s, p) => s + p.area, 0) - polyArea(poly)) > Math.max(1, polyArea(poly) * 0.01)) return null;
    const placed = ways.map((w) => {
      let part = pieceAt(into(w)), at = w.at;
      const own = w.span && d.front && onFront(d.front, w.at) ? out.find((o) => o.part === part) : undefined;
      if (own) {
        const h = Math.min(w.w, 2) / 2 + 0.2, e = (s: number) => pieceAt([w.at[0] - w.n[1] * s + w.n[0] * 0.6, w.at[1] + w.n[0] * s + w.n[1] * 0.6]);
        if (e(-h) !== part || e(h) !== part) at = own.at;
      }
      if (w.span && !isRoute(part) && !own) {
        const [p, q] = w.span, L = Math.hypot(q[0] - p[0], q[1] - p[1]), half = Math.min(w.w, 2) / 2 + 0.25;
        let bd = Infinity;
        for (let t = half; t <= L - half; t += 0.25) {
          const c: XZ = [p[0] + ((q[0] - p[0]) * t) / L, p[1] + ((q[1] - p[1]) * t) / L], e = (s: number) => pieceAt([c[0] + ((q[0] - p[0]) * s) / L + w.n[0] * 0.6, c[1] + ((q[1] - p[1]) * s) / L + w.n[1] * 0.6]);
          const l = e(0), dist = Math.hypot(c[0] - w.at[0], c[1] - w.at[1]);
          if (dist < bd && isRoute(l) && e(-half) === l && e(half) === l) { bd = dist; part = l; at = c; }
        }
      }
      if (!isRoute(part)) parts[part].crossed = Math.max(parts[part].crossed, w.need);
      return { part, at };
    });
    return { parts, links, ways: placed, out: out.slice() };
  }
  return null;
}
