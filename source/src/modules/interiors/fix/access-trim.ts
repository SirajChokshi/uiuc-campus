

import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, cleanPoly, edgeDist, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rCenter, rd, rectOf, rPoly, rw, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { entryFloor, frameFor, groundFloor } from '../plan.ts';
import type { Around, contain } from '../gen/contain.ts';
import { rebuilt } from '../gen/contain-rebuilt.ts';

export interface Lot { r: InteriorRoom; poly: Polygon; box: Rect; area: number; cut: boolean; from: number }
export interface Tie { a: string; b: string; at: XZ }
export interface Mended<T extends Lot> {
  kept: T[];
  add: { a: T; b: T; at: XZ }[];
}

const LINK = 28, SPUR = 10;
const KEEP = 2.4;
const DOOR = 1.2;

const BACK = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'workshop', 'stairs', 'restroom', 'elevator', 'bathroom']);
const SHY = new Set<Kind>(['bathroom', 'restroom', 'elevator', 'mechanical', 'storage']);

interface Node<T extends Lot> { q: T; k: Kind; way: boolean; core: boolean; home: string | null; nb: Map<Node<T>, Wall> }
interface Wall { len: number; at: XZ }
interface Net<T extends Lot> { nodes: Node<T>[]; ties: [Node<T>, Node<T>, Tie | null][]; doors: [Node<T>, Node<T>][]; zone: Map<Node<T>, number> }

const memo = new WeakMap<Polygon, Map<Polygon, Wall | null>>();
function wall(a: Lot, b: Lot) {
  let m = memo.get(a.poly);
  if (!m) memo.set(a.poly, (m = new Map()));
  let w = m.get(b.poly);
  if (w === undefined) m.set(b.poly, (w = wallOf(a, b) ?? wallOf(b, a)));
  return w;
}

const near = (a: Rect, b: Rect, d = 0.2) => a.x0 < b.x1 + d && b.x0 < a.x1 + d && a.z0 < b.z1 + d && b.z0 < a.z1 + d;
const inside = (s: { poly: Polygon; box: Rect }, x: number, z: number) => inRect(s.box, x, z) && inPoly(s.poly, x, z);
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function wallOf(a: Lot, b: Lot): Wall | null {
  if (!near(a.box, b.box)) return null;
  let best: Wall | null = null;
  for (const g of a.poly) for (let i = 0; i < g.length; i++) {
    const p = g[i], q = g[(i + 1) % g.length], len = gap(p, q);
    if (len < 0.8 || Math.max(p[0], q[0]) < b.box.x0 - 0.3 || Math.min(p[0], q[0]) > b.box.x1 + 0.3 || Math.max(p[1], q[1]) < b.box.z0 - 0.3 || Math.min(p[1], q[1]) > b.box.z1 + 0.3) continue;
    const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, n = Math.ceil(len / 0.25), s = len / n;
    let run = 0;
    for (let k = 0; k <= n; k++) {
      const t = (k + 0.5) * s;
      if (k < n && inside(b, p[0] + dx * t + dz * 0.2, p[1] + dz * t - dx * 0.2)) { run++; continue; }
      if (run && (!best || run * s > best.len)) { const m = (k - run / 2) * s; best = { len: run * s, at: [p[0] + dx * m, p[1] + dz * m] }; }
      run = 0;
    }
  }
  return best && best.len >= 0.8 ? best : null;
}

export function doorway(a: Lot, b: Lot): Wall | null {
  if (!near(a.box, b.box)) return null;
  let best: Wall | null = null;
  for (const g of a.poly) for (let i = 0; i < g.length; i++) {
    const p = g[i], q = g[(i + 1) % g.length], len = gap(p, q);
    if (len < 1 || Math.max(p[0], q[0]) < b.box.x0 - 0.3 || Math.min(p[0], q[0]) > b.box.x1 + 0.3 || Math.max(p[1], q[1]) < b.box.z0 - 0.3 || Math.min(p[1], q[1]) > b.box.z1 + 0.3) continue;
    const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, n = Math.ceil(len / 0.1), s = len / n;
    const at = (t: number, d: number): XZ => [p[0] + dx * t + dz * d, p[1] + dz * t - dx * d];
    let run = 0;
    for (let k = 0; k <= n; k++) {
      const t = (k + 0.5) * s;
      if (k < n && inside(b, ...at(t, 0.2)) && inside(b, ...at(t, 0.9)) && inside(a, ...at(t, -0.9))) { run++; continue; }
      if (run && (!best || run * s > best.len)) best = { len: run * s, at: at((k - run / 2) * s, 0) };
      run = 0;
    }
  }
  return best && best.len >= 1.1 ? best : null;
}

function finder<K>() {
  const up = new Map<K, K>();
  const find = (k: K): K => { let r = k; while (up.has(r) && up.get(r) !== r) r = up.get(r)!; if (r !== k) up.set(k, r); return r; };
  return { find, join(a: K, b: K) { const x = find(a), y = find(b); if (x === y) return false; up.set(x, y); return true; } };
}

const crosses = <T extends Lot>(a: Node<T>, b: Node<T>) => !!a.home && !!b.home && a.home !== b.home;

function netOf<T extends Lot>(lots: T[], ties: Tie[], kind: (q: T) => Kind, home: (q: T, k: Kind) => string | null, kin: (q: T) => string): Net<T> {
  const nodes: Node<T>[] = lots.map((q) => { const k = kind(q); return { q, k, way: !q.r.unit && isCirculation(k), core: k === 'stairs' || k === 'elevator', home: home(q, k), nb: new Map() }; });
  const order = nodes.slice().sort((a, b) => a.q.box.x0 - b.q.box.x0), walls: [Node<T>, Node<T>, Wall][] = [];
  order.forEach((a, i) => {
    for (let j = i + 1; j < order.length && order[j].q.box.x0 < a.q.box.x1 + 0.2; j++) {
      const b = order[j];
      if (!near(a.q.box, b.q.box)) continue;
      const w = wall(a.q, b.q);
      if (w) { a.nb.set(b, w); b.nb.set(a, w); walls.push([a, b, w]); }
    }
  });
  const by = new Map<string, Node<T>[]>();
  for (const n of nodes) { const id = kin(n.q), l = by.get(id); if (l) l.push(n); else by.set(id, [n]); }
  const U = finder<Node<T>>(), Z = finder<Node<T>>(), doors: [Node<T>, Node<T>][] = [], kept: Net<T>['ties'] = [];
  for (const [a, b, w] of walls) if (a.way && b.way && a.k === b.k && (a.k === 'corridor' || a.k === 'lobby') && w.len > 1) { U.join(a, b); doors.push([a, b]); }
  for (const t of ties) {
    let best: [Node<T>, Node<T>] | null = null, d = Infinity;
    for (const a of by.get(t.a) ?? []) for (const b of by.get(t.b) ?? []) {
      const w = a.nb.get(b);
      if (w && gap(w.at, t.at) < d) { d = gap(w.at, t.at); best = [a, b]; }
    }
    if (best) { U.join(...best); Z.join(...best); doors.push(best); kept.push([...best, t]); }
  }
  const score = ([a, b, w]: [Node<T>, Node<T>, Wall]) => {
    let s = Math.min(w.len, 6);
    if (isCirculation(a.k) || isCirculation(b.k)) s += 20;
    const u = a.q.r.unit, v = b.q.r.unit;
    if (u && u === v) s += 30; else if (u && v) s -= 25;
    return s - (SHY.has(a.k) ? 10 : 0) - (SHY.has(b.k) ? 10 : 0);
  };
  for (const [a, b] of walls.map((w) => [w, score(w)] as const).sort((x, y) => y[1] - x[1]).map((x) => x[0])) if (U.join(a, b)) doors.push([a, b]);
  for (const [a, b] of walls) if (!crosses(a, b)) Z.join(a, b);
  const ids = new Map<Node<T>, number>(), zone = new Map<Node<T>, number>();
  for (const n of nodes) { const r = Z.find(n); if (!ids.has(r)) ids.set(r, ids.size); zone.set(n, ids.get(r)!); }
  return { nodes, ties: kept, doors, zone };
}

function union(polys: Polygon[]): Polygon[] {
  const pts = polys.flat(2), all = polys.map((poly) => ({ poly, box: rectOf(poly[0]) }));
  const P = new Partition(rPoly(rectOf(pts)), pts.map((p) => p[0]), pts.map((p) => p[1]));
  return (P.merge(P.pieces.map((c) => (all.some((s) => inside(s, c.cx, c.cz)) ? 0 : -1))).get(0) ?? []).map((p) => cleanPoly(p, 0.01)).filter((p): p is Polygon => !!p).sort((a, b) => polyArea(b) - polyArea(a));
}


function route(from: Lot[], to: Lot[], free: Lot[], most: number, n: number): Rect[] | null {
  const cell = 0.4, o = rectOf(from.flatMap((q) => q.poly[0])), far = most + 2;
  const G = new Grid({ x0: o.x0 - far, z0: o.z0 - far, x1: o.x1 + far, z1: o.z1 + far }, cell, 1), { w, h } = G;
  if (G.n > 120000) return null;
  const box = { x0: G.x0, z0: G.z0, x1: G.x0 + w * cell, z1: G.z0 + h * cell };
  const who = new Int16Array(G.n).fill(-1), open = free.filter((q) => overlaps(q.box, box));
  for (const [i, q] of [...open.entries()].sort((a, b) => b[1].area - a[1].area)) G.fill(q.poly, (k) => (who[k] = i));
  for (const q of to) G.fill(q.poly, (k) => (who[k] = -3));
  for (const q of from) G.fill(q.poly, (k) => (who[k] = -2));
  const st = new Uint8Array(G.n), toll = new Float32Array(G.n);
  for (let j = 1; j + n < h; j++) for (let i = 1; i + n < w; i++) {
    let s = 0, e = 0, bad = false, mixed = false;
    const first = who[j * w + i];
    for (let b = 0; b < n && !bad; b++) for (let a = 0; a < n; a++) {
      const v = who[(j + b) * w + i + a];
      if (v === -1) { bad = true; break; }
      if (v === -2) s++; else if (v === -3) e++; else if (v !== first) mixed = true;
    }
    if (bad) continue;
    const k = j * w + i;
    let edge = false;
    for (let t = 0; t < n && !edge; t++) edge = who[k + t - w] === -1 || who[k + t + n * w] === -1 || who[k + t * w - 1] === -1 || who[k + t * w + n] === -1;
    st[k] = s >= n * 2 ? 2 : e >= n * 2 ? 3 : 1;
    toll[k] = (edge ? 1 : 1.6) + (mixed ? 0.8 : 0);
  }
  const steps = [1, -1, w, -w], cost = new Float64Array(G.n * 4).fill(Infinity), prev = new Int32Array(G.n * 4).fill(-1), len = new Int16Array(G.n * 4);
  const hk: number[] = [], hv: number[] = [];
  const push = (v: number, s: number) => { let i = hk.length; hk.push(s); hv.push(v); while (i) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = s; hv[i] = v; };
  const pop = () => {
    const top = hk[0], s = hk.pop()!, v = hv.pop()!, N = hk.length;
    if (N) { let i = 0; for (;;) { let m = 2 * i + 1; if (m >= N) break; if (m + 1 < N && hv[m + 1] < hv[m]) m++; if (hv[m] >= v) break; hk[i] = hk[m]; hv[i] = hv[m]; i = m; } hk[i] = s; hv[i] = v; }
    return top;
  };
  for (let k = 0; k < G.n; k++) if (st[k] === 2) for (let d = 0; d < 4; d++) if (st[k + steps[d]] && st[k + steps[d]] !== 2) { cost[k * 4 + d] = 0; push(0, k * 4 + d); }
  const limit = Math.round(most / cell) + n;
  let end = -1;
  while (hk.length) {
    const c0 = hv[0], s = pop();
    if (c0 > cost[s]) continue;
    const k = s >> 2, dir = s & 3;
    if (st[k] === 3) { end = s; break; }
    if (len[s] >= limit) continue;
    for (let d = 0; d < 4; d++) {
      const m = k + steps[d];
      if (!st[m] || st[m] === 2) continue;
      const t = m * 4 + d, c = c0 + toll[m] + (d === dir ? 0 : 5);
      if (c < cost[t]) { cost[t] = c; prev[t] = s; len[t] = len[s] + 1; push(c, t); }
    }
  }
  if (end < 0) return null;
  const path: number[] = [];
  for (let s = end; s >= 0; s = prev[s]) path.unshift(s >> 2);
  const legs: { r: Rect; flat: boolean }[] = [];
  for (let a = 0; a < path.length - 1;) {
    let b = a + 1;
    while (b + 1 < path.length && path[b + 1] - path[b] === path[a + 1] - path[a]) b++;
    const i0 = Math.min(path[a] % w, path[b] % w), i1 = Math.max(path[a] % w, path[b] % w), j0 = Math.min((path[a] / w) | 0, (path[b] / w) | 0), j1 = Math.max((path[a] / w) | 0, (path[b] / w) | 0);
    legs.push({ flat: Math.abs(path[a + 1] - path[a]) === 1, r: { x0: box.x0 + i0 * cell, z0: box.z0 + j0 * cell, x1: box.x0 + (i1 + n) * cell, z1: box.z0 + (j1 + n) * cell } });
    a = b;
  }
  if (!legs.length) return null;
  const ground = [...open, ...from, ...to].filter((q) => overlaps(q.box, box));
  const ok = (x: number, z: number) => ground.some((q) => inside(q, x, z));
  for (const { r, flat } of legs) {
    const ax = flat ? 1 : 0, lo = flat ? 'z0' : 'x0', hi = flat ? 'z1' : 'x1', u0 = flat ? r.x0 : r.z0, u1 = flat ? r.x1 : r.z1;
    const lines: number[] = [];
    for (const q of ground) if (near(q.box, r, 1.6)) for (const g of q.poly) g.forEach((p, i) => {
      const e = g[(i + 1) % g.length];
      if (Math.abs(p[ax] - e[ax]) < 0.03 && Math.min(p[1 - ax], e[1 - ax]) < u1 - 0.3 && Math.max(p[1 - ax], e[1 - ax]) > u0 + 0.3) lines.push(p[ax]);
    });
    const room = (v: number, s: number) => {
      let d = 0;
      const clear = (t: number) => [0.2, 0.5, 0.8].every((f) => { const u = u0 + (u1 - u0) * f; return flat ? ok(u, v + s * t) : ok(v + s * t, u); });
      while (d < 1.6 && clear(d + 0.05)) d += 0.1;
      if (d >= 1.6) return Infinity;
      let best = v + s * d, bd = 0.15;
      for (const l of lines) if (Math.abs(l - (v + s * d)) < bd) { bd = Math.abs(l - (v + s * d)); best = l; }
      return Math.max(0, (best - v) * s);
    };
    const a = room(r[lo], -1), b = room(r[hi], 1), wide = r[hi] - r[lo];
    if (a <= b && a < 1.6) { r[lo] -= a; r[hi] = b < 1.6 ? r[hi] + b : r[lo] + wide; }
    else if (b < 1.6) { r[hi] += b; r[lo] = r[hi] - wide; }
    else {
      let bd = 0.6, sh = 0;
      for (const l of lines) for (const v of [r[lo], r[hi]]) if (Math.abs(l - v) < bd) { bd = Math.abs(l - v); sh = l - v; }
      r[lo] += sh; r[hi] += sh;
    }
  }
  for (let i = 1; i < legs.length; i++) {
    const A = legs[i - 1], B = legs[i];
    if (A.flat === B.flat) continue;
    const [H, V] = A.flat ? [A.r, B.r] : [B.r, A.r];
    if (Math.abs(H.x0 - V.x0) < 1.8) H.x0 = V.x0; else if (Math.abs(H.x1 - V.x1) < 1.8) H.x1 = V.x1;
    if (Math.abs(V.z0 - H.z0) < 1.8) V.z0 = H.z0; else if (Math.abs(V.z1 - H.z1) < 1.8) V.z1 = H.z1;
  }
  const reach = (L: { r: Rect; flat: boolean }, k: number) => {
    const x = box.x0 + ((k % w) + n / 2) * cell, z = box.z0 + (((k / w) | 0) + n / 2) * cell, [cx, cz] = rCenter(L.r);
    if (L.flat) { if (x < cx) L.r.x0 -= 0.6; else L.r.x1 += 0.6; } else if (z < cz) L.r.z0 -= 0.6; else L.r.z1 += 0.6;
  };
  reach(legs[0], path[0]); reach(legs[legs.length - 1], path[path.length - 1]);
  return legs.map((l) => l.r);
}

function snapper(firm: number[]) {
  const l = [...new Set(firm)].sort((a, b) => a - b);
  return (v: number) => {
    let lo = 0, hi = l.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] < v) lo = m + 1; else hi = m; }
    let best = v, d = 0.06;
    for (const x of [l[lo - 1], l[lo]]) if (x !== undefined && Math.abs(x - v) < d) { d = Math.abs(x - v); best = x; }
    return best;
  };
}
const merged = (P: Partition, label: number[]) => (P.merge(label).get(0) ?? []).map((p) => cleanPoly(unspike(p), 0.01)).filter((p): p is Polygon => !!p);

function unspike(p: Polygon): Polygon {
  return p.map((g) => {
    const r = g.slice();
    for (let i = 0; r.length > 3 && i < r.length; i++) {
      const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length];
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], l = Math.hypot(ux, uz) * Math.hypot(vx, vz);
      if (!l || (ux * vx + uz * vz) / l < -0.999) { r.splice(i, 1); i = Math.max(-1, i - 2); }
    }
    return r;
  });
}

function fit(poly: Polygon, rects: Rect[]) {
  const pts = poly.flat(), sx = snapper(pts.map((p) => p[0])), sz = snapper(pts.map((p) => p[1]));
  return rects.map((r) => ({ x0: sx(r.x0), x1: sx(r.x1), z0: sz(r.z0), z1: sz(r.z1) })).filter((r) => rw(r) > 0.01 && rd(r) > 0.01);
}
const cuts = (rects: Rect[]): [number[], number[]] => [rects.flatMap((r) => [r.x0, r.x1]), rects.flatMap((r) => [r.z0, r.z1])];

function without(poly: Polygon, rects: Rect[]): Polygon[] {
  const box = rectOf(poly[0]), hit = fit(poly, rects.filter((r) => overlaps(r, box)));
  if (!hit.length) return [poly];
  const P = new Partition(poly, ...cuts(hit));
  let gone = 0;
  const label = P.pieces.map((c) => (hit.some((r) => inRect(r, c.cx, c.cz)) ? ((gone += c.area), -1) : 0));
  return gone < 0.01 ? [poly] : merged(P, label);
}
function axis(v: number[]) {
  const out: number[] = [];
  for (const x of v.sort((a, b) => a - b)) if (!out.length || x - out[out.length - 1] > 0.03) out.push(x);
  return out;
}

function strips(poly: Polygon, was: Polygon, least: number): Rect[] {
  const box = rectOf(poly[0]);
  if (poly.length === 1 && poly[0].length === 4 && polyArea(poly) > rArea(box) - 0.05) return [];
  const pts = poly.flat(), xs = axis(pts.map((p) => p[0])), zs = axis(pts.map((p) => p[1])), w = xs.length - 1, h = zs.length - 1;
  if (w < 1 || h < 1 || w * h > 6000) return [];
  const on = new Uint8Array(w * h), cx = (i: number) => (xs[i] + xs[i + 1]) / 2, cz = (j: number) => (zs[j] + zs[j + 1]) / 2;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (inPoly(poly, cx(i), cz(j))) on[j * w + i] = 1;
  const rx = new Float32Array(w * h), rz = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w;) {
    if (!on[j * w + i]) { i++; continue; }
    let e = i; while (e < w && on[j * w + e]) e++;
    for (let k = i; k < e; k++) rx[j * w + k] = xs[e] - xs[i];
    i = e;
  }
  for (let i = 0; i < w; i++) for (let j = 0; j < h;) {
    if (!on[j * w + i]) { j++; continue; }
    let e = j; while (e < h && on[e * w + i]) e++;
    for (let k = j; k < e; k++) rz[k * w + i] = zs[e] - zs[j];
    j = e;
  }
  const thin = new Uint8Array(w * h);
  let body = false;
  for (let k = 0; k < w * h; k++) if (on[k]) { if (Math.min(rx[k], rz[k]) < least - 0.02) thin[k] = 1; else body = true; }
  if (!body) return [];
  const out: Rect[] = [];
  for (let k = 0; k < w * h; k++) {
    if (thin[k] !== 1) continue;
    const q = [k]; thin[k] = 2;
    let area = 0, fresh = 0, len = 0;
    for (let t = 0; t < q.length; t++) {
      const c = q[t], i = c % w, j = (c - i) / w, a = (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]);
      area += a; len = Math.max(len, rx[c], rz[c]);
      const alongX = rz[c] < rx[c];
      let lo = alongX ? j : i, hi = lo;
      if (alongX) { while (lo > 0 && on[(lo - 1) * w + i]) lo--; while (hi < h - 1 && on[(hi + 1) * w + i]) hi++; } else { while (lo > 0 && on[j * w + lo - 1]) lo--; while (hi < w - 1 && on[j * w + hi + 1]) hi++; }
      const cutSide = alongX ? inPoly(was, cx(i), zs[lo] - 0.1) || inPoly(was, cx(i), zs[hi + 1] + 0.1) : inPoly(was, xs[lo] - 0.1, cz(j)) || inPoly(was, xs[hi + 1] + 0.1, cz(j));
      if (cutSide) fresh += a;
      for (const n of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w]) if (n >= 0 && n < w * h && thin[n] === 1) { thin[n] = 2; q.push(n); }
    }
    if (fresh < area * 0.5) continue;
    const across = Math.max(...q.map((c) => Math.min(rx[c], rz[c])));
    if (across > 0.3 && (len < 1.2 || area / Math.max(across, 0.1) < Math.max(1, across))) continue;
    for (const c of q) { const i = c % w, j = (c - i) / w; out.push({ x0: xs[i], x1: xs[i + 1], z0: zs[j], z1: zs[j + 1] }); }
  }
  return out;
}

function under(polys: Polygon[], rects: Rect[]): Polygon[] {
  const out: Polygon[] = [];
  for (const poly of polys) {
    const box = rectOf(poly[0]), hit = rects.filter((r) => overlaps(r, box));
    if (!hit.length) continue;
    const P = new Partition(poly, hit.flatMap((r) => [r.x0, r.x1]), hit.flatMap((r) => [r.z0, r.z1]));
    out.push(...(P.merge(P.pieces.map((c) => (hit.some((r) => inRect(r, c.cx, c.cz)) ? 0 : -1))).get(0) ?? []));
  }
  return out;
}


export interface Rules<T extends Lot> {
  kind(q: T): Kind;
  outdoors(q: T): boolean;
  depth(p: Polygon): number;
  usable(p: Polygon, was: number, k: Kind): boolean;
}

export function mend<T extends Lot>(was: T[], kept: T[], ties: Tie[], held: XZ[], R: Rules<T>): Mended<T> {
  const add: Mended<T>['add'] = [];
  const home = (q: T, k: Kind) => q.r.unit ?? (k === 'apartment' || k === 'dorm' || (k === 'bedroom' && /hotel|guest|suite/i.test(q.r.kind)) ? `#${q.from}` : null);
  const publicWay = (q: T) => !q.r.unit && isCirculation(R.kind(q));
  if (!kept.some(publicWay)) return { kept, add };
  const seen = new Set<number>();
  let split = false;
  for (const q of kept) { if (seen.has(q.from)) split = true; seen.add(q.from); }
  if (!split && !was.some((q) => publicWay(q) && (!seen.has(q.from) || kept.some((o) => o.from === q.from && o.cut)))) return { kept, add };

  const byFrom = new Map(was.map((q) => [q.from, q.r.id])), kin = (q: T) => byFrom.get(q.from) ?? q.r.id;
  const first = netOf(kept, ties, R.kind, home, kin);
  const served = (n: Node<T>) => [...n.nb].some(([o, w]) => o.way && w.len >= DOOR);
  if (new Set(first.zone.values()).size === 1 && first.nodes.every((n) => n.way || n.q.r.unit || (served(n) && (!n.q.cut || first.doors.some(([a, b]) => (a === n && b.way) || (b === n && a.way)))))) return { kept, add };

  const old = netOf(was, ties, R.kind, home, (q) => q.r.id), before = new Map(old.nodes.map((n) => [n.q.from, n]));
  const doorTo = (N: Net<T>, n: Node<T>) => N.doors.some(([a, b]) => (a === n && b.way) || (b === n && a.way));
  const hadWay = new Set(old.nodes.filter((n) => !n.way && served(n)).map((n) => n.q.from));
  const hadDoor = new Set(old.nodes.filter((n) => !n.way && doorTo(old, n)).map((n) => n.q.from));

  let live = kept.slice();
  const net = () => {
    const N = netOf(live, ties, R.kind, home, kin);
    for (const d of add) { const a = N.nodes.find((n) => n.q === d.a), b = N.nodes.find((n) => n.q === d.b); if (a && b) N.doors.push([a, b]); }
    return N;
  };
  const set = (q: T, poly: Polygon) => { q.poly = poly; q.box = rectOf(poly[0]); q.area = polyArea(poly); q.cut = true; };
  const holds = (q: T) => held.some(([x, z]) => inRect(q.box, x, z, 1.5) && (inPoly(q.poly, x, z) || edgeDist(q.poly, x, z) < 1.5));
  const gives = (n: Node<T>) => !n.way && !R.outdoors(n.q) && !n.core && !n.q.r.tenant && n.k !== 'reserved' && n.k !== 'garage';

  const lay = (N: Net<T>, hall: Node<T>, rects: Rect[], join: Node<T>, enter: boolean): boolean => {
    const donors = N.nodes.filter((n) => gives(n) && rects.some((r) => overlaps(r, n.q.box)));
    const take = under(donors.map((n) => n.q.poly), rects), next: [T, Polygon][] = [];
    for (const n of donors) {
      let parts = without(n.q.poly, rects);
      if (parts[0] === n.q.poly) continue;
      parts = parts.flatMap((p) => { const s = strips(p, n.q.poly, 1.4); if (!s.length) return [p]; take.push(...under([p], s)); return without(p, s); }).sort((a, b) => polyArea(b) - polyArea(a));
      const p = parts[0];
      if (!p) return false;
      const a = polyArea(p), d0 = R.depth(n.q.poly), d1 = R.depth(p);
      if (a < n.q.area * 0.6 || d1 < Math.min(d0 - 0.05, n.home ? KEEP : 2) || !R.usable(p, n.q.area, n.k)) return false;
      if (parts.slice(1).some((o) => polyArea(o) > 6)) return false;
      take.push(...parts.slice(1));
      next.push([n.q, p]);
    }
    if (!next.length) return false;
    const same = enter && join.q.from === hall.q.from;
    const u = union([hall.q.poly, ...(same ? [join.q.poly] : []), ...take]);
    if (u.length !== 1) return false;
    const shape = { ...hall.q, poly: u[0], box: rectOf(u[0][0]) };
    if (!same && !doorway(join.q, shape)) return false;
    for (const [q, p] of next) set(q, p);
    set(hall.q, u[0]);
    if (same) {
      const keep = byFrom.get(join.q.from) === join.q.r.id ? join.q : hall.q, gone = keep === hall.q ? join.q : hall.q;
      set(keep, u[0]);
      live = live.filter((q) => q !== gone);
      for (const d of add) { if (d.a === gone) d.a = keep; if (d.b === gone) d.b = keep; }
    }
    return true;
  };

  const open = (a: Node<T>, b: Node<T>) => {
    const x = kin(a.q), y = kin(b.q);
    if (ties.some((t) => (t.a === x && t.b === y) || (t.a === y && t.b === x)) && live.filter((q) => q.from === a.q.from).length === 1) return;
    const w = doorway(a.q, b.q);
    if (w) add.push({ a: a.q, b: b.q, at: w.at });
  };

  const connect = (N: Net<T>, halls: Node<T>[], goal: Node<T>[], most: number, enter: boolean) => {
    const own = halls.filter((n) => n.k === 'corridor' || n.k === 'concourse');
    if (!own.length) return false;
    let free = N.nodes.filter((n) => gives(n) && !goal.includes(n)).map((n) => n.q);
    for (let tries = 0; tries < 3; tries++) {
      for (const n of [4, 3]) {
        const rects = route(goal.map((g) => g.q), own.map((g) => g.q), free, most, n);
        if (!rects) { if (n === 4) continue; return false; }
        const near1 = (l: Node<T>[]) => l.find((g) => rects.some((r) => overlaps(r, g.q.box) && under([g.q.poly], [r]).length));
        const hall = near1(own), end = near1(goal);
        if (!hall || !end) continue;
        if (!lay(N, hall, rects, end, enter)) continue;
        if (!enter) open(end, hall);
        return true;
      }
      const rects = route(goal.map((g) => g.q), own.map((g) => g.q), free, most, 4);
      const hit = rects ? free.filter((q) => rects.some((r) => overlaps(r, q.box))).sort((a, b) => a.area - b.area) : [];
      if (hit.length < 2) return false;
      free = free.filter((q) => q !== hit[0]);
    }
    return false;
  };

  const zones = (N: Net<T>) => { const z = new Map<number, Node<T>[]>(); for (const n of N.nodes) { const i = N.zone.get(n)!; z.set(i, [...(z.get(i) ?? []), n]); } return [...z.values()]; };
  const size = (z: Node<T>[]) => z.reduce((s, n) => s + n.q.area, 0);
  const oldZone = (n: Node<T>) => { const o = before.get(n.q.from); return o ? old.zone.get(o) : undefined; };
  const parted = (N: Net<T>) => {
    const all = zones(N).sort((a, b) => size(b) - size(a)), out: [Node<T>[], Node<T>[]][] = [];
    all.forEach((z, i) => {
      const mine = new Set(z.map(oldZone));
      const host = all.slice(0, i).find((o) => o.some((n) => mine.has(oldZone(n))) && z.some((n) => [...n.nb.keys()].some((m) => crosses(n, m))));
      if (host) out.push([z, host]);
    });
    return out;
  };

  let N = first;
  const tried = new Set<T>();
  for (let round = 0; round < 4; round++) {
    const hit = parted(N).find(([z, o]) => z.some((n) => n.way) && o.some((n) => n.way) && !tried.has(z.find((n) => n.way)!.q));
    if (!hit) break;
    const [z, o] = hit;
    tried.add(z.find((n) => n.way)!.q);
    if (connect(N, o.filter((n) => n.way), z.filter((n) => n.way), LINK, true)) N = net();
  }

  const spare = (n: Node<T>) => !n.core && !n.q.r.tenant && !n.q.r.verified && !holds(n.q);
  const remove = (n: Node<T>) => {
    const sib = kin(n.q) === n.q.r.id ? live.find((q) => q !== n.q && q.from === n.q.from) : undefined;
    if (sib) { sib.r = n.q.r; sib.cut = true; }
    live = live.filter((q) => q !== n.q);
  };
  const fold = (n: Node<T>, loose: Set<Node<T>>) => {
    if (!spare(n)) return false;
    let best: { o: Node<T>; poly: Polygon; s: number } | null = null;
    for (const [o, w] of n.nb) {
      if (o.way || o.core || R.outdoors(o.q) || loose.has(o) || o.q.r.unit || o.q.r.tenant || w.len < 1.6) continue;
      if (R.depth(n.q.poly) < KEEP && w.len < Math.max(rw(n.q.box), rd(n.q.box)) * 0.6) continue;
      if (n.home ? o.k !== n.k : o.home || (BACK.has(o.k) && o.k !== n.k) || o.k === 'garage') continue;
      if (n.q.area > Math.max(o.q.area, 20) && o.k !== n.k) continue;
      const u = union([o.q.poly, n.q.poly]);
      if (u.length !== 1 || Math.abs(polyArea(u[0]) - o.q.area - n.q.area) > 1) continue;
      const s = w.len + (o.k === n.k ? 10 : 0) + (served(o) ? 5 : 0) + (rArea(rectOf(u[0][0])) < (o.q.area + n.q.area) * 1.15 ? 5 : 0);
      if (!best || s > best.s) best = { o, poly: u[0], s };
    }
    if (!best) return false;
    const host = best.o.q;
    set(host, best.poly);
    for (const d of add) { if (d.a === n.q) d.a = host; if (d.b === n.q) d.b = host; }
    remove(n);
    return true;
  };

  const done = new Set<T>();
  for (let round = 0; round < 12; round++) {
    const apart = new Set(parted(N).flatMap(([z]) => z));
    const lost = N.nodes.filter((n) => !n.way && !n.q.r.unit && !R.outdoors(n.q) && !done.has(n.q) && !served(n) && ((hadWay.has(n.q.from) && (hadDoor.has(n.q.from) || !N.ties.some(([a, b, t]) => t && (a === n || b === n)))) || (!!n.home && (apart.has(n) || (n.q.r.id !== kin(n.q) && [...n.nb.keys()].every((m) => crosses(n, m) || BACK.has(m.k)))))));
    if (!lost.length) break;
    const loose = new Set(lost), rank = (n: Node<T>) => ([...n.nb.keys()].some((o) => !loose.has(o)) ? 0 : 1000) - n.q.area;
    const n = lost.sort((a, b) => rank(a) - rank(b))[0];
    done.add(n.q);
    const o = before.get(n.q.from)!, halls = N.nodes.filter((m) => m.way && !apart.has(m));
    const piece = live.some((q) => q !== n.q && q.from === n.q.from) && (n.q.r.id !== o.q.r.id || apart.has(n));
    const remnant = piece || (R.depth(n.q.poly) < KEEP && n.q.area < o.q.area * 0.6);
    const spur = () => halls.length > 0 && connect(N, halls, [n], SPUR, false);
    const shed = () => { if (!spare(n) || n.q.area > 16 || [...n.nb.keys()].some((m) => !loose.has(m) && m.nb.size === 1)) return false; remove(n); return true; };
    const ok = remnant ? fold(n, loose) || shed() || spur() : spur() || (n.q.area <= 60 && fold(n, loose));
    if (ok) N = net();
  }

  for (const n of N.nodes) {
    if (n.way || n.q.r.unit || R.outdoors(n.q) || !hadDoor.has(n.q.from) || doorTo(N, n)) continue;
    const c = [...n.nb].filter(([o, w]) => o.way && w.len >= DOOR).sort((a, b) => b[1].len - a[1].len)[0];
    if (c) open(n, c[0]);
  }
  return { kept: live, add: add.filter((d) => d.a !== d.b && live.includes(d.a) && live.includes(d.b)) };
}


const OPEN = /patio|porch|terrace|courtyard|court ?yard|outdoor|roof[ _-]?(deck|top|garden)|rooftop|veranda|stoop|plaza|open[ _-]air|beer[ _-]?garden|biergarten|sun[ _-]?deck|pool[ _-]?deck|yard$/i;
const INDOOR = /cafe|auditorium|theat|arena|seating_bowl|stage|hall of|sanctuary|lobby|corridor|vestibule|atrium/i;
function outdoors(r: InteriorRoom) {
  if (r.space?.ceilingShape === 'open_air') return true;
  const kind = String(r.kind ?? ''), words = `${r.id ?? ''} ${r.name ?? ''}`;
  if (OPEN.test(kind) || /^(balcon(y|ies)|garden|deck|exterior|outside)$/i.test(kind)) return true;
  if (INDOOR.test(kind) || /\b(by|near|beside|facing|caf[eé]|study)\b/i.test(words)) return false;
  return OPEN.test(words) || (/\bbalcon/i.test(words) && !/seating|level|hall|stage/i.test(words));
}

function depth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) - 0.05) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 4000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const r = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return r ? Math.min(r[2] - r[0], r[3] - r[1]) * g.cell : 0;
}
function usable(p: Polygon, was: number, k: Kind) {
  const narrow = isCirculation(k) || k === 'stairs' || k === 'elevator';
  return polyArea(p) >= Math.min(was * 0.8, narrow ? 2 : 4) && depth(p) >= (narrow ? 1 : 1.6) - 0.01;
}

type Extra = InteriorFloor & { route?: { start: XZ; rooms: string[]; runs: { a: XZ; b: XZ; width: number }[] } };
interface Before { f: Extra; rooms: { r: InteriorRoom; polygon: Polygon }[]; openings: InteriorOpening[]; links: XZ[] }
const off = (q: Lot, [x, z]: XZ, max: number) => (!inRect(q.box, x, z, max) ? Infinity : inPoly(q.poly, x, z) ? 0 : edgeDist(q.poly, x, z));

function mendFloor(L: InteriorLayout, b: Building, was: Before, seeds: XZ[]) {
  const f = was.f, frame = frameFor({ ...f, rooms: was.rooms.map(({ r, polygon }) => ({ ...r, polygon })) }, b.polygon);
  const local = (p: XZ) => frame.toLocal(p[0], p[1]);
  const lot = (r: InteriorRoom, polygon: Polygon, from: number, cut: boolean): Lot => {
    const poly = frame.polyToLocal(cleanPoly(polygon, 0.01) ?? polygon);
    return { r, from, poly, box: rectOf(poly[0]), area: polyArea(poly), cut };
  };
  const index = new Map(was.rooms.map(({ r }, i) => [r.id, i]));
  const old = was.rooms.map(({ r, polygon }, i) => lot(r, polygon, i, false));
  const now = f.rooms.map((r, i) => {
    const from = index.get(r.id) ?? index.get(r.id.replace(/-\d+_*$/, ''));
    return lot(r, r.polygon, from ?? old.length + i, from === undefined || was.rooms[from].polygon !== r.polygon);
  });
  const solid = (q: Lot) => q.r.kind !== 'void';
  const ties: Tie[] = was.openings.filter((o) => o.kind !== 'exit' && o.kind !== 'window' && o.between?.length === 2).map((o) => ({ a: o.between![0], b: o.between![1], at: local(o.at) }));
  const held = [...seeds, ...was.links, ...(f.links ?? []).map((l) => l.at), ...was.openings.filter((o) => o.kind === 'exit').map((o) => o.at)].map(local);
  const shapes = new Map(now.map((q) => [q, [q.poly, q.r] as const])), ids = new Map(now.map((q) => [q.r.id, q]));
  const m = mend(old.filter(solid), now.filter(solid), ties, held, { kind: (q) => normKind(q.r.kind, L.kind), outdoors: (q) => outdoors(q.r), depth, usable });
  const moved = new Set(m.kept.filter((q) => shapes.get(q)![0] !== q.poly || shapes.get(q)![1] !== q.r));
  if (!moved.size && !m.add.length && m.kept.length === now.filter(solid).length) return;

  const kept = [...m.kept, ...now.filter((q) => !solid(q))], live = new Set(kept), byId = new Map(kept.map((q) => [q.r.id, q]));
  const kin = (from: number) => m.kept.filter((q) => q.from === from);
  const touched = new Set([...moved, ...now.filter((q) => !live.has(q))].map((q) => q.from));
  const seat = (x: number, y: number, at: XZ, a0?: Lot, b0?: Lot) => {
    if (a0 && b0 && live.has(a0) && live.has(b0) && off(a0, at, 1) <= 0.8 && off(b0, at, 1) <= 0.8) return { at, a: a0, b: b0 };
    let best: { at: XZ; a: Lot; b: Lot } | null = null;
    for (const a of kin(x)) for (const b of kin(y)) {
      const p = doorway(a, b)?.at ?? wall(a, b)?.at;
      if (p && (!best || gap(p, at) < gap(best.at, at))) best = { at: p, a, b };
    }
    return best;
  };
  const place = (o: InteriorOpening, s: { at: XZ; a: Lot; b: Lot }): InteriorOpening => ({ ...o, at: frame.toWorld(...s.at), between: [s.a.r.id, s.b.r.id] });
  const out: InteriorOpening[] = [], joined = new Set<string>(), key = (x: number, y: number) => (x < y ? `${x}|${y}` : `${y}|${x}`);
  for (const o of f.openings) {
    const at = local(o.at), pair = (o.between ?? []).map((id) => ids.get(id));
    if (o.kind === 'exit') { out.push(o); continue; }
    if (o.kind === 'window') {
      if (!o.between?.some((id) => ids.has(id) && !byId.has(id)) && m.kept.some((q) => off(q, at, 3) < 3)) out.push(o);
      continue;
    }
    const [a, c] = pair;
    if (!a || !c) { out.push(o); continue; }
    if (!touched.has(a.from) && !touched.has(c.from)) { out.push(o); joined.add(key(a.from, c.from)); continue; }
    const s = seat(a.from, c.from, at, a, c);
    if (!s) continue;
    joined.add(key(a.from, c.from));
    out.push(s.at === at && s.a.r.id === a.r.id && s.b.r.id === c.r.id ? o : place(o, s));
  }
  for (const o of was.openings) {
    if (o.kind === 'exit' || o.kind === 'window' || o.between?.length !== 2) continue;
    const x = index.get(o.between[0]), y = index.get(o.between[1]);
    if (x === undefined || y === undefined || joined.has(key(x, y)) || !(touched.has(x) || touched.has(y))) continue;
    const s = seat(x, y, local(o.at));
    if (s && (moved.has(s.a) || moved.has(s.b))) { joined.add(key(x, y)); out.push(place(o, s)); }
  }
  for (const d of m.add) out.push({ at: frame.toWorld(...d.at), yaw: 0, width: 1.2, kind: 'door', between: [d.a.r.id, d.b.r.id] });

  const rooms = kept.map((q) => {
    if (!moved.has(q)) return q.r;
    const r: InteriorRoom = { ...q.r, polygon: frame.polyToWorld(q.poly) };
    if (Array.isArray(r.furniture)) r.furniture = r.furniture.filter((it) => !it?.at || inside(q, ...local(it.at)));
    return r;
  });
  f.rooms = rooms; f.openings = out;
  if (f.route) {
    const on = f.route.rooms.filter((id) => byId.has(id)), within = (p: XZ) => m.kept.some((q) => off(q, local(p), 0.3) < 0.3);
    const runs = f.route.runs.filter((r) => within(r.a) && within(r.b));
    if (on.length && runs.length) f.route = { ...f.route, rooms: on, runs }; else delete f.route;
  }
}

export function mendAfter(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, cut: () => void) {
  const floors: Before[] = L.floors.map((f) => ({ f, rooms: f.rooms.map((r) => ({ r, polygon: r.polygon })), openings: f.openings, links: (f.links ?? []).map((l) => l.at) }));
  const changed = (w: Before) => (w.f.rooms.length !== w.rooms.length || w.f.rooms.some((r, i) => r !== w.rooms[i].r || r.polygon !== w.rooms[i].polygon));
  cut();
  if (!floors.some(changed)) return;
  try {
    const g = groundFloor(L), gi = L.floors.indexOf(g), doors = new Map<InteriorFloor, XZ[]>();
    for (const e of ents) { const f = generated ? g : entryFloor(L, ents, e, b.entrances); doors.set(f, [...(doors.get(f) ?? []), e.at]); }
    for (let i = Math.max(0, gi); i < L.floors.length; i++) {
      const w = floors.find((q) => q.f === L.floors[i]);
      if (!w || !changed(w)) continue;
      const own = doors.get(w.f) ?? [];
      mendFloor(L, b, w, i === gi ? own : [...own, ...(L.floors[i - 1].links ?? []).map((l) => l.at)]);
    }
  } catch (err) { console.warn(`[interiors] could not mend access in ${b.id}`, err); }
}

export function containMended(cutWith: typeof contain, L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, skip: boolean, around?: Around) {
  const cut = () => cutWith(L, b, ents, generated, skip, around);
  if (skip || !rebuilt(b.id)) cut(); else mendAfter(L, b, ents, generated, cut);
}
