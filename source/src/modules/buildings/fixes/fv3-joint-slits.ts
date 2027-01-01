
import type { XZ } from '../../../core/data.ts';
import { inPiece, outside, union } from '../carve.ts';
import { at, pt2, type Cut, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { inMass, isOpen, type Detail, type Mass, type Model, type Run, type Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { laidRuns } from './laid-runs.ts';
import { gaveWay } from './shared-walls.ts';

const TOUCH = 0.004;
const REACH = 0.6;
const BEHIND = 0.08;
const THIN = 0.1;

interface Rect { s0: number; s1: number; y0: number; y1: number }
interface Strip extends Rect { e: Edge; surf: Surf; base: number }
interface Face { pts: P3[]; n: P3; surf: Surf }
interface Plan { strips: Strip[]; faces: Face[] }
interface Other { k: number; q: Mass; d: Detail;   rings: XZ[][] }
interface Hit { o: Other; gap: number }

const plans = new WeakMap<Detail, Plan>();
const NONE: Plan = { strips: [], faces: [] };
const along = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const ahead = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz;
const solid = (q: Mass, d: Detail) => !isOpen(q) && d.style.arch !== 'canopy';
const low = (q: Mass) => (q.grounded ? -Infinity : q.y0);

function omitted(q: Mass, r: Run) {
  if (!r.own || !(r.hide > q.y0) || gaveWay(r)) return -Infinity;
  const y = r.hide - 0.05;
  return y >= q.y1 - 0.05 ? q.y1 : y;
}

function left(m: Model, q: Mass, w: Wall): Run[] {
  const A = w.arc, W = A?.wall ?? w, off = A ? A.s[A.facets.indexOf(w)] : 0, len = w.e.len, was = laidRuns(m, W);
  let runs = W.runs.filter((r) => omitted(q, r) > q.y0);
  if (was) runs = runs.flatMap((r) => was.map((g) => ({ ...r, s0: Math.max(r.s0, g.s0), s1: Math.min(r.s1, g.s1), hide: Math.min(r.hide, g.hide) })).filter((r) => r.s1 > r.s0 && omitted(q, r) > q.y0));
  return A ? runs.filter((r) => r.s1 > off && r.s0 < off + len).map((r) => ({ ...r, s0: Math.max(0, r.s0 - off), s1: Math.min(len, r.s1 - off) })) : runs;
}

function gapAt(o: Other, s: number): number {
  const xs: number[] = [];
  for (const r of o.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if ((a[0] > s) !== (b[0] > s)) xs.push(a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]));
  }
  xs.sort((a, b) => a - b);
  let back = false;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const p = xs[i], q = xs[i + 1];
    if (q > TOUCH && p <= TOUCH) return 0;
    if (p > TOUCH) return p <= REACH ? p : back ? -1 : Infinity;
    if (q > -BEHIND) back = true;
  }
  return back ? -1 : Infinity;
}

function less(r: Rect, c: Rect): Rect[] {
  if (c.s0 >= r.s1 || c.s1 <= r.s0 || c.y0 >= r.y1 || c.y1 <= r.y0) return [r];
  const a = Math.max(r.s0, c.s0), b = Math.min(r.s1, c.s1), out: Rect[] = [];
  if (a > r.s0) out.push({ ...r, s1: a });
  if (b < r.s1) out.push({ ...r, s0: b });
  if (c.y0 > r.y0) out.push({ s0: a, s1: b, y0: r.y0, y1: c.y0 });
  if (c.y1 < r.y1) out.push({ s0: a, s1: b, y0: c.y1, y1: r.y1 });
  return out;
}

function hollowTop(d: Detail, [x, z]: XZ) {
  let t = -Infinity;
  for (const h of d.hollows ?? []) if (h.pieces.some((k) => inPiece(k, x, z, 0.05))) t = Math.max(t, h.top);
  return t;
}

function plan(m: Model, mi: number): Plan {
  const q = m.masses[mi], d = m.detail![mi], out: Plan = { strips: [], faces: [] };
  if (!solid(q, d)) return out;
  const all = m.masses.map((o, k) => ({ o, k })).filter(({ o, k }) => k !== mi && solid(o, m.detail![k]) && o.y1 > q.y0 && o.y0 < q.y1
    && o.box.maxX > q.box.minX - 1 && o.box.minX < q.box.maxX + 1 && o.box.maxZ > q.box.minZ - 1 && o.box.minZ < q.box.maxZ + 1);
  if (!all.length) return out;
  const foot = q.grounded ? Math.min(q.y0, q.foot) - 1.5 : q.y0;
  const filled = (p: XZ, y: number) => m.masses.some((o, k) => y < o.y1 && y > low(o) && solid(o, m.detail![k]) && inMass(o, p[0], p[1]));

  for (const w of d.walls) {
    const e = w.e, A = w.arc;
    const hidden = left(m, q, w);
    if (!hidden.length) continue;
    const x0 = Math.min(e.a[0], e.b[0]) - 1, x1 = Math.max(e.a[0], e.b[0]) + 1, z0 = Math.min(e.a[1], e.b[1]) - 1, z1 = Math.max(e.a[1], e.b[1]) + 1;
    const near: Other[] = all.filter(({ o }) => o.box.maxX > x0 && o.box.minX < x1 && o.box.maxZ > z0 && o.box.minZ < z1)
      .map(({ o, k }) => ({ k, q: o, d: m.detail![k], rings: o.poly.map((r) => r.map((p): XZ => [along(e, p), ahead(e, p)])) }));
    const st = (A?.wall ?? w).style, g = st.ground, u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH;
    const zones: [number, number, Surf][] = [[-Infinity, g ? u0 : -Infinity, g ? (g.frontOnly ? st.wall : g.wall) : st.wall], [g ? u0 : -Infinity, st.top ? uy : Infinity, st.wall], [st.top ? uy : Infinity, Infinity, st.top?.wall ?? st.wall]];
    const surfAt = (y: number) => zones.find(([a, b]) => y >= a && y < b)?.[2] ?? st.wall;
    const holes: Rect[] = (w.fit?.cuts ?? []).filter((c: Cut) => !c.coat);
    for (const o of m.doors ?? []) if (o.wall === w) holes.push({ s0: o.s - o.w / 2, s1: o.s + o.w / 2, y0: -1e4, y1: o.ground + o.rise + o.h });
    const strips: Rect[] = [];
    const put = (r: Rect) => {
      let l = [r];
      for (const h of holes) l = l.flatMap((x) => less(x, h));
      for (const x of l) {
        if (x.s1 - x.s0 < 0.002 || x.y1 - x.y0 < 0.005) continue;
        const prev = strips.find((p) => Math.abs(p.s1 - x.s0) < 1e-6 && p.y0 === x.y0 && p.y1 === x.y1);
        if (prev) prev.s1 = x.s1; else strips.push({ ...x });
      }
    };

    for (const r of hidden) {
      const ceil = omitted(q, r), cuts = [r.s0, r.s1];
      const cut = (s: number) => { if (s > r.s0 + 1e-3 && s < r.s1 - 1e-3) cuts.push(s); };
      for (const o of near) for (const ring of o.rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j], b = ring[i];
        if (b[1] > -BEHIND - 0.1 && b[1] < REACH + 0.1) cut(b[0]);
        for (const t of [-BEHIND, TOUCH, REACH]) if ((a[1] < t) !== (b[1] < t)) cut(a[0] + ((b[0] - a[0]) * (t - a[1])) / (b[1] - a[1]));
      }
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const s0 = cuts[i], s1 = cuts[i + 1], mid = (s0 + s1) / 2;
        if (s1 - s0 < 1e-3) continue;
        const hits: Hit[] = [];
        if (!inMass(q, ...pt2(e, mid, -THIN))) continue;
        for (const o of near) { const gap = gapAt(o, mid); if (gap < Infinity) hits.push({ o, gap }); }
        const floor = hollowTop(d, pt2(e, mid, -0.1));
        const shut = union(hits.filter((h) => h.gap <= 0).map((h): [number, number] => [low(h.o.q), h.o.q.y1 >= ceil - 0.06 ? ceil : h.o.q.y1]), 0.01);
        for (const [y0, y1] of outside(Math.max(foot, floor), ceil, shut)) {
          put({ s0, s1, y0, y1 });
          let best: Hit | undefined;
          for (const h of hits) if (h.gap > 0 && h.o.q.y1 > y0 + 0.05 && low(h.o.q) < y1 - 0.05 && (!best || h.gap < best.gap)) best = h;
          if (!best) continue;
          const K = best.o, lo = Math.max(y0, K.q.grounded ? foot : K.q.y0, hollowTop(K.d, pt2(e, mid, best.gap + 0.1))), hi = Math.min(y1, K.q.y1);
          if (hi - lo < 0.05 || holes.some((h) => h.s0 < s1 && h.s1 > s0 && h.y0 < hi && h.y1 > lo)) continue;
          if (K.k < mi && bridges(m, K, pt2(e, mid, best.gap), (lo + hi) / 2)) continue;
          const inset = Math.min(0.01, (s1 - s0) / 4), ga = gapAt(K, s0 + inset), gb = gapAt(K, s1 - inset);
          const a = ga > 0 && ga < Infinity ? ga : best.gap, b = gb > 0 && gb < Infinity ? gb : best.gap, ym = (Math.max(lo, q.y0) + hi) / 2;
          for (const [s, gap, dir] of [[s0, a, -1], [s1, b, 1]]) {
            if (filled(pt2(e, s + dir * 0.02, gap / 2), ym)) continue;
            const next = dir < 0 ? gapAt(K, s - 0.02) : gapAt(K, s + 0.02);
            if (s + dir * 0.02 > r.s0 && s + dir * 0.02 < r.s1 && next > 0 && next < Infinity) continue;
            const pts: P3[] = [at(e, s, lo), at(e, s, lo, gap), at(e, s, hi, gap), at(e, s, hi)];
            out.faces.push({ pts, n: [e.tx * dir, 0, e.tz * dir], surf: surfAt(ym) });
          }
          const lid = (y: number): P3[] => [at(e, s0, y), at(e, s1, y), at(e, s1, y, b), at(e, s0, y, a)];
          if (hi >= Math.min(q.y1, K.q.y1) - 0.06 && !filled(pt2(e, mid, best.gap / 2), hi + 0.1)) out.faces.push({ pts: lid(hi), n: [0, 1, 0], surf: st.top?.wall ?? st.wall });
          if (!q.grounded || !K.q.grounded) if (lo > foot - 1e-6 && lo >= q.y0 - 1e-6 && !filled(pt2(e, mid, best.gap / 2), lo - 0.1)) out.faces.push({ pts: lid(lo), n: [0, -1, 0], surf: surfAt(lo + 0.01) });
        }
      }
    }
    for (const x of strips) for (const [a, b, surf] of zones) {
      const y0 = Math.max(a, x.y0), y1 = Math.min(b, x.y1);
      if (y1 - y0 > 0.005) out.strips.push({ e, s0: x.s0, s1: x.s1, y0, y1, surf, base: q.y0 });
    }
  }
  return out;
}

function bridges(m: Model, K: Other, p: XZ, y: number) {
  for (const w of K.d.walls) {
    if (w.arc || Math.abs(ahead(w.e, p)) > 0.02) continue;
    const s = along(w.e, p);
    if (s < 0 || s > w.e.len) continue;
    if (w.fit?.cuts.some((c) => !c.coat && c.s0 <= s && c.s1 >= s && c.y0 <= y && c.y1 >= y)) return false;
    return left(m, K.q, w).some((r) => r.s0 <= s && r.s1 >= s && omitted(K.q, r) >= y);
  }
  return false;
}

export function closeSlits(b: MeshBuf, m: Model, mi: number, gr: number) {
  if (m.masses.length < 2 || m.arch === 'canopy') return;
  const d = m.detail![mi];
  let p = plans.get(d);
  if (!p) { p = plan(m, mi); if (!p.strips.length && !p.faces.length) p = NONE; plans.set(d, p); }
  if (!p.strips.length && !p.faces.length) return;
  const facade = b.facade;
  b.facade = null;
  for (const s of p.strips) b.paint(s.surf, 0, gr).wall(s.e, s.s0, s.s1, s.y0, s.y1, s.s0, s.y0 - s.base);
  for (const f of p.faces) b.paint(f.surf, 0, gr).faceTo(f.pts, f.n[0], f.n[1], f.n[2]);
  b.facade = facade;
}

export function slitsOf(m: Model, mi: number): readonly (Rect & { e: Edge })[] {
  if (m.masses.length < 2 || m.arch === 'canopy') return [];
  const d = m.detail![mi];
  let p = plans.get(d);
  if (!p) plans.set(d, (p = plan(m, mi)));
  return p.strips;
}
