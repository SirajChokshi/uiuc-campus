import type { XZ } from '../../../core/data.ts';
import { outside, union } from '../carve.ts';
import { panesOn } from '../fixes/clearance.ts';
import { gaveWay } from '../fixes/shared-walls.ts';
import type { MeshBuf, P3 } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { isConvex, offsetRing, type Edge } from '../poly.ts';
import { MODE, type Win } from '../style.ts';



type Span = [number, number];
type Skip = (i: number) => boolean;
type Gaps = (i: number) => Span[] | undefined;
interface Rect { s0: number; s1: number; y0: number; y1: number }

export interface Ends {
  skip: Skip;
  gap: (i: number) => Span[];
  sweep(m: MeshBuf, r: XZ[], prof: [number, number][]): void;
}

const LEAST = 1.2;
const TUCK = 0.15;

const lap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const mitre = (e: Edge, next: Edge, depth: number) => (depth * (next.nx * e.tx + next.nz * e.tz)) / Math.max(0.35, 1 + e.nx * next.nx + e.nz * next.nz);
const dot = (a: Edge, b: Edge) => a.nx * b.nx + a.nz * b.nz;

function reaches(q: Mass, w: Wall, lo: number, hi: number) {
  const st = w.style, u0 = q.y0 + (st.ground?.h ?? 0), uy = u0 + st.floors * st.floorH;
  const zone = (k: Win | undefined, y0: number, H: number) => {
    if (!k || k.mode === MODE.none || !(k.floorH > 0.1) || !(H > 0.1)) return false;
    const rows = Math.floor(H / k.floorH + 0.01);
    for (let r = Math.max(0, Math.floor((lo - y0) / k.floorH)); r < rows && y0 + r * k.floorH < hi; r++) {
      const b = y0 + r * k.floorH + k.sill;
      if (lap(b, b + k.h, lo, hi) > 0.05) return true;
    }
    return false;
  };
  return zone(st.ground?.win, q.y0, st.ground?.h ?? 0) || zone(st.win, q.y0, st.ground?.h ?? 0) || zone(st.win, u0, uy - u0) || zone(st.top?.win, uy, st.top?.h ?? 0);
}

const seen = new WeakMap<Wall, Rect[]>();
function taken(model: Model, mi: number, w: Wall, lo: number, hi: number): Span[] {
  const out: Span[] = [], add = (s0: number, s1: number, y0: number, y1: number) => { if (lap(y0, y1, lo, hi) > 0.05) out.push([s0, s1]); };
  const f = w.fit;
  if (f) {
    for (const c of f.cuts) if (!c.coat) add(c.s0, c.s1, c.y0, c.y1);
    for (const p of f.panels) if (p.depth > 0.03 || p.win) add(p.s0, p.s1, p.y0, p.y1);
    for (const b of f.balconies) add(b.s0, b.s1, b.y - b.thick, b.y + b.h);
    for (const s of f.shades) add(s.s0, s.s1, s.y - s.fascia - 0.3, s.y + s.fascia);
    for (const b of [...f.bows, ...f.bands]) add(b.s0, b.s1, b.y0, b.y1);
    for (const p of f.portals) add(p.s0, p.s1, -1e4, p.top);
  }
  if (reaches(model.masses[mi], w, lo, hi)) {
    let panes = seen.get(w);
    if (!panes) seen.set(w, (panes = panesOn(model, mi, w)));
    for (const p of panes) add(p.s0, p.s1, p.y0, p.y1);
  }
  return out;
}

function blocked(model: Model, mi: number, e: Edge, s: number, o: number, lo: number, hi: number) {
  const x = e.a[0] + e.tx * s + e.nx * o, z = e.a[1] + e.tz * s + e.nz * o;
  return model.masses.some((q, i) => i !== mi && q.y0 < hi && q.y1 > lo && inMass(q, x, z));
}

const tight = (r: Run, depth: number, lo: number) => !!r.screen && r.screen.gap < depth + 0.3 && r.screen.top > lo;

function exposed(model: Model, mi: number, w: Wall, level: number, lo: number, hi: number, depth: number): Span[] {
  const L = w.e.len;
  const free = union(w.runs.filter((r) => r.hide <= Math.min(level, lo) && !gaveWay(r) && !tight(r, depth, lo)).map((r): Span => [r.s0, r.s1]));
  return free.filter(([a, b]) => b - a >= LEAST && ![0.25, 0.5, 0.75].some((t) => blocked(model, mi, w.e, a + (b - a) * t, depth, lo, hi)))
    .map(([a, b]): Span => [a < 0.01 ? 0 : a - TUCK, b > L - 0.01 ? L : b + TUCK]);
}

const before = new WeakMap<Skip, Skip>();
export const laidOn = (skip: Skip): Skip => before.get(skip) ?? skip;

function finish(walls: Wall[], kept: (Span[] | undefined)[], depth: number, skip: Skip, gaps: Gaps): Ends {
  const n = walls.length;
  if (!kept.some(Boolean)) return { skip, gap: (i) => gaps(i) ?? [], sweep: (m, r, prof) => m.sweep(r, prof, skip, gaps) };
  const open = kept.map((k, i): Span[] | undefined => {
    if (!k) return undefined;
    const e = walls[i].e, L = e.len, a = mitre(e, walls[(i + n - 1) % n].e, depth), b = L + mitre(e, walls[(i + 1) % n].e, depth);
    const f = (x: number) => (x <= 0.01 ? 0 : x >= L - 0.01 ? 1 : Math.min(0.999, Math.max(0.001, (x / L + 2 * ((x - a) / (b - a))) / 3)));
    return [...(gaps(i) ?? []), ...outside(0, 1, union(k.map(([p, q]): Span => [f(p), f(q)]), 1e-4))];
  });
  const S: Skip = (i) => !kept[i] && skip(i), G = (i: number) => open[i] ?? gaps(i) ?? [];
  before.set(S, skip);
  return {
    skip: S, gap: G,
    sweep(m, r, prof) {
      m.sweep(r, prof, S, G);
      if (m.facade?.whole) return;
      const rings = prof.map(([o]) => (o ? offsetRing(r, o) : r));
      kept.forEach((k, i) => {
        if (!k) return;
        const e = walls[i].e, j = (i + 1) % n;
        const cap = (t: number, s: number) => {
          const p = prof.map(([, y], c): P3 => { const A = rings[c][i], B = rings[c][j]; return [A[0] + (B[0] - A[0]) * t, y, A[1] + (B[1] - A[1]) * t]; });
          const z = p[p.length - 1], root: P3 = [(p[0][0] + z[0]) / 2, (p[0][1] + z[1]) / 2, (p[0][2] + z[2]) / 2];
          for (let c = 0; c < p.length - 1; c++) m.faceTo([root, p[c], p[c + 1]], e.tx * s, 0, e.tz * s);
        };
        for (const [a, b] of outside(0, 1, union(G(i), 1e-4))) { if (a > 1e-4) cap(a, -1); if (b < 1 - 1e-4) cap(b, 1); }
      });
    },
  };
}

export function courseEnds(model: Model, mi: number, walls: Wall[], y: number, h: number, o: number, hid: Skip, gaps: Gaps): Ends {
  const kept = walls.map((w, i) => {
    if (w.arc || !hid(i)) return undefined;
    let k = exposed(model, mi, w, y, y - h / 2, y + h / 2, o);
    if (k.length && w.style !== model.detail![mi].style) {
      const t = taken(model, mi, w, y - h / 2, y + h / 2);
      k = k.filter(([a, b]) => !t.some(([p, q]) => lap(a, b, p, q) > 0.1));
    }
    return k.length ? k : undefined;
  });
  return finish(walls, kept, o, hid, gaps);
}

function eaveFrom(d: Detail, e: Edge, end: number) {
  const at = end ? e.b : e.a;
  for (const { q, rake } of d.roof.eaves) {
    if (rake) continue;
    for (const [p, o] of [[q[0], q[1]], [q[1], q[0]]]) {
      if (Math.hypot(p[0] - at[0], p[2] - at[1]) > 0.3) continue;
      const dx = o[0] - p[0], dz = o[2] - p[2], l = Math.hypot(dx, dz);
      if (l > 0.1 && Math.abs(dx * e.tx + dz * e.tz) > l * 0.95) return l;
    }
  }
  return 0;
}

export function corniceEnds(model: Model, mi: number, walls: Wall[], k: number, y: number, h: number, skip: Skip, gaps: Gaps, hid: Skip): Ends {
  const n = walls.length, d = model.detail![mi], st = d.style, lo = y - h;
  if (!walls.some((_, i) => skip(i))) return finish(walls, [], k, skip, gaps);
  const shop = st.arch === 'storefront' && !st.feat.has('cornice');
  const wants = (w: Wall) => (shop ? !w.ring && (w.front || w.runs.some((r) => r.street) || w.taken.length > 0) : w.style.cornice > 0);
  const kept: (Span[] | undefined)[] = walls.map((w, i) => {
    if (w.arc || !skip(i) || !hid(i) || !wants(w)) return undefined;
    let s = exposed(model, mi, w, y - 0.3, lo, y, k);
    if (s.length) {
      const t = taken(model, mi, w, lo - 0.15, y);
      s = s.filter(([a, b]) => !t.some(([p, q]) => lap(a, b, p, q) > 0.1));
    }
    return s.length ? s : undefined;
  });
  if (walls[0].ring) return finish(walls, kept, k, skip, gaps);

  const meets = (i: number, end: number) => {
    const L = walls[i].e.len, s = kept[i];
    if (s ? !s.some(([a, b]) => (end ? b >= L : a <= 0)) : skip(i)) return false;
    return !(gaps(i) ?? []).some(([a, b]) => (end ? b > 0.999 : a < 0.001));
  };
  const bare = (i: number) => !walls[i].arc && skip(i) && !hid(i) && !wants(walls[i]);
  const start = walls.findIndex((_, i) => !bare(i));
  if (start < 0) return finish(walls, kept, k, skip, gaps);

  for (let c = 1; c < n; c++) {
    const i0 = (start + c) % n;
    if (!bare(i0)) continue;
    const chain = [i0];
    while (bare((i0 + chain.length) % n)) chain.push((i0 + chain.length) % n);
    c += chain.length - 1;
    const i1 = chain[chain.length - 1], prev = (i0 + n - 1) % n, next = (i1 + 1) % n;
    const turns = (a: number, b: number) => isConvex(walls[a].e, walls[b].e) && dot(walls[a].e, walls[b].e) < 0.8;
    const from0 = turns(prev, i0) && meets(prev, 1), from1 = turns(i1, next) && meets(next, 0);
    if (!from0 && !from1) continue;
    const off: number[] = [];
    let total = 0;
    for (const i of chain) { off.push(total); total += walls[i].e.len; }
    const stops: Span[] = [], reach = Math.min(1.6, Math.max(1, k * 3)), near = total < 2 * 2.5 + 1.5 ? total : 2.5;
    chain.forEach((i, c2) => {
      const w = walls[i], L = w.e.len, o = off[c2];
      if (c2 && !isConvex(walls[chain[c2 - 1]].e, w.e) && dot(walls[chain[c2 - 1]].e, w.e) < 0.95) stops.push([o - 0.01, o + 0.01]);
      if (!((from0 && o < near) || (from1 && o + L > total - near))) return;
      for (const [a, b] of gaps(i) ?? []) stops.push([o + a * L, o + b * L]);
      for (const r of w.runs) if (r.hide > lo || gaveWay(r) || tight(r, k, lo)) stops.push([o + r.s0, o + r.s1]);
      for (const [a, b] of taken(model, mi, w, lo, y)) stops.push([o + a - 0.2, o + b + 0.2]);
    });
    const want = (i: number, end: number) => { const l = eaveFrom(d, walls[i].e, end); return l >= 0.6 && l <= 2.5 ? l : reach; };
    const clear = (from: number, len: number, dir: number) => {
      let l = Math.min(len, total);
      for (const [a, b] of stops) {
        const s = dir > 0 ? a - from : from - b, t = dir > 0 ? b - from : from - a;
        if (t > 0.01 && s < l) l = Math.max(0, s);
      }
      return l;
    };
    let l0 = from0 ? clear(0, want(i0, 0), 1) : 0, l1 = from1 ? clear(total, want(i1, 1), -1) : 0;
    if (l0 < 0.5) l0 = 0;
    if (l1 < 0.5) l1 = 0;
    if (l0 && l1 && total - l0 - l1 < 1.5 && clear(0, total, 1) >= total) l0 = total;
    const spans: Span[] = [];
    if (l0) spans.push([0, l0]);
    if (l1) spans.push([total - l1, total]);
    for (const [a, b] of union(spans)) chain.forEach((i, c2) => {
      const L = walls[i].e.len, p = Math.max(0, a - off[c2]), q = Math.min(L, b - off[c2]);
      if (q - p < 0.05) return;
      if (q - p < 0.4 && q - p < L - 0.01) return;
      (kept[i] ??= []).push([p, q]);
    });
  }
  return finish(walls, kept, k, skip, gaps);
}
