import type { Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorOpening, InteriorRoom } from '../api.ts';
import { Bay } from '../climb/hallentry-shape.ts';
import { breadth, grow, join, seams, split } from '../climb/stairway-shape.ts';
import { inPoly, overlaps, polyArea, rArea, rectOf, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Exit, PRoom, Plan } from '../plan.ts';
import { gap } from './inline-slide.ts';

export type Shape = Map<PRoom, Polygon>;

const FIXED = new Set<Kind>(['elevator', 'reserved', 'stands', 'theater', 'lecture', 'garage', 'ballroom']);
const FILLER = new Set<Kind>(['storage', 'mechanical', 'mailroom', 'laundry', 'locker']);
const LONGEST = 14, BAY = 2.6;

export const editable = (r: PRoom) => !r.src.verified && !r.src.home && !r.src.furniture?.length && !r.faces && !r.src.space?.stair && (r.src.space?.spanLevels ?? 1) <= 1 && r.src.kind !== 'stage' && r.src.kind !== 'pool' && r.kind !== 'reserved';
const square = (p: Polygon) => p.length === 1 && polyArea(p) > rArea(rectOf(p[0])) * 0.98;

function gives(r: PRoom, to: PRoom) {
  if (!editable(r) || FIXED.has(r.kind)) return false;
  return !r.src.tenant || r.src.tenant === to.src.tenant || (isCirculation(to.kind) && !to.src.tenant);
}
function usable(r: PRoom, left: Polygon) {
  const a = polyArea(left), b = breadth(left), was = breadth(r.poly);
  if (isCirculation(r.kind)) return b >= Math.min(was, 1.4) - 0.05 && a >= r.area * 0.6;
  if (r.kind === 'stairs') return b >= Math.min(was, 1.6) - 0.05 && a >= r.area * 0.6;
  const least = FILLER.has(r.kind) ? 1.5 : r.kind === 'restroom' || r.kind === 'bathroom' ? 1.7 : 2.1;
  return b >= Math.min(was, least) - 0.05 && a >= r.area * (FILLER.has(r.kind) ? 0.55 : 0.65) && a >= Math.min(r.area, 5);
}

function widen(P: Plan, r: PRoom, rects: Rect[], from: Shape = new Map()): Shape | null {
  const out: Shape = new Map(from), parts: Polygon[] = [out.get(r) ?? r.poly];
  for (const q of P.rooms) {
    if (q === r) continue;
    const now = out.get(q) ?? q.poly, box = rectOf(now[0]);
    if (!rects.some((c) => overlaps(c, box))) continue;
    const s = split(now, rects);
    if (!s) continue;
    if (!gives(q, r) || s.outside.length !== 1 || !usable(q, s.outside[0])) return null;
    if (q.src.tenant && q.src.tenant !== r.src.tenant && polyArea(s.outside[0]) < q.area * 0.85) return null;
    parts.push(...s.inside); out.set(q, s.outside[0]);
  }
  if (parts.length === 1) return null;
  const all = join(parts);
  if (!all) return null;
  out.set(r, all);
  return out;
}

export function shapes(P: Plan, x: Exit, at: XZ, n: XZ, half: number): Shape[] {
  const r = P.rooms[x.door.a], out: Shape[] = [];
  if (!editable(r) || Math.max(Math.abs(n[0]), Math.abs(n[1])) < 0.995) return out;
  const ax: XZ = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])];
  const B = new Bay(at, ax), [s0, t0] = B.st(x.door.at);
  const inside = (s: number, t: number) => inPoly(r.poly, ...B.pt(s, t));
  const dir = s0 < 0 ? 1 : -1;

  const back = t0 + 1.3;
  if ([-half, 0, half].every((s) => inside(s, back))) {
    const flat = flatten(P, r, B, half + 0.3, t0);
    if (flat) out.push(new Map([[r, flat]]));
  }

  const probe = t0 + 0.4;
  let edge = s0;
  while (Math.abs(edge - s0) < 6 && inside(edge + dir * 0.05, probe)) edge += dir * 0.05;
  const near = P.walls.filter((w) => (w.left === r.i || w.right === r.i) && Math.abs(w.dx * ax[0] + w.dz * ax[1]) > 0.99).map((w) => B.st(w.a)[0]);
  edge = near.reduce((m, v) => (Math.abs(v - edge) < Math.abs(m - edge) ? v : m), edge);
  if (Math.abs(edge - s0) > 6) return out;
  const to = dir * half;
  if ((to - edge) * dir <= 0.02) return out;
  const span = (a: number, b: number, c: number, d: number) => B.rect(Math.min(a, b), Math.max(a, b), c, d);

  let run = probe;
  while (run < t0 + 40 && inside(edge - dir * 0.1, run) && !inside(edge + dir * 0.1, run)) run += 0.1;
  const ends = r.poly[0].map((v) => B.st(v)).filter(([s, t]) => Math.abs(s - edge) < 0.05 && t > probe).map(([, t]) => t);
  if (ends.length) run = ends.reduce((m, v) => (Math.abs(v - run) < Math.abs(m - run) ? v : m), run);

  const front = t0 - 1;
  if (run - t0 <= LONGEST) {
    const whole = [span(edge - dir * 0.05, to, front, run)];
    const moved = widen(P, r, whole), by = (to - edge) * dir;
    if (moved) {
      const slid = shift(P, r, B, dir, by, moved, t0, run);
      if (slid) out.push(slid);
      out.push(moved);
    }
    const pushed = push(P, r, B, dir, edge, by, t0, run);
    if (pushed) out.push(pushed);
  }
  if (run - t0 > BAY + 1) {
    const bay = widen(P, r, [span(edge - dir * 0.05, to, front, t0 + BAY)]);
    if (bay) out.push(bay);
  }
  return out;
}

function flatten(P: Plan, r: PRoom, B: Bay, half: number, t0: number): Polygon | null {
  const front = (s: number) => { for (let t = t0 - 1.5; t < t0 + 1.3; t += 0.05) if (inPoly(r.poly, ...B.pt(s, t))) return t; return Infinity; };
  const ts = [-half, -half / 2, 0, half / 2, half].map(front), lo = Math.min(...ts), hi = Math.max(...ts);
  if (!Number.isFinite(hi) || hi - lo < 0.08 || hi - lo > 1.2) return null;
  const level = r.poly[0].map((v) => B.st(v)[1]).reduce((m, v) => (Math.abs(v - hi) < Math.abs(m - hi) ? v : m), hi);
  const box = grow(r.box, 1), [a, b, c] = B.box(box);
  const cut = B.rect(a, b, c, level);
  if (P.rooms.some((q) => q !== r && overlaps(cut, q.box) && split(q.poly, [cut]))) return null;
  const s = split(r.poly, [cut]);
  return s && s.outside.length === 1 && polyArea(s.outside[0]) > r.area * 0.85 ? s.outside[0] : null;
}

function push(P: Plan, r: PRoom, B: Bay, dir: number, edge: number, by: number, t0: number, run: number): Shape | null {
  const q = P.rooms[P.roomAt(...B.pt(edge + dir * 0.3, (t0 + run) / 2))];
  if (!q || q === r || !gives(q, r) || !square(q.poly) || q.area > 30 || q.src.tenant) return null;
  const [a, b, c, d] = B.box(q.box), near = dir > 0 ? a : b, far = dir > 0 ? b : a;
  if (Math.abs(near - edge) > 0.1 || d > run + 0.1 || c < t0 - 1) return null;
  const span = (u: number, v: number) => B.rect(Math.min(u, v), Math.max(u, v), c, d);
  const o = P.rooms[P.roomAt(...B.pt(far + dir * 0.3, (c + d) / 2))];
  if (!o || o === r || o === q || !gives(o, q) || o.kind === 'stairs' || isCirculation(o.kind) || (o.src.tenant && o.src.tenant !== q.src.tenant)) return null;
  const more = split(o.poly, [span(far, far + dir * by)]), less = split(q.poly, [span(near, near + dir * by)]);
  if (!more || !less || more.outside.length !== 1 || more.inside.length !== 1 || less.outside.length !== 1 || less.inside.length !== 1) return null;
  if (polyArea(more.inside[0]) < by * (d - c) * 0.95 || !usable(o, more.outside[0])) return null;
  const hall = join([r.poly, less.inside[0]]), moved = join([less.outside[0], more.inside[0]]);
  return hall && moved ? new Map([[r, hall], [q, moved], [o, more.outside[0]]]) : null;
}

function shift(P: Plan, r: PRoom, B: Bay, dir: number, by: number, moved: Shape, t0: number, run: number): Shape | null {
  if (!square(r.poly)) return null;
  const [a, b] = B.box(r.box), width = b - a;
  if (width > 4.5) return null;
  const far = dir > 0 ? a : b, cut = B.rect(Math.min(far, far + dir * by), Math.max(far, far + dir * by), t0 - 1, run + 1);
  const beyond = P.roomAt(...B.pt(far - dir * 0.3, (t0 + run) / 2)), q = P.rooms[beyond];
  if (!q || moved.has(q) || !gives(q, r) || q.kind === 'stairs') return null;
  const s = split(moved.get(r)!, [cut]);
  if (!s || s.outside.length !== 1 || s.inside.length !== 1) return null;
  const [c, d] = B.box(rectOf(s.inside[0][0]));
  if (d - c > by + 0.05) return null;
  const grown = join([q.poly, s.inside[0]]);
  if (!grown || breadth(grown) < breadth(q.poly) - 0.05) return null;
  const out = new Map(moved);
  out.set(r, s.outside[0]); out.set(q, grown);
  return out;
}

const mm = (v: number) => Math.round(v * 1000) / 1000;
const world = (F: Frame2, p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [mm(w[0]), mm(w[1])]; };

export function apply(P: Plan, f: InteriorFloor, shape: Shape, x: Exit, exit: XZ, width: number): boolean {
  const F = P.frame, byId = new Map([...shape].map(([r, p]) => [r.src.id, p]));
  if ([...byId.keys()].some((id) => !f.rooms.some((r) => r.id === id))) return false;
  const ids = new Map(P.rooms.map((r) => [r.src.id, r]));
  const now = (r: PRoom) => shape.get(r) ?? r.poly;
  const openings: InteriorOpening[] = [];
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`), known = new Set<string>();
  const carry = (a: PRoom, b: PRoom, at: XZ, w: number): { at: XZ; w: number } | null => {
    const list = seams(now(a), now(b), 0.2).filter((s) => s.len >= 1.1);
    let best: { at: XZ; w: number; d: number } | undefined;
    for (const s of list) {
      const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[1] - s.a[1]) / s.len, wide = Math.min(w, s.len - 0.24), m = Math.min(s.len / 2, wide / 2 + 0.12);
      const t = Math.min(s.len - m, Math.max(m, (at[0] - s.a[0]) * ux + (at[1] - s.a[1]) * uz)), p: XZ = [s.a[0] + ux * t, s.a[1] + uz * t], d = gap(p, at);
      if (!best || d < best.d) best = { at: p, w: wide, d };
    }
    return best ?? null;
  };
  let placed = false;
  for (const o of f.openings ?? []) {
    if (!o?.at) { openings.push(o); continue; }
    const at = F.toLocal(o.at[0], o.at[1]);
    if (o.kind === 'exit') {
      if (!placed && gap(at, x.door.at) < 2.5) { placed = true; openings.push({ ...o, at: world(F, exit), width: mm(width) }); continue; }
      openings.push(o); continue;
    }
    if (o.kind === 'window') { openings.push(o); continue; }
    const d = P.doors.filter((q) => q.b >= 0 && gap(q.at, at) < 1.6).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
    const [a, b] = o.between?.length === 2 ? o.between.map((id) => ids.get(id)) : d ? [P.rooms[d.a], P.rooms[d.b]] : [];
    if (!a || !b || (!shape.has(a) && !shape.has(b))) { openings.push(o); continue; }
    known.add(pair(a.src.id, b.src.id));
    const c = carry(a, b, at, o.width || 1.2);
    if (c) openings.push({ ...o, at: world(F, c.at), width: mm(c.w), between: [a.src.id, b.src.id] });
  }
  for (const d of P.doors) {
    if (d.b < 0) continue;
    const a = P.rooms[d.a], b = P.rooms[d.b], k = pair(a.src.id, b.src.id);
    if ((!shape.has(a) && !shape.has(b)) || known.has(k)) continue;
    known.add(k);
    if (isCirculation(a.kind) && isCirculation(b.kind) && a.kind === b.kind && d.kind === 'open') continue;
    const c = carry(a, b, d.at, d.w);
    if (c) openings.push({ at: world(F, c.at), yaw: mm(yawFromDir(d.n[0], d.n[1]) + F.angle), width: mm(c.w), kind: d.kind, between: [a.src.id, b.src.id], ...(d.kind === 'open' ? { height: d.h } : {}) });
  }
  if (!placed) openings.push({ at: world(F, exit), yaw: mm(yawFromDir(-x.door.n[0], -x.door.n[1]) + F.angle), width: mm(width), kind: 'exit' });
  f.rooms = f.rooms.map((r): InteriorRoom => { const p = byId.get(r.id); return p ? { ...r, polygon: p.map((g) => g.map((v) => world(F, v))) } : r; });
  f.openings = openings;
  return true;
}
