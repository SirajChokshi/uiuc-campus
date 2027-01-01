
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { Geo } from '../../../core/geo.ts';
import { savedStorey, fitKeepingStoreys } from '../fix/shell-storeys.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, cleanPoly, inPoly, inRect, maxRect, nearestEdge, polyArea, rArea, rCenter, rd, rectOf, rPoly, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { clearHeight, entryFloor, frameFor, groundFloor, isBackstage } from '../plan.ts';
import { capByRoom, roofsOf } from './contain-ceilings.ts';
import { rebuilt } from './contain-rebuilt.ts';
import { roofAt, shellOf, type Body } from './contain-shell.ts';
import { rejoin, shiftCorridors, strips, together, without, type Room } from './contain-tidy.ts';
import { fitSkips } from './fit-skip.ts';
import type { Roofs } from './shellfit-ceilings.ts';

const HEADROOM = 2;
const SLOP = 0.9, SPILL = 4, WIDE = 20;
const SNAP = 0.12;
const STEP = 0.5;
const LEAST_SHARE = 0.25, LEAST_FLOOR = 30;
const WING = 60, REACH = 5, PASSAGE = 1.8;
const RISE = 0.6, OVER = 10, LOWEST = 2.5;

type Link = NonNullable<InteriorFloor['links']>[number];
type Extra = InteriorFloor & { stack?: { lid: number; fitted?: boolean; held?: boolean }; route?: { start: XZ; rooms: string[]; runs: { a: XZ; b: XZ; width: number }[] } };

interface Piece { r: InteriorRoom; poly: Polygon; box: Rect; area: number; cut: boolean; from: number }
interface Cover { xs: number[]; zs: number[]; on: Uint8Array; has(x: number, z: number): boolean }

const solid = (r: InteriorRoom) => r.kind !== 'void';
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function off(p: Polygon, box: Rect, [x, z]: XZ, max = Infinity) {
  if (!inRect(box, x, z, max)) return Infinity;
  if (inPoly(p, x, z)) return 0;
  let m = Infinity;
  for (const g of p) for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const a = g[j], b = g[i];
    if (Math.min(m, max) < Math.max(Math.min(a[0], b[0]) - x, x - Math.max(a[0], b[0]), Math.min(a[1], b[1]) - z, z - Math.max(a[1], b[1]))) continue;
    const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
    m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return m;
}
const way = (k: Kind) => isCirculation(k);
const core = (k: Kind) => k === 'stairs' || k === 'elevator';

const OPEN = /patio|porch|terrace|courtyard|court ?yard|outdoor|roof[ _-]?(deck|top|garden)|rooftop|veranda|stoop|plaza|open[ _-]air|beer[ _-]?garden|biergarten|sun[ _-]?deck|pool[ _-]?deck|yard$/i;
const INDOOR = /cafe|auditorium|theat|arena|seating_bowl|stage|hall of|sanctuary|lobby|corridor|vestibule|atrium/i;
function outdoors(r: InteriorRoom) {
  if (r.space?.ceilingShape === 'open_air') return true;
  const kind = String(r.kind ?? ''), words = `${r.id ?? ''} ${r.name ?? ''}`;
  if (OPEN.test(kind) || /^(balcon(y|ies)|garden|deck|exterior|outside)$/i.test(kind)) return true;
  if (INDOOR.test(kind) || /\b(by|near|beside|facing|caf[eé]|study)\b/i.test(words)) return false;
  return OPEN.test(words) || (/\bbalcon/i.test(words) && !/seating|level|hall|stage/i.test(words));
}


function lines(firm: number[], soft: number[]): number[] {
  const out: number[] = [];
  for (const v of firm.sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > SNAP) out.push(v);
  const all = out.slice();
  for (const v of soft) { const i = find(out, v); if ((i < 0 || v - out[i] > STEP / 2) && (i + 1 >= out.length || out[i + 1] - v > STEP / 2)) all.push(v); }
  return all.length === out.length ? out : all.sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > SNAP);
}
function find(l: number[], v: number) {
  let lo = 0, hi = l.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (l[m] <= v) lo = m + 1; else hi = m; }
  return lo - 1;
}

function coverOver(shell: Body[], frame: Frame2, box: Rect, y: number, memo: Map<string, Cover>): Cover | null {
  const need = y + HEADROOM, over = shell.filter((m) => m.peak >= need);
  if (!over.length) return null;
  const key = over.every((m) => m.eave >= need) ? `${frame.ox},${frame.oz},${frame.angle},${box.x0},${box.z0},${box.x1},${box.z1}:${over.map((m) => shell.indexOf(m))}` : '';
  const hit = key && memo.get(key);
  if (hit) return hit;
  const C = coverOf(over.map((m) => ({ m, poly: frame.polyToLocal(m.poly), whole: m.eave >= need })), frame, box, need);
  if (key) memo.set(key, C);
  return C;
}

function coverOf(bodies: { m: Body; poly: Polygon; whole: boolean }[], frame: Frame2, box: Rect, need: number): Cover {
  const fx: number[] = [], fz: number[] = [], sx: number[] = [], sz: number[] = [];
  const spread = (l: number[], a: number, b: number, lo: number, hi: number) => {
    const s = Math.max(lo, Math.min(a, b)), e = Math.min(hi, Math.max(a, b));
    for (let v = Math.ceil(s / STEP) * STEP; v < e; v += STEP) l.push(v);
  };
  for (const { poly, whole } of bodies) {
    for (const g of poly) g.forEach((p, i) => {
      const q = g[(i + 1) % g.length];
      fx.push(p[0]); fz.push(p[1]);
      if (Math.abs(p[0] - q[0]) > SNAP * 2 && Math.abs(p[1] - q[1]) > SNAP * 2) { spread(sx, p[0], q[0], box.x0, box.x1); spread(sz, p[1], q[1], box.z0, box.z1); }
    });
    if (!whole) { const r = rectOf(poly[0]); spread(sx, r.x0, r.x1, box.x0, box.x1); spread(sz, r.z0, r.z1, box.z0, box.z1); }
  }
  const keep = (l: number[], lo: number, hi: number) => l.filter((v) => v > lo - 1 && v < hi + 1).concat(lo - 1, hi + 1);
  const xs = lines(keep(fx, box.x0, box.x1), sx), zs = lines(keep(fz, box.z0, box.z1), sz), w = xs.length - 1, h = zs.length - 1;
  const on = new Uint8Array(w * h);
  for (const { m, poly, whole } of bodies) {
    const r = rectOf(poly[0]);
    for (let j = Math.max(0, find(zs, r.z0)); j < h && zs[j] < r.z1; j++) {
      const z = (zs[j] + zs[j + 1]) / 2, cross: number[] = [];
      for (const g of poly) for (let i = 0, k = g.length - 1; i < g.length; k = i++) {
        const a = g[k], c = g[i];
        if (a[1] > z !== c[1] > z) cross.push(a[0] + ((z - a[1]) * (c[0] - a[0])) / (c[1] - a[1]));
      }
      cross.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cross.length; c += 2) for (let i = Math.max(0, find(xs, cross[c])); i < w && xs[i] < cross[c + 1]; i++) {
        const x = (xs[i] + xs[i + 1]) / 2, k = j * w + i;
        if (on[k] || x < cross[c] || x > cross[c + 1]) continue;
        if (whole || m.roof(...frame.toWorld(x, z)) >= need) on[k] = 1;
      }
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i;
    if (on[k]) continue;
    if ((i > 0 && i < w - 1 && xs[i + 1] - xs[i] < 0.6 && on[k - 1] === 1 && on[k + 1] === 1) || (j > 0 && j < h - 1 && zs[j + 1] - zs[j] < 0.6 && on[k - w] === 1 && on[k + w] === 1)) on[k] = 2;
  }
  return { xs, zs, on, has(x, z) { const i = find(xs, x), j = find(zs, z); return i >= 0 && j >= 0 && i < w && j < h && on[j * w + i] > 0; } };
}

function clip(poly: Polygon, box: Rect, C: Cover): { parts: Polygon[]; lost: number } {
  const { xs, zs, on } = C, w = xs.length - 1;
  const i0 = Math.max(0, find(xs, box.x0)), i1 = Math.min(w - 1, find(xs, box.x1)), j0 = Math.max(0, find(zs, box.z0)), j1 = Math.min(zs.length - 2, find(zs, box.z1));
  const cx = new Set<number>(), cz = new Set<number>();
  let any = false, none = true;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const v = on[j * w + i] > 0;
    if (v) none = false; else any = true;
    if (i < i1 && v !== (on[j * w + i + 1] > 0)) cx.add(xs[i + 1]);
    if (j < j1 && v !== (on[(j + 1) * w + i] > 0)) cz.add(zs[j + 1]);
  }
  if (!any) return { parts: [poly], lost: 0 };
  if (none) return { parts: [], lost: polyArea(poly) };
  const P = new Partition(poly, [...cx], [...cz]);
  let lost = 0;
  const label = P.pieces.map((c) => (C.has(c.cx, c.cz) ? 0 : ((lost += c.area), -1)));
  if (lost < 0.05) return { parts: [poly], lost: 0 };
  return { parts: (P.merge(label).get(0) ?? []).map((p) => cleanPoly(p, 0.01)).filter((p): p is Polygon => !!p), lost };
}


function clearRect(p: Polygon): Rect | null {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) - 0.05) return box;
  const g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 4000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const r = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return r && { x0: g.x0 + r[0] * g.cell, z0: g.z0 + r[1] * g.cell, x1: g.x0 + r[2] * g.cell, z1: g.z0 + r[3] * g.cell };
}

function usable(p: Polygon, was: number, k: Kind) {
  const a = polyArea(p), narrow = way(k) || core(k), r = clearRect(p);
  return !!r && a >= Math.min(was * 0.8, narrow ? 2 : 4) && Math.min(rw(r), rd(r)) >= (narrow ? 1 : 1.6) - 0.01;
}

function shared(a: { poly: Polygon; box: Rect }, b: { poly: Polygon; box: Rect }, most = 1.2) {
  if (a.box.x0 > b.box.x1 + 0.3 || b.box.x0 > a.box.x1 + 0.3 || a.box.z0 > b.box.z1 + 0.3 || b.box.z0 > a.box.z1 + 0.3) return 0;
  let run = 0;
  const g = a.poly[0];
  for (let i = 0; i < g.length; i++) {
    const p = g[i], q = g[(i + 1) % g.length], len = gap(p, q);
    if (Math.max(p[0], q[0]) < b.box.x0 - 0.3 || Math.min(p[0], q[0]) > b.box.x1 + 0.3 || Math.max(p[1], q[1]) < b.box.z0 - 0.3 || Math.min(p[1], q[1]) > b.box.z1 + 0.3) continue;
    const n = Math.max(1, Math.ceil(len / 0.3));
    for (let s = 0; s < n; s++) {
      const t = (s + 0.5) / n;
      if (off(b.poly, b.box, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], 0.3) < 0.3 && (run += len / n) >= most) return run;
    }
  }
  return run;
}

function groups<T extends { poly: Polygon; box: Rect }>(list: T[]): T[][] {
  const up = list.map((_, i) => i), find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
  const order = list.map((_, i) => i).sort((a, b) => list[a].box.x0 - list[b].box.x0);
  order.forEach((i, n) => {
    for (let m = n + 1; m < order.length; m++) {
      const j = order[m], a = list[i], b = list[j];
      if (b.box.x0 > a.box.x1 + 0.3) break;
      const p = find(i), q = find(j);
      if (p !== q && (shared(a, b) >= 1 || shared(b, a) >= 1)) up[q] = p;
    }
  });
  const out = new Map<number, T[]>();
  list.forEach((q, i) => { const k = find(i), g = out.get(k); if (g) g.push(q); else out.set(k, [q]); });
  return [...out.values()];
}

const nearest = <T extends { poly: Polygon; box: Rect }>(list: T[], at: XZ, max = Infinity) => {
  let best: T | undefined, d = max;
  for (const q of list) { const e = off(q.poly, q.box, at, d); if (e < d || (e === 0 && d === 0 && best && rArea(q.box) < rArea(best.box))) { d = e; best = q; } }
  return best;
};


interface Cut { frame: Frame2; kept: Piece[]; was: number; now: number }

function spills(rooms: { poly: Polygon }[], box: Rect, C: Cover) {
  const g = new Grid(box, Math.max(0.4, Math.sqrt(rArea(box) / 20000)), 0), seen = new Uint8Array(g.n), A = g.cell * g.cell;
  const clear = (x: number, z: number, d: number) => !C.has(x + d, z) && !C.has(x - d, z) && !C.has(x, z + d) && !C.has(x, z - d);
  let deep = 0, wide = 0;
  for (const { poly } of rooms) {
    g.fill(poly, (k) => {
      if (seen[k]) return;
      seen[k] = 1;
      const x = g.cx(k), z = g.cz(k);
      if (C.has(x, z) || !clear(x, z, 0.5)) return;
      wide += A;
      if (clear(x, z, SLOP)) deep += A;
    });
    if (deep >= SPILL || wide >= WIDE) return true;
  }
  return false;
}

const roleOf = (r: InteriorRoom, k: Kind): Room['role'] => (core(k) ? 'fixed' : r.unit ? 'give' : k === 'corridor' || k === 'concourse' ? 'corridor' : way(k) ? 'way' : 'give');

function tidy(L: InteriorLayout, rooms: Piece[], C: Cover, plain: boolean) {
  const out = new Map<Piece, { parts: Polygon[]; lost: number }>(), list: (Room & { q: Piece; k: Kind })[] = [];
  const trim = (parts: Polygon[], was: Polygon, k: Kind) => (core(k) ? parts : parts.flatMap((p) => { const s = strips(p, was, way(k) ? 1 : 1.4); return s.length ? without(p, s) : [p]; }));
  for (const q of rooms) {
    if (outdoors(q.r)) continue;
    const c = clip(q.poly, q.box, C), k = normKind(q.r.kind, L.kind);
    out.set(q, c);
    if (plain || !solid(q.r)) continue;
    const role = roleOf(q.r, k);
    const parts = c.lost ? trim(c.parts, q.poly, k) : c.parts;
    if (c.lost) out.set(q, { parts, lost: c.lost });
    const left = parts.map((poly) => ({ poly, box: rectOf(poly[0]) })).filter((o) => !c.lost || role !== 'corridor' || Math.min(rw(o.box), rd(o.box)) >= 1);
    list.push({ q, k, role, poly: q.poly, box: q.box, parts: left });
  }
  const moved = shiftCorridors(list, C, (a, b) => shared(a, b) >= 1 || shared(b, a) >= 1);
  for (const r of list) {
    if (r.role !== 'corridor') continue;
    const c = out.get(r.q)!, mine = moved.get(r) ?? [];
    if (!c.lost) continue;
    const parts = (mine.length ? trim(together(c.parts, mine), r.poly, r.k) : c.parts).filter((p) => polyArea(p) >= 4);
    const more = rejoin(r, parts.map((poly) => ({ poly, box: rectOf(poly[0]) })), list, C, [...moved].filter(([o]) => o !== r).flatMap(([, t]) => t));
    if (more.length) moved.set(r, [...mine, ...more]);
  }
  const taken = [...moved.values()].flat();
  if (!taken.length) return out;
  for (const r of list) {
    const c = out.get(r.q)!, mine = moved.get(r);
    let parts = mine ? together(c.parts, mine) : r.role === 'give' ? c.parts.flatMap((p) => without(p, taken)) : c.parts;
    if (!mine && parts.length === c.parts.length && parts.every((p, i) => p === c.parts[i])) continue;
    parts = trim(parts, r.poly, r.k).slice().sort((a, b) => polyArea(b) - polyArea(a));
    out.set(r.q, { parts, lost: Math.max(c.lost, 0.05) });
  }
  return out;
}

function cutFloor(L: InteriorLayout, f: InteriorFloor, b: Building, shell: Body[], seeds: XZ[], memo: Map<string, Cover>, plain = false): Cut | null {
  const frame = frameFor(f, b.polygon);
  const rooms = f.rooms.map((r, from) => { const poly = frame.polyToLocal(cleanPoly(r.polygon, 0.01) ?? r.polygon); return { r, from, poly, box: rectOf(poly[0]), area: polyArea(poly), cut: false }; });
  const inner = rooms.filter((q) => solid(q.r) && !outdoors(q.r));
  if (!inner.length) return null;
  const box = rectOf(rooms.flatMap((q) => q.poly[0])), C = coverOver(shell, frame, box, f.y, memo), was = inner.reduce((s, q) => s + q.area, 0);
  if (!C) return { frame, kept: [], was, now: 0 };
  if (!spills(inner, box, C)) return null;

  const ids = new Set(f.rooms.map((r) => r.id)), kept: Piece[] = [], scraps: Piece[] = [];
  const fitted = tidy(L, rooms, C, plain);
  for (const q of rooms) {
    if (outdoors(q.r)) { kept.push(q); continue; }
    const { parts, lost } = fitted.get(q)!;
    if (!lost) { kept.push(q); continue; }
    const k = normKind(q.r.kind, L.kind);
    let n = 0;
    for (const poly of parts) {
      const area = polyArea(poly), p: Piece = { r: q.r, from: q.from, poly, box: rectOf(poly[0]), area, cut: true };
      if (!solid(q.r)) { if (!n++ && area > 1) kept.push(p); continue; }
      if (!usable(poly, q.area, k) || (n && area < (way(k) ? 4 : 12))) { if (!n && area > 1.5) scraps.push(p); continue; }
      if (n) {
        let id = `${q.r.id}-${n}`;
        while (ids.has(id)) id += '_';
        ids.add(id);
        p.r = { ...q.r, id, furniture: undefined };
      }
      n++;
      kept.push(p);
    }
  }
  let sets = groups(kept.filter((q) => solid(q.r)));
  if (sets.length > 1 && scraps.length) {
    const joins = scraps.filter((s) => sets.filter((g) => g.some((q) => shared(s, q) >= 1 || shared(q, s) >= 1)).length > 1);
    if (joins.length) { kept.push(...joins); sets = groups(kept.filter((q) => solid(q.r))); }
  }
  if (!sets.length) return { frame, kept: [], was, now: 0 };

  let left = kept;
  if (sets.length > 1) {
    const size = (g: Piece[]) => g.reduce((s, q) => s + q.area, 0);
    const before = groups(rooms.filter((q) => solid(q.r))), home = new Map<number, number>();
    before.forEach((g, i) => g.forEach((q) => home.set(q.from, i)));
    sets.sort((p, q) => size(q) - size(p));
    for (let again = true; again && sets.length > 1;) {
      again = false;
      for (const g of sets.slice(1)) {
        if (size(g) < WING) break;
        const was = home.get(g[0].from), to = sets.filter((o) => o !== g && size(o) >= size(g) && o.some((q) => home.get(q.from) === was));
        const link = passage(L, g, to, rooms);
        if (!link) continue;
        let id = `${f.level}.passage`;
        while (ids.has(id)) id += '_';
        ids.add(id);
        const poly = rPoly(link.box), p: Piece = { r: { id, kind: 'corridor', polygon: poly }, from: rooms.length + kept.length, poly, box: link.box, area: rArea(link.box), cut: true };
        land(L, g, link.a, p, C); land(L, link.to, link.b, p, C);
        kept.push(p);
        link.to.push(...g, p);
        sets = sets.filter((o) => o !== g);
        again = true;
        break;
      }
    }
    const live = kept.filter((q) => solid(q.r)), served = new Set<Piece>();
    for (const s of seeds) { const q = nearest(live, frame.toLocal(s[0], s[1]), 8); if (q) served.add(q); }
    const main = sets.reduce((m, g) => (size(g) > size(m) ? g : m));
    const mainWas = new Set(main.map((q) => home.get(q.from)));
    const gone = new Set(sets.filter((g) => g !== main && !(size(g) >= 20 && g.some((q) => served.has(q))) && g.some((q) => mainWas.has(home.get(q.from)))).flat());
    left = kept.filter((q) => !gone.has(q));
  }
  left.sort((p, q) => p.from - q.from);
  return { frame, kept: left, was, now: left.reduce((s, q) => s + (solid(q.r) && !outdoors(q.r) ? q.area : 0), 0) };
}

const HOMELY = new Set<Kind>(['apartment', 'bedroom', 'dorm', 'living', 'kitchen']);

function land(L: InteriorLayout, g: Piece[], q: Piece, p: Piece, C: Cover) {
  const kind = (o: Piece) => normKind(o.r.kind, L.kind);
  if (!q.r.unit && !HOMELY.has(kind(q))) return;
  const halls = g.filter((o) => roleOf(o.r, kind(o)) === 'corridor');
  if (!halls.length) return;
  const list = g.map((o) => ({ q: o, poly: o.poly, box: o.box, parts: [o], role: roleOf(o.r, kind(o)) }));
  const owner = list.find((o) => o.q === halls[0])!;
  const b = p.box, d = 1.6, [mx, mz] = rCenter(b);
  const sides: [XZ, Rect][] = [[[b.x0 - 0.3, mz], { ...b, x0: b.x0 - d, x1: b.x0 }], [[b.x1 + 0.3, mz], { ...b, x0: b.x1, x1: b.x1 + d }], [[mx, b.z0 - 0.3], { ...b, z0: b.z0 - d, z1: b.z0 }], [[mx, b.z1 + 0.3], { ...b, z0: b.z1, z1: b.z1 + d }]];
  const pad = sides.find(([t]) => inPoly(q.poly, t[0], t[1]))?.[1];
  if (!pad) return;
  const take = rejoin(owner, [{ poly: rPoly(pad), box: pad }, ...halls], list, C, [], true);
  if (!take.length) return;
  take.push(pad);
  const hall = halls.find((o) => together([o.poly], take).length === 1);
  if (!hall) return;
  const set = (o: Piece, poly: Polygon) => { o.poly = poly; o.box = rectOf(poly[0]); o.area = polyArea(poly); o.cut = true; };
  const next = list.filter((o) => o.role === 'give').map((o) => ({ o: o.q, parts: without(o.poly, take) })).filter((n) => n.parts[0] !== n.o.poly);
  if (next.some((n) => !n.parts.length || !usable(n.parts[0], n.o.area, kind(n.o)))) return;
  for (const n of next) set(n.o, n.parts[0]);
  set(hall, together([hall.poly], take)[0]);
}

function passage(L: InteriorLayout, g: Piece[], to: Piece[][], rooms: Piece[]) {
  let best: { box: Rect; to: Piece[]; a: Piece; b: Piece } | null = null, bs = Infinity;
  const rank = (q: Piece) => { const k = normKind(q.r.kind, L.kind); return q.r.unit || HOMELY.has(k) ? 4 : way(k) ? -6 : core(k) || isBackstage(k) ? 6 : 0; };
  const halls = new Map([g, ...to].map((o) => [o, o.filter((q) => roleOf(q.r, normKind(q.r.kind, L.kind)) === 'corridor')]));
  const astray = (q: Piece, o: Piece[], p: XZ) => { const h = halls.get(o)!; return h.length && rank(q) === 4 ? Math.min(20, ...h.map((c) => off(c.poly, c.box, p, 20))) : 0; };
  for (const o of to) for (const b of o) for (const a of g) {
    if (a.box.x0 > b.box.x1 + REACH || b.box.x0 > a.box.x1 + REACH || a.box.z0 > b.box.z1 + REACH || b.box.z0 > a.box.z1 + REACH) continue;
    const ring = a.poly[0];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], len = gap(p, q);
      const alongX = Math.abs(p[1] - q[1]) < 0.05;
      if (len < PASSAGE || (!alongX && Math.abs(p[0] - q[0]) > 0.05)) continue;
      const e = nearestEdge([ring], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2), dir = alongX ? -e.nz : -e.nx;
      for (let s = PASSAGE / 2; s <= len - PASSAGE / 2 + 0.01; s += Math.max(0.5, (len - PASSAGE) / 8)) {
        const t = s / len, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
        const at = (d: number, w = 0): XZ => (alongX ? [x + w, z + dir * d] : [x + dir * d, z + w]);
        let d = 0.1;
        while (d <= REACH && !inPoly(b.poly, ...at(d))) d += 0.1;
        if (d > REACH || d + rank(a) + rank(b) >= bs) continue;
        const score = d + rank(a) + rank(b) + astray(a, g, at(0)) + astray(b, o, at(d));
        if (score >= bs) continue;
        const end = nearestEdge(b.poly, ...at(d)), far = alongX ? Math.abs(end.z - z) : Math.abs(end.x - x), h = PASSAGE / 2 - 0.1;
        if (!inPoly(b.poly, ...at(far + 0.6, h)) || !inPoly(b.poly, ...at(far + 0.6, -h)) || !inPoly(a.poly, ...at(-0.6, h)) || !inPoly(a.poly, ...at(-0.6, -h))) continue;
        if (!nearest(rooms, at(far / 2), 0.01)) continue;
        bs = score;
        best = { box: rectOf([at(0, -PASSAGE / 2), at(far, PASSAGE / 2)]), to: o, a, b };
      }
    }
  }
  return best;
}

function inward(poly: Polygon, [x, z]: XZ, d: number): XZ {
  const e = nearestEdge(poly, x, z);
  return [e.x + e.nx * d, e.z + e.nz * d];
}

function apply(f: Extra, c: Cut, pinned: boolean) {
  const { frame, kept } = c, live = kept.filter((q) => solid(q.r)), byId = new Map(kept.map((q) => [q.r.id, q]));
  const before = new Map(f.rooms.map((r) => [r.id, r.polygon])), kin = new Map<number, Piece[]>();
  for (const q of live) kin.set(q.from, [...(kin.get(q.from) ?? []), q]);
  for (const q of kept) {
    if (!q.cut) continue;
    q.r.polygon = frame.polyToWorld(q.poly);
    if (Array.isArray(q.r.furniture)) q.r.furniture = q.r.furniture.filter((it) => !it?.at || off(q.poly, q.box, frame.toLocal(it.at[0], it.at[1]), 0) === 0);
  }
  f.rooms = kept.map((q) => q.r);

  const out: InteriorOpening[] = [];
  for (const o of f.openings) {
    const at = frame.toLocal(o.at[0], o.at[1]);
    if (o.kind === 'exit') {
      const q = nearest(live, at);
      if (q && !pinned && off(q.poly, q.box, at) > 3) out.push({ ...o, at: frame.toWorld(...inward(q.poly, at, 0)) });
      else out.push(o);
      continue;
    }
    if (o.between?.some((id) => before.has(id) && !byId.has(id))) continue;
    if (o.kind === 'window') {
      const q = nearest(live, at, 3);
      if (q) out.push(o);
      continue;
    }
    const pair = (o.between ?? []).map((id) => byId.get(id)).filter((q): q is Piece => !!q);
    if (pair.length === 2 && pair.some((q) => q.cut)) {
      let best: { at: XZ; a: Piece; b: Piece } | null = null;
      for (const a of kin.get(pair[0].from) ?? pair.slice(0, 1)) for (const b of kin.get(pair[1].from) ?? pair.slice(1)) {
        if (a === pair[0] && b === pair[1] && off(a.poly, a.box, at, 1) <= 0.8 && off(b.poly, b.box, at, 1) <= 0.8) { best = { at, a, b }; break; }
        const m = along(a, b, at);
        if (m && (!best || gap(m, at) < gap(best.at, at))) best = { at: m, a, b };
      }
      if (best?.at === at) out.push(o);
      else if (best) out.push({ ...o, at: frame.toWorld(...best.at), between: [best.a.r.id, best.b.r.id] });
      continue;
    }
    out.push(o);
  }
  f.openings = out;
  if (f.route) {
    const rooms = f.route.rooms.filter((id) => byId.has(id)), inside = (p: XZ) => !!nearest(live, frame.toLocal(p[0], p[1]), 0.3);
    const runs = f.route.runs.filter((r) => inside(r.a) && inside(r.b));
    if (rooms.length && runs.length) f.route = { ...f.route, rooms, runs }; else delete f.route;
  }
}

function along(a: Piece, b: Piece, at: XZ): XZ | null {
  let best: XZ | null = null, d = Infinity;
  const g = a.poly[0];
  for (let i = 0; i < g.length; i++) {
    const p = g[i], q = g[(i + 1) % g.length], len = gap(p, q);
    if (Math.max(p[0], q[0]) < b.box.x0 - 0.3 || Math.min(p[0], q[0]) > b.box.x1 + 0.3 || Math.max(p[1], q[1]) < b.box.z0 - 0.3 || Math.min(p[1], q[1]) > b.box.z1 + 0.3) continue;
    for (let s = 0.6; s <= len - 0.6; s += 0.3) {
      const m: XZ = [p[0] + ((q[0] - p[0]) * s) / len, p[1] + ((q[1] - p[1]) * s) / len], e = gap(m, at);
      if (e < d && off(b.poly, b.box, m, 0.3) < 0.3) { d = e; best = m; }
    }
  }
  return best;
}


const shape = (r: InteriorRoom) => ({ r, poly: r.polygon, box: rectOf(r.polygon[0]) });

function landing(L: InteriorLayout, lo: InteriorFloor, hi: InteriorFloor, at: XZ): XZ | null {
  const A = lo.rooms.filter(solid).map(shape), B = hi.rooms.filter(solid).map(shape);
  const cost = (r: InteriorRoom) => { const k = normKind(r.kind, L.kind); return core(k) ? 0 : way(k) ? 1 : r.unit ? 8 : 4; };
  const deep = (q: { poly: Polygon; box: Rect }, [x, z]: XZ) => inRect(q.box, x, z) && inPoly(q.poly, x, z) && [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]].every(([u, v]) => inPoly(q.poly, x + u, z + v));
  for (const R of [8, 24, 80]) {
    const step = R / 16;
    let best: XZ | null = null, bs = Infinity;
    for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) {
      const p: XZ = [at[0] + i * step, at[1] + j * step], d = Math.hypot(i, j) * step;
      if (d >= bs) continue;
      const a = A.find((q) => deep(q, p)), b = a && B.find((q) => deep(q, p));
      if (!a || !b) continue;
      const s = d + cost(a.r) + cost(b.r);
      if (s < bs) { bs = s; best = p; }
    }
    if (best) return best;
  }
  return null;
}

function seatLinks(L: InteriorLayout, cut: Set<InteriorFloor>) {
  const moved = new Map<string, XZ>();
  const stands = (f: InteriorFloor, [x, z]: XZ) => f.rooms.some((r) => solid(r) && inPoly(r.polygon, x, z));
  L.floors.forEach((lo, i) => {
    const hi = L.floors[i + 1];
    if (!hi || !lo.links?.length || !(cut.has(lo) || cut.has(hi))) return;
    const ok = (l: Link) => stands(lo, l.at) && stands(hi, l.at);
    if (lo.links.every(ok)) return;
    const good = lo.links.filter(ok);
    const parts = groups(hi.rooms.filter(solid).map(shape));
    const partOf = (at: XZ) => { const q = nearest(parts.flat(), at, 12); return parts.find((g) => q && g.includes(q)); };
    const out = good.slice();
    for (const l of lo.links) {
      if (good.includes(l)) continue;
      const part = partOf(l.at);
      if (out.length && (!part || out.some((o) => partOf(o.at) === part))) continue;
      const key = `${Math.round(l.at[0])},${Math.round(l.at[1])}`, same = moved.get(key);
      const to = same && stands(lo, same) && stands(hi, same) ? same : landing(L, lo, hi, l.at);
      if (to) { moved.set(key, to); out.push({ ...l, at: to }); }
    }
    if (out.length) lo.links = out;
  });
}


function lower(L: InteriorLayout, b: Building, i: number, shell: Body[], generated: boolean, doors: XZ[], roofs: () => Roofs) {
  const f: Extra = L.floors[i], rooms = f.rooms.filter((r) => solid(r) && !outdoors(r));
  if (!rooms.length) return;
  const h = clearHeight(L, i, generated), box = rectOf(rooms.flatMap((r) => r.polygon[0]));
  const low = shell.filter((m) => m.eave < f.y + h - RISE && m.peak >= f.y + HEADROOM);
  if (!low.length) return;
  const g = new Grid(box, Math.max(0.5, Math.sqrt(rArea(box) / 6000)), 0), seen = new Uint8Array(g.n), ys: number[] = [];
  const n = Math.floor(OVER / (g.cell * g.cell));
  for (const m of low) g.fill(m.poly, (k) => (seen[k] = 1));
  for (const r of rooms) g.fill(r.polygon, (k) => {
    if (seen[k] !== 1) return;
    seen[k] = 2;
    const y = roofAt(shell, g.cx(k), g.cz(k));
    if (y >= f.y + HEADROOM && y < f.y + h - RISE) ys.push(y);
  });
  if (ys.length <= n) return;
  ys.sort((a, b) => a - b);
  const lid = ys[n];
  if (f.y + h - lid <= RISE) return;
  const least = Math.max(LOWEST, Math.floor((lid - f.y) * 100) / 100);
  if (f.stack && shell.some((m) => m.peak >= f.y + h - RISE) && capByRoom(f, b.id, roofs, shell, () => frameFor(f, b.polygon), h, least, doors, L.kind)) return;
  f.height = least;
  if (f.stack) f.stack = { ...f.stack, lid: Math.max(lid, f.y + f.height), fitted: true, held: true };
}


export function containIn(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, shell: Body[], ceilings = true) {
  if (!shell.length || !L.floors.length) return;
  const g = groundFloor(L), gi = L.floors.indexOf(g);
  if (g.basement || g.level < 0) return;
  const doors = new Map<InteriorFloor, XZ[]>();
  for (const e of ents) { const f = generated ? g : entryFloor(L, ents, e, b.entrances); doors.set(f, [...(doors.get(f) ?? []), e.at]); }
  const pinned = [...doors.keys()].some((f) => f !== g);

  const cut = new Set<InteriorFloor>(), memo = new Map<string, Cover>();
  for (let i = gi; i < L.floors.length; i++) {
    const f = L.floors[i], lo = L.floors[i - 1], own = doors.get(f) ?? [];
    const seeds = i === gi ? own : [...own, ...(lo.links ?? []).map((l) => l.at)];
    const c = cutFloor(L, f, b, shell, seeds, memo);
    if (!c) continue;
    const least = i === gi ? Math.min(LEAST_FLOOR, c.was * 0.5) : Math.max(LEAST_FLOOR, c.was * LEAST_SHARE);
    const holds = c.now < least && c.now > 0 ? Math.max(c.now, cutFloor(L, f, b, shell, seeds, memo, true)?.now ?? 0) : c.now;
    if (i === gi) { if (holds < least) return; }
    else if (holds < least) {
      if (L.floors.slice(i).some((q) => doors.has(q))) { if (!c.kept.length) return; }
      else { L.floors = L.floors.slice(0, i); if (lo.links) lo.links = []; break; }
    }
    apply(f, c, pinned);
    cut.add(f);
  }
  if (cut.size) seatLinks(L, cut);
  if (!ceilings) return;
  let R: Roofs | undefined;
  const roofs = () => (R ??= roofsOf(shell, L.floors.slice(gi).flatMap((f) => f.rooms.filter(solid))));
  for (let i = gi; i < L.floors.length; i++) lower(L, b, i, shell, generated, doors.get(L.floors[i]) ?? [], roofs);
}

export interface Around {
  geo?: Geo;
  services?: { heroes?: { get(id: string): unknown }; landmarks?: { get(id: string): unknown } };
}

export function contain(L: InteriorLayout, b: Building, ents: Entrance[], generated: boolean, skip: boolean, around: Around = {}) {
  if (skip || !(rebuilt(b.id) || savedStorey(b.id)) || fitSkips(b.id) || /stadium|arena|parking|canopy/.test(b.kind ?? '')) return;
  if (around.services?.heroes?.get(b.id) || around.services?.landmarks?.get(b.id)) return;
  if (L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'))) return;
  const saved = L.floors.map((f) => ({ f, was: { ...f }, rooms: f.rooms.map((r) => [r, r.polygon, r.furniture] as const) })), floors = L.floors;
  try { fitKeepingStoreys(containIn, L, b, ents, generated, shellOf(b, around.geo)); } catch (err) {
    console.warn(`[interiors] could not contain ${b.id}`, err);
    L.floors = floors;
    for (const { f, was, rooms } of saved) {
      Object.assign(f, was);
      for (const [r, polygon, furniture] of rooms) { r.polygon = polygon; if (furniture) r.furniture = furniture; }
    }
  }
}
