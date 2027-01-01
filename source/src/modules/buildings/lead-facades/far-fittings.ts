import type { Cut, MeshBuf, Surf } from '../mesh.ts';
import type { Detail, Mass, Wall } from '../model.ts';
import type { Fit, Panel } from '../place.ts';



const SHALLOW = 0.4;
const PATCH = 2, STRIP = 0.3;

const contrast = (a: number, b: number) => Math.max(...[16, 8, 0].map((s) => Math.abs(((a >> s) & 255) - ((b >> s) & 255))));

function faint(w: number, h: number, c: number, under: number) {
  const thin = Math.min(w, h), k = contrast(c, under);
  return w * h < PATCH || thin < STRIP || (k < 28 && w * h < 40) || (thin < 0.6 && k < 70);
}

const cache = new WeakMap<Fit, Fit>();

function lighten(q: Mass, w: Wall, fit: Fit): Fit {
  const cuts = [...fit.cuts], gone = new Set<Cut>(), panels: Panel[] = [];
  const st = w.style, under = (y: number) => (st.ground && y < q.y0 + st.ground.h ? st.ground.wall : st.top && y > q.y0 + (st.ground?.h ?? 0) + st.floors * st.floorH ? st.top.wall : st.wall);
  const size = (c: Cut): [number, number] => [Math.min(c.s1, w.e.len) - Math.max(c.s0, 0), Math.min(c.y1, q.y1 + st.parapet) - Math.max(c.y0, q.y0)];
  const find = (p: Panel, coat: boolean) => cuts.findIndex((c) => !!c.coat === coat && c.s0 === p.s0 && c.s1 === p.s1 && c.y1 === (p.loft?.from ?? p.y1));
  for (const p of fit.panels) {
    if (p.depth <= 0.01 || p.depth > (p.win ? SHALLOW : 0.8) || p.loft || p.entered || p.holes || (p.win && !p.id)) { panels.push(p); continue; }
    const i = find(p, false);
    if (i < 0) { panels.push(p); continue; }
    if (p.win) panels.push({ ...p, depth: 0 });
    else cuts[i] = { ...cuts[i], coat: p.wall, blank: true };
  }
  const glazed = !!(st.win.mode || st.ground?.win.mode || st.top?.win.mode);
  cuts.forEach((c, i) => {
    if (!c.coat) return;
    const [a, b] = size(c), s = (c.s0 + c.s1) / 2, y = (Math.max(c.y0, q.y0) + Math.min(c.y1, q.y1)) / 2;
    let below: Surf = under(y), over = false;
    for (let j = i - 1; j >= 0; j--) {
      const o = cuts[j];
      if (gone.has(o) || s < o.s0 || s > o.s1 || y < o.y0 || y > o.y1) continue;
      if (o.coat) below = o.coat; else over = true;
      break;
    }
    if (fit.cuts[i].blank && (glazed || !fit.panels.some((p) => p.s0 === c.s0 && p.s1 === c.s1 && (p.loft?.from ?? p.y1) === c.y1))) return;
    if (!over && faint(a, b, c.coat.c, below.c)) gone.add(c);
  });
  const bands = fit.bands.filter((B) => B.depth > 0.005 && (B.depth > SHALLOW || !faint(B.s1 - B.s0, B.y1 - B.y0, B.surf.c, under((B.y0 + B.y1) / 2).c)));
  return { ...fit, cuts: cuts.filter((c) => !gone.has(c)), panels, bands };
}

export function farFittings(m: MeshBuf, q: Mass, d: Detail) {
  const lent: [Wall, Fit][] = [];
  for (const w of [...d.walls, ...(d.arcs ?? []).map((A) => A.wall)]) {
    const f = w.fit;
    if (!f || (!f.cuts.length && !f.bands.length)) continue;
    let l = cache.get(f);
    if (!l) cache.set(f, (l = lighten(q, w, f)));
    lent.push([w, f]);
    w.fit = l;
  }
  if (lent.length) m.layCuts = layCuts;
  return () => { m.layCuts = null; for (const [w, f] of lent) w.fit = f; };
}

type Quad = (s0: number, s1: number, y0: number, y1: number, k: Cut | undefined) => void;

function layCuts(hit: Cut[], s0: number, s1: number, y0: number, y1: number, quad: Quad) {
  const ys = [...new Set([y0, y1, ...hit.flatMap((k) => [k.y0, k.y1]).filter((v) => v > y0 && v < y1)])].sort((a, b) => a - b);
  type Piece = { a: number; b: number; lo: number; hi: number; k: Cut | undefined };
  const same = (p?: Cut, r?: Cut) => p === r || (!!p?.coat && !!r?.coat && !!p.blank === !!r.blank && p.coat.c === r.coat.c && p.coat.s === r.coat.s);
  let open = new Map<string, Piece>();
  const done = (p: Piece) => { if (p.b - p.a > 1e-4 && p.hi - p.lo > 1e-4) quad(p.a, p.b, p.lo, p.hi, p.k); };
  for (let j = 0; j < ys.length - 1; j++) {
    const lo = ys[j], hi = ys[j + 1], mid = (lo + hi) / 2, row = hit.filter((k) => k.y0 <= mid && k.y1 >= mid);
    const xs = [...new Set([s0, s1, ...row.flatMap((k) => [k.s0, k.s1]).filter((v) => v > s0 && v < s1)])].sort((a, b) => a - b);
    const owner = (i: number) => { const c = (xs[i] + xs[i + 1]) / 2; for (let k = row.length - 1; k >= 0; k--) if (row[k].s0 <= c && row[k].s1 >= c) return row[k]; return undefined; };
    const next = new Map<string, Piece>();
    for (let i = 0; i < xs.length - 1;) {
      const k = owner(i);
      let n = i + 1;
      while (n < xs.length - 1 && same(owner(n), k)) n++;
      if (!k || k.coat) {
        const key = `${xs[i]},${xs[n]}`, up = open.get(key);
        if (up && same(up.k, k)) { up.hi = hi; open.delete(key); next.set(key, up); } else next.set(key, { a: xs[i], b: xs[n], lo, hi, k });
      }
      i = n;
    }
    for (const p of open.values()) done(p);
    open = next;
  }
  for (const p of open.values()) done(p);
}
