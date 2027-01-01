
import type { XZ } from '../../core/data.ts';
import type { Edge, Hit } from './graph.ts';
import type { Model } from './model.ts';
import type { Barrier, Item } from './props.ts';
import { CHUNK, chunkId, densify, dist, push, segDist } from './util.ts';

const INSIDE = 0.8;
const LEAST = 6;
const PARALLEL = 0.9;
const BEND = 0.94, WANDER = 2;
const REACH = 3;
const SLACK = 0.15, WIDEST = 0.4;
const SHORTEST = 4;
const SOFT = /^(grass|dirt|mulch|sand|gravel)$/;

const fenced = (b: Barrier) => (b.kind === 'fence' || b.kind === 'chain' || b.kind === 'wood') && !b.asset && !b.off && !/rail|chain/.test(b.tags?.barrier ?? '') && !/rail/.test(b.tags?.fence_type ?? '');

interface Leg { a: XZ; b: XZ; l: number; dx: number; dz: number }
interface Run extends Leg { f: Barrier; legs: Leg[]; i: number; j: number; id: string | null; len: number }
interface Frame { a: XZ; dx: number; dz: number; side: number }
interface Placed { id: string; fr: Frame; s: number; a: XZ; b: XZ }

const leg = (a: XZ, b: XZ): Leg => { const l = dist(a, b); return { a, b, l, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }; };
const along = (g: Leg, t: number): XZ => [g.a[0] + g.dx * t, g.a[1] + g.dz * t];
const way = (e: Edge) => e.road.id.split('#')[0];
const fwd = (f: Frame, p: XZ) => (p[0] - f.a[0]) * f.dx + (p[1] - f.a[1]) * f.dz;
const out = (f: Frame, p: XZ) => (-(p[0] - f.a[0]) * f.dz + (p[1] - f.a[1]) * f.dx) * f.side;
const at = (f: Frame, t: number, s: number): XZ => [f.a[0] + f.dx * t - f.dz * s * f.side, f.a[1] + f.dz * t + f.dx * s * f.side];
const rank = (v: number[], q: number) => [...v].sort((m, n) => m - n)[Math.min(v.length - 1, Math.floor(v.length * q))];
const gapOf = (p: { a: XZ; b: XZ }, q: { a: XZ; b: XZ }) => Math.min(dist(p.a, q.a), dist(p.a, q.b), dist(p.b, q.a), dist(p.b, q.b));

function legsOf(pts: XZ[]): Leg[] {
  const list: Leg[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (dist(a, b) < 0.05) continue;
    const q = leg(a, b), p = list[list.length - 1];
    if (p && p.dx * q.dx + p.dz * q.dz > 0.9995) list[list.length - 1] = leg(p.a, b);
    else list.push(q);
  }
  return list;
}

function runsOf(f: Barrier, legs: Leg[]): Run[] {
  const list: Run[] = [];
  for (let i = 0; i < legs.length;) {
    let j = i;
    while (j + 1 < legs.length) {
      const c = leg(legs[i].a, legs[j + 1].b);
      let ok = true;
      for (let k = i; k <= j + 1 && ok; k++) ok = legs[k].dx * c.dx + legs[k].dz * c.dz > BEND && Math.abs(-(legs[k].b[0] - c.a[0]) * c.dz + (legs[k].b[1] - c.a[1]) * c.dx) < WANDER;
      if (!ok) break;
      j++;
    }
    list.push({ ...leg(legs[i].a, legs[j].b), f, legs, i, j, id: null, len: 0 });
    i = j + 1;
  }
  return list;
}

export function clearPathFences(M: Model) {
  const { g, L, F } = M;
  const free = ([x, z]: XZ) => !F.inBuilding(x, z) && !L.onRoad(x, z, 0.1);
  const path = (e: Edge) => e.cls === 'walk' && !e.hidden && !e.bridge && !L.streets[e.i].prof && e.kind !== 'steps' && e.tags.covered !== 'yes' && !/crossing/.test(`${e.tags.footway ?? ''} ${e.tags.cycleway ?? ''}`);
  const beside = (q: Leg, x: number, z: number, r: number) => g.near(x, z, r, path).filter((h) => Math.abs(h.dx * q.dx + h.dz * q.dz) >= PARALLEL && Math.abs(Math.abs(h.off) - h.d) < 0.1);
  const inside = (h: Hit) => h.d < h.e.hw * INSIDE;

  const fences: Run[][] = [], total = new Map<string, number>();
  for (const b of F.barriers) {
    if (!fenced(b)) continue;
    const legs = legsOf(b.pts), on = legs.map((q) => {
      if (q.l < 1) return null;
      const n = Math.ceil(q.l), count = new Map<string, number>();
      for (let i = 0; i < n; i++) {
        const h = beside(q, ...along(q, ((i + 0.5) / n) * q.l), 6).filter(inside).sort((u, v) => u.d - u.e.hw - (v.d - v.e.hw))[0];
        if (h) count.set(way(h.e), (count.get(way(h.e)) ?? 0) + q.l / n);
      }
      const [id, len] = [...count].sort((u, v) => v[1] - u[1])[0] ?? ['', 0];
      if (!id || len < q.l * 0.5) return null;
      total.set(b.id, (total.get(b.id) ?? 0) + len);
      return { id, len };
    });
    if (!on.some(Boolean)) continue;
    const runs = runsOf(b, legs);
    for (const r of runs) {
      const count = new Map<string, number>();
      for (let k = r.i; k <= r.j; k++) { const o = on[k]; if (o) count.set(o.id, (count.get(o.id) ?? 0) + o.len); }
      const best = [...count].sort((u, v) => v[1] - u[1])[0];
      if (best) { [r.id, r.len] = best }
    }
    fences.push(runs);
  }
  if (!fences.length) return;

  const edgeOf = (h: Hit, nx: number, nz: number): XZ | null => {
    const id = way(h.e), far = h.e.hw + REACH, P = (d: number): XZ => [h.x + nx * d, h.z + nz * d];
    const open = (d: number) => SOFT.test(M.ground(h.x + nx * d, h.z + nz * d, -1e9).key);
    for (let d = Math.max(0.1, h.e.hw - 0.1); d <= far; d += 0.1) {
      const x = h.x + nx * d, z = h.z + nz * d;
      if (F.inBuilding(x, z) || L.onRoad(x, z, 0.1)) return null;
      const G = M.ground(x, z, -1e9);
      if (SOFT.test(G.key)) {
        if (!open(d + 0.15)) continue;
        let lo = d - 0.1, hi = d;
        for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (open(m)) hi = m; else lo = m; }
        return free(P(hi + 0.1)) ? P(hi) : null;
      }
      const o = G.st?.e;
      if (o && o.cls === 'walk' && way(o) !== id) {
        const c = g.near(x, z, o.hw + 0.5, (e) => e === o)[0];
        if (c && Math.abs(c.dx * h.dx + c.dz * h.dz) >= PARALLEL) return null;
      }
    }
    return null;
  };

  const itemsNear = (r: Leg) => {
    const seen = new Set<number>(), list: Item[] = [], n = Math.ceil(r.l / (CHUNK / 2));
    for (let k = 0; k <= n; k++) {
      const [x, z] = along(r, (r.l * k) / n);
      for (const [u, v] of [[0, 0], [8, 8], [8, -8], [-8, 8], [-8, -8]]) {
        const c = chunkId(x + u, z + v);
        if (seen.has(c)) continue;
        seen.add(c);
        for (const it of F.byChunk.get(c) ?? []) if (!it.off && it.kind !== 'manhole' && dist([it.x, it.z], along(r, r.l / 2)) < r.l / 2 + 8) list.push(it);
      }
    }
    return list;
  };

  const fit = (id: string, edges: XZ[], side: number, items: Item[]): Placed | null => {
    const c0 = edges[0], c1 = edges[edges.length - 1], span = dist(c0, c1);
    if (span < 0.5) return null;
    const axis = leg(c0, c1), step = Math.max(1, Math.floor(edges.length / 16)), dirs: Leg[] = [axis];
    for (let m = 0; m < edges.length; m += step) for (let n = m + step; n < edges.length; n += step) {
      if (dist(edges[m], edges[n]) < span * 0.5) continue;
      const q = leg(edges[m], edges[n]);
      if (q.dx * axis.dx + q.dz * axis.dz > 0.98) dirs.push(q);
    }
    let fr: Frame | null = null, need = 0, least = SLACK;
    for (const { dx, dz } of dirs) {
      const f: Frame = { a: c0, dx, dz, side }, off = edges.map((e) => out(f, e)), top = Math.max(...off);
      if (top - Math.min(...off) > WIDEST) continue;
      const cost = off.reduce((sum, o) => sum + top - o, 0) / off.length;
      if (cost < least - 0.005) { least = cost; fr = f; need = top; }
    }
    if (!fr) return null;
    const f0 = fr, t0 = fwd(f0, c0), t1 = fwd(f0, c1);
    const posts = items.map((it) => ({ t: fwd(f0, [it.x, it.z]), o: out(f0, [it.x, it.z]), room: it.fixed ? Math.min(it.size ?? 0.5, 1) * 0.6 : 0.25 })).filter((q) => q.t > t0 - 1 && q.t < t1 + 1 && Math.abs(q.o - need) < 1.5);
    const clear = (v: number) => posts.every((q) => Math.abs(q.o - v) >= q.room - 1e-6);
    const s = clear(need) ? need : posts.flatMap((q) => [q.o - q.room, q.o + q.room]).filter((v) => v > need - 0.1 && v < need + 0.4 && clear(v)).sort((u, v) => Math.abs(u - need) - Math.abs(v - need))[0] ?? need;
    return { id, fr: f0, s, a: at(f0, t0, s), b: at(f0, t1, s) };
  };

  const trace = (id: string, edges: XZ[], side: number, items: Item[]): Placed[] | null => {
    const one = fit(id, edges, side, items);
    if (one) return [one];
    const c0 = edges[0], c1 = edges[edges.length - 1], span = dist(c0, c1);
    if (span < SHORTEST * 2) return null;
    let cut = -1, most = 0;
    edges.forEach((e, k) => {
      if (dist(e, c0) < SHORTEST || dist(e, c1) < SHORTEST) return;
      const d = segDist(e[0], e[1], c0, c1);
      if (d > most) { most = d; cut = k; }
    });
    if (cut < 0) return null;
    const u = trace(id, edges.slice(0, cut + 1), side, items), v = u && trace(id, edges.slice(cut), side, items);
    return u && v ? [...u, ...v] : null;
  };

  const place = (r: Run): Placed[] | null => {
    const id = r.id!, seen: { h: Hit; p: XZ }[] = [];
    let all = 0;
    for (let k = r.i; k <= r.j; k++) {
      const q = r.legs[k], n = Math.max(2, Math.ceil(q.l));
      for (let m = 0; m < n; m++) {
        const p = along(q, ((m + 0.5) / n) * q.l), h = g.near(p[0], p[1], 8, (e) => path(e) && way(e) === id)[0];
        all++;
        if (h && Math.abs(Math.abs(h.off) - h.d) < 0.1 && h.d < h.e.hw + REACH) seen.push({ h, p });
      }
    }
    if (seen.length < 2 || seen.length < all * 0.7) return null;
    const c0: XZ = [seen[0].h.x, seen[0].h.z], c1: XZ = [seen[seen.length - 1].h.x, seen[seen.length - 1].h.z];
    if (dist(c0, c1) < 0.5) return null;
    const axis = leg(c0, c1), base: Frame = { a: c0, dx: axis.dx, dz: axis.dz, side: 1 };
    const lean = seen.filter(({ h }) => inside(h)).reduce((s, { h, p }) => s + out(base, p) - out(base, [h.x, h.z]), 0) < 0 ? -1 : 1;
    const turns = [r.legs[r.i - 1]?.a, r.legs[r.j + 1]?.b].filter((p): p is XZ => !!p).map((p) => Math.sign(out(base, p) - out(base, r.a)));
    const items = itemsNear(r);

    for (const side of [lean, -lean]) {
      if (side !== lean && turns.includes(lean)) break;
      const nx = -axis.dz * side, nz = axis.dx * side, edges: XZ[] = [];
      for (const { h } of seen) { const e = edgeOf(h, nx, nz); if (e && (!edges.length || fwd(base, e) > fwd(base, edges[edges.length - 1]) + 0.2)) edges.push(e); }
      if (edges.length < seen.length * 0.7) continue;
      const off = edges.map((e) => out(base, e));
      const kept = edges.filter((_, k) => off[k] < rank(off.slice(Math.max(0, k - 3), k + 4), 0.5) + 0.5);
      if (kept.length < 2) continue;
      const list = trace(id, kept, side, items);
      if (!list) continue;
      const first = list[0], last = list[list.length - 1];
      first.a = at(first.fr, fwd(first.fr, r.a), first.s);
      last.b = at(last.fr, fwd(last.fr, r.b), last.s);
      for (let k = 1; k < list.length; k++) {
        const u = list[k - 1], v = list[k], c = u.fr.dx * v.fr.dz - u.fr.dz * v.fr.dx;
        let j: XZ = [(u.b[0] + v.a[0]) / 2, (u.b[1] + v.a[1]) / 2];
        if (Math.abs(c) > 0.02) {
          const x = at(u.fr, fwd(u.fr, u.b) + ((v.a[0] - u.b[0]) * v.fr.dz - (v.a[1] - u.b[1]) * v.fr.dx) / c, u.s);
          if (dist(x, j) < 3 && fwd(u.fr, x) > fwd(u.fr, u.a) + 1 && fwd(v.fr, x) < fwd(v.fr, v.b) - 1) j = x;
        }
        u.b = v.a = j;
      }
      const pts = list.flatMap((q) => densify([q.a, q.b], 1));
      if (pts.filter(free).length >= pts.length * 0.95) return list;
    }
    return null;
  };

  const long = (id: string) => (total.get(id) ?? 0) >= LEAST;
  const placed = new Map<Run, Placed[]>(), lines: Placed[] = [];
  const todo = fences.flat().filter((r) => r.id && long(r.f.id)).sort((u, v) => v.len - u.len);
  const follow = (r: Run): Placed | null => {
    const m = lines.find((q) => q.id === r.id && gapOf(q, r) < 8 && Math.abs(q.fr.dx * r.dx + q.fr.dz * r.dz) > BEND && Math.abs(out(q.fr, r.a) - q.s) < WANDER && Math.abs(out(q.fr, r.b) - q.s) < WANDER);
    return m ? { ...m, a: at(m.fr, fwd(m.fr, r.a), m.s), b: at(m.fr, fwd(m.fr, r.b), m.s) } : null;
  };
  for (const r of todo) {
    const f = follow(r), p = f ? [f] : place(r);
    if (p) { placed.set(r, p); lines.push(p[0], p[p.length - 1]); }
  }
  for (const r of fences.flat()) if (r.id && !long(r.f.id)) { const p = follow(r); if (p) placed.set(r, [p]); }

  for (const runs of fences) {
    if (!runs.some((r) => placed.has(r))) continue;
    const b = runs[0].f, parts: { a: XZ; b: XZ; moved: boolean }[] = [];
    for (const r of runs) {
      const p = placed.get(r);
      if (p) for (const q of p) parts.push({ a: q.a, b: q.b, moved: true });
      else for (let k = r.i; k <= r.j; k++) parts.push({ a: r.legs[k].a, b: r.legs[k].b, moved: false });
    }
    for (let i = 1; i < parts.length; i++) {
      const u = parts[i - 1], v = parts[i];
      if (dist(u.b, v.a) < 0.01) continue;
      const p = leg(u.a, u.b), q = leg(v.a, v.b), c = p.dx * q.dz - p.dz * q.dx;
      if (Math.abs(c) < 0.3) continue;
      const t = ((q.a[0] - p.b[0]) * q.dz - (q.a[1] - p.b[1]) * q.dx) / c, x: XZ = [p.b[0] + p.dx * t, p.b[1] + p.dz * t];
      if (dist(x, p.b) < 5 && t > 0.3 - p.l && (q.b[0] - x[0]) * q.dx + (q.b[1] - x[1]) * q.dz > 0.3) u.b = v.a = x;
    }
    for (const o of F.barriers) {
      if (o === b || o.id !== b.id || o.off || o.pts.length < 2) continue;
      for (const last of [false, true]) {
        const r = runs[last ? runs.length - 1 : 0], part = parts[last ? parts.length - 1 : 0];
        if (o.off || !placed.has(r) || !part.moved) continue;
        const from = last ? r.b : r.a, to = last ? part.b : part.a;
        for (const flip of [false, true]) {
          const w = flip ? [...o.pts].reverse() : o.pts, l = dist(w[0], w[1]);
          if (l < 0.05 || dist(w[0], from) > 2.5) continue;
          const ux = (w[1][0] - w[0][0]) / l, uz = (w[1][1] - w[0][1]) / l;
          if (Math.abs(ux * r.dx + uz * r.dz) > 0.3 || Math.abs(-(to[0] - w[0][0]) * uz + (to[1] - w[0][1]) * ux) > 0.3) continue;
          if ((w[w.length - 1][0] - to[0]) * ux + (w[w.length - 1][1] - to[1]) * uz < 0.5) continue;
          const rest = w.filter((p) => (p[0] - to[0]) * ux + (p[1] - to[1]) * uz > 0.1);
          const add = rest.map((p, k) => (last ? { a: k ? rest[k - 1] : to, b: p, moved: false } : { a: p, b: k ? rest[k - 1] : to, moved: false }));
          if (last) parts.push(...add); else parts.unshift(...add.reverse());
          o.off = true;
          break;
        }
      }
    }
    const pts: XZ[] = [parts[0].a];
    for (const p of parts) { if (dist(pts[pts.length - 1], p.a) > 0.01) pts.push(p.a); pts.push(p.b); }
    const was = chunkId(b.pts[0][0], b.pts[0][1]), now = chunkId(pts[0][0], pts[0][1]);
    b.pts = pts;
    if (now !== was) { const l = F.barByChunk.get(was); if (l) l.splice(l.indexOf(b), 1); push(F.barByChunk, now, b); }
  }
}
