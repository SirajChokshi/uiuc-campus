
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Grid, area, clamp, cleanPoly, edgeDist, inPoly, inRect, inset, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, segDist, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';
import { entryFloor, groundFloor, isBackstage } from '../plan.ts';
import { coverOf, type Cover, type Outside } from './overhang-shells.ts';

const HEAD = 2;
const LEAST = 6, REMAIN = 0.4;
const REMAIN_MODEL = 0.55;
const FAR = 11;
const AIRY = /stadium|arena|parking|canopy|auto_shop|skybridge/;
const SHELTERED = /parking|garage|carport|service_bay|car_wash|wash_(bay|tunnel)|loading/;
const OWNED = new Set(['osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);

export interface OverhangOpts { generated: boolean; homes?: boolean; grade?: Map<number, number> }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const cm = (v: number) => Math.round(v * 100) / 100;
const solid = (r: InteriorRoom) => r.kind !== 'void';

export const trimmable = (L: InteriorLayout, b: Building) => !OWNED.has(b.id) && L.provenance?.status !== 'fixture' && L.provenance?.status !== 'verified'
  && !AIRY.test(`${b.kind} ${L.kind ?? ''}`) && !L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'));

export async function clearOverhangs(ctx: Outside, b: Building, L: InteriorLayout, ents: Entrance[], o: OverhangOpts) {
  try {
    if (o.homes) return;
    const cover = await coverOf(ctx, b);
    if (cover) trimLayout(L, b, ents, cover, o);
  } catch (err) { console.warn(`[interiors] could not clear overhangs in ${b.id}`, err); }
}

export function trimLayout(L: InteriorLayout, b: Building, ents: Entrance[], cover: Cover, o: OverhangOpts) {
  if (o.homes || !trimmable(L, b)) return;
  const g = groundFloor(L), gi = L.floors.indexOf(g), sunk = o.grade?.get(g.level) ?? 0;
  if (g.basement || g.level < 0 || g.under?.length || sunk < -1) return;
  const doors = new Map(ents.map((e) => [e, o.generated ? g : entryFloor(L, ents, e, b.entrances)]));
  for (let i = gi; i < L.floors.length; i++) {
    const f = L.floors[i], y = i === gi ? Math.max(0, sunk) : f.y;
    const rects = cover.regions.filter((q) => q.top - y >= (i === gi ? HEAD : HEAD + 0.5)).flatMap((q) => q.rects);
    if (!rects.length) break;
    const mine = ents.filter((e) => doors.get(e) === f);
    const was = { rooms: f.rooms, openings: f.openings, outline: f.outline, links: f.links }, below = L.floors[i - 1]?.links;
    if (!trimFloor(L, i, cover.frame, rects, mine, cover.modelled ? REMAIN_MODEL : REMAIN)) continue;
    if (!o.generated && ents.some((e) => entryFloor(L, ents, e, b.entrances) !== doors.get(e))) {
      Object.assign(f, was);
      if (L.floors[i - 1]) L.floors[i - 1].links = below;
    }
  }
}

interface Cell { r: InteriorRoom; p: Polygon; box: Rect; k: Kind; a: number; cut?: boolean }

function minus(p: Polygon, rects: Rect[]): Polygon[] | null {
  const box = rectOf(p[0]), near = rects.filter((q) => overlaps(q, box));
  if (!near.length) return null;
  const P = new Partition(p, near.flatMap((q) => [q.x0, q.x1]), near.flatMap((q) => [q.z0, q.z1]));
  let lost = 0;
  const lab = P.pieces.map((c) => { if (!near.some((q) => inRect(q, c.cx, c.cz))) return 0; lost += c.area; return -1; });
  if (lost < 1) return null;
  return (P.merge(lab).get(0) ?? []).map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q);
}

function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.25, Math.sqrt(rArea(box) / 3000)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function closed(g: Grid, m: Uint8Array) {
  const out = m.slice();
  for (let k = g.w; k < g.n - g.w; k++) if (!m[k] && ((m[k - 1] && m[k + 1]) || (m[k - g.w] && m[k + g.w]))) out[k] = 1;
  return out;
}

function bodies(g: Grid, on: Uint8Array) {
  const id = new Int32Array(g.n).fill(-1), size: number[] = [], q: number[] = [];
  for (let s = 0; s < g.n; s++) {
    if (!on[s] || id[s] >= 0) continue;
    const n = size.push(0) - 1;
    id[s] = n; q.push(s);
    while (q.length) {
      const k = q.pop()!;
      size[n]++;
      for (const m of [k - 1, k + 1, k - g.w, k + g.w]) if (on[m] && id[m] < 0) { id[m] = n; q.push(m); }
    }
  }
  return { id, size };
}

function pathOver(g: Grid, was: Uint8Array, from: number[], to: (k: number) => boolean): XZ[] {
  const prev = new Int32Array(g.n).fill(-1), q = from.slice();
  for (const k of q) prev[k] = k;
  for (let h = 0; h < q.length; h++) for (const m of [q[h] - 1, q[h] + 1, q[h] - g.w, q[h] + g.w]) {
    if (!was[m] || prev[m] >= 0) continue;
    prev[m] = q[h];
    if (!to(m)) { q.push(m); continue; }
    const out: XZ[] = [];
    for (let k = m; ; k = prev[k]) { out.push([g.cx(k), g.cz(k)]); if (prev[k] === k) return out; }
  }
  return [];
}
function along(path: XZ[]): Rect[] {
  const out: Rect[] = [];
  for (let i = 0; i < path.length - 1;) {
    let j = i + 1;
    while (j + 1 < path.length && (path[j + 1][0] === path[i][0] || path[j + 1][1] === path[i][1])) j++;
    out.push(inset(rectOf([path[i], path[j]]), -1.4));
    i = j;
  }
  return out;
}

function less(rects: Rect[], h: Rect): Rect[] {
  return rects.flatMap((q) => {
    if (!overlaps(q, h)) return [q];
    const x0 = Math.max(q.x0, h.x0), x1 = Math.min(q.x1, h.x1);
    return [{ ...q, z1: h.z0 }, { ...q, z0: h.z1 }, { x0: q.x0, x1: x0, z0: Math.max(q.z0, h.z0), z1: Math.min(q.z1, h.z1) }, { x0: x1, x1: q.x1, z0: Math.max(q.z0, h.z0), z1: Math.min(q.z1, h.z1) }].filter((s) => rw(s) > 0.05 && rd(s) > 0.05);
  });
}

function trimFloor(L: InteriorLayout, i: number, F: Frame2, given: Rect[], doors: Entrance[], remain: number) {
  const f = L.floors[i], loc = (p: XZ) => F.toLocal(p[0], p[1]), world = (p: XZ): XZ => { const w = F.toWorld(p[0], p[1]); return [cm(w[0]), cm(w[1])]; };
  const cells: Cell[] = f.rooms.filter(solid).map((r) => { const p = F.polyToLocal(cleanPoly(r.polygon, 0.01)!); return { r, p, box: rectOf(p[0]), k: normKind(r.kind, L.kind), a: polyArea(p) }; });
  if (!cells.length) return false;
  const box = rectOf(cells.flatMap((c) => c.p[0])), g = new Grid(box, clamp(Math.sqrt(rArea(box) / 40000), 0.4, 1), 2), ca = g.cell * g.cell;
  const was = new Uint8Array(g.n), cut = new Uint8Array(g.n);
  for (const c of cells) g.fill(c.p, (k) => (was[k] = 1));
  for (const q of given) g.fill(rPoly(q), (k) => (cut[k] = 1));
  let all = 0, hit = 0;
  const held = new Set(cells.filter((c) => SHELTERED.test(c.r.kind) || c.k === 'garage'));
  for (const c of held) g.fill(c.p, (k) => (cut[k] = 0));
  for (let k = 0; k < g.n; k++) { all += was[k]; hit += was[k] & cut[k]; }
  if (hit * ca < Math.max(LEAST, all * ca * 0.005) || hit > all * (1 - remain)) return false;

  let rects = snapped(given, cells);
  const spare = (list: Rect[]) => { for (const r of list) rects = less(rects, r); };

  const whole = closed(g, was), before = bodies(g, whole), front = doors.filter((e) => !e.kind || e.kind === 'storefront');
  let { kept, gone } = carve(cells, rects, f, F, held);
  if (!gone.length && !kept.some((c) => c.cut)) return false;
  const mask = () => { const on = new Uint8Array(g.n); for (const c of kept) g.fill(c.p, (k) => (on[k] = 1)); return closed(g, on); };
  const ways: Rect[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const on = mask(), now = bodies(g, on), main = new Map<number, number>(), first = new Map<number, number>();
    for (let k = 0; k < g.n; k++) {
      const n = now.id[k];
      if (n < 0 || first.has(n) || before.id[k] < 0) continue;
      first.set(n, k);
      const m = main.get(before.id[k]);
      if (m === undefined || now.size[n] > now.size[m]) main.set(before.id[k], n);
    }
    const strips: Rect[] = [];
    for (const [n, k] of first) {
      const m = main.get(before.id[k])!;
      if (m === n || now.size[n] * ca < 20) continue;
      const from: number[] = [];
      for (let c = k; c < g.n; c++) if (now.id[c] === n) from.push(c);
      strips.push(...along(pathOver(g, whole, from, (c) => now.id[c] === m)));
      if (strips.length) break;
    }
    if (!strips.length) for (const e of front) {
      const p = loc(e.at);
      if (kept.some((c) => off(c.p, p) <= FAR) || cells.every((c) => off(c.p, p) > 4)) continue;
      const from: number[] = [];
      g.forRect({ x0: p[0] - 2, z0: p[1] - 2, x1: p[0] + 2, z1: p[1] + 2 }, (k) => { if (whole[k]) from.push(k); });
      strips.push(...along(pathOver(g, whole, from, (c) => !!on[c])));
      if (strips.length) break;
    }
    if (!strips.length) break;
    ways.push(...strips);
    spare(strips);
    ({ kept, gone } = carve(cells, rects, f, F, held, ways));
  }
  if (!gone.length && !kept.some((c) => c.cut)) return false;
  if (kept.reduce((s, c) => s + c.a, 0) < all * ca * (remain - 0.1)) return false;
  const cutAt = ([x, z]: XZ, pad = 0) => rects.some((q) => inRect(q, x, z, pad));
  rehome(gone, kept, L);

  const dead = new Set(gone.map((c) => c.r.id)), byId = new Map(kept.map((c) => [c.r.id, c]));
  const beside = (p: XZ, d: number) => kept.filter((c) => inRect(c.box, p[0], p[1], d) && off(c.p, p) <= d);
  const touched = (p: XZ) => cutAt(p, 0.3) || gone.some((c) => inRect(c.box, p[0], p[1], 0.5) && off(c.p, p) < 0.5);
  const openings: InteriorOpening[] = [], moved: XZ[] = [];
  const place = (from: XZ, out: XZ, width: number, base?: InteriorOpening) => {
    if (moved.some((m) => gap(m, from) < 3)) return;
    const s = seat(kept, from, out);
    if (!s) return;
    moved.push(from);
    openings.push({ ...(base?.height ? { height: base.height } : {}), kind: 'exit', at: world(s.at), yaw: Math.round((yawFromDir(s.n[0], s.n[1]) + F.angle) * 1000) / 1000, width: clamp(width || 1.8, 1.4, 3) });
  };
  const outOf = (yaw: number): XZ => yawForward((Number(yaw) || 0) - F.angle);
  for (const o of f.openings) {
    const p = loc(o.at);
    if (o.kind === 'exit') {
      if (!touched(p)) { openings.push(o); continue; }
      const e = doors.filter((d) => gap(d.at, o.at) < 15).sort((m, n) => gap(m.at, o.at) - gap(n.at, o.at))[0] ?? o;
      place(loc(e.at), outOf(e.yaw), o.width, o);
      continue;
    }
    if (o.between?.some((id) => dead.has(id))) continue;
    if (o.kind === 'window') { if (!cutAt(p, -0.2)) openings.push(o); continue; }
    if (touched(p)) {
      const pair = o.between?.map((id) => byId.get(id)).filter((c): c is Cell => !!c);
      if ((pair?.length === 2 ? pair.filter((c) => off(c.p, p) < 0.6) : beside(p, 0.6)).length < 2) continue;
    }
    openings.push(o);
  }
  for (const e of front) {
    const p = loc(e.at);
    if (openings.some((o) => o.kind === 'exit' && gap(loc(o.at), p) < 8)) continue;
    const host = cells.filter((c) => off(c.p, p) < 6).sort((m, n) => off(m.p, p) - off(n.p, p))[0];
    if (!host || kept.some((c) => c.r.id === host.r.id && (!c.cut || off(c.p, p) < off(host.p, p) + 1))) continue;
    place(p, outOf(e.yaw), e.width ?? 1.8);
  }

  f.rooms = [...kept.map((c) => c.r), ...f.rooms.filter((r) => !solid(r))];
  f.openings = openings;
  const rim = f.outline && minus(F.polyToLocal(f.outline), rects);
  if (rim?.length === 1) f.outline = F.polyToWorld(rim[0]);
  relink(L.floors[i - 1], L.floors[i - 1], cutAt, loc, world, kept);
  relink(f, L.floors[i + 1], cutAt, loc, world, kept);
  return true;
}

function snapped(rects: Rect[], cells: Cell[]): Rect[] {
  const axis = (ax: 0 | 1) => {
    const w = new Map<number, number>();
    for (const c of cells) c.p[0].forEach((a, i, r) => {
      const b = r[(i + 1) % r.length], len = Math.abs(a[1 - ax] - b[1 - ax]);
      if (Math.abs(a[ax] - b[ax]) < 0.1 && len > 1.5) { const v = Math.round(a[ax] * 100) / 100; w.set(v, (w.get(v) ?? 0) + len); }
    });
    const list = [...w];
    return (v: number) => { let best = v, bs = 0; for (const [c, len] of list) { const d = Math.abs(c - v), sc = Math.min(len, 20) / (0.3 + d); if (d <= 0.55 && sc > bs) { bs = sc; best = c; } } return best; };
  };
  const X = axis(0), Z = axis(1);
  return rects.map((q) => ({ x0: X(q.x0), z0: Z(q.z0), x1: X(q.x1), z1: Z(q.z1) })).filter((q) => rw(q) > 0.05 && rd(q) > 0.05);
}

function carve(cells: Cell[], rects: Rect[], f: InteriorFloor, F: Frame2, held: Set<Cell>, ways: Rect[] = []) {
  const kept: Cell[] = [], gone: Cell[] = [], ids = new Set(f.rooms.map((r) => r.id));
  for (const c of cells) {
    const left = held.has(c) ? null : minus(c.p, rects);
    if (!left) { kept.push({ ...c }); continue; }
    const way = isCirculation(c.k), core = c.k === 'stairs' || c.k === 'elevator';
    const good = left.filter((p, n) => {
      const a = polyArea(p), w = breadth(p), box = rectOf(p[0]);
      if (a >= 1 && ways.some((q) => overlaps(q, box) && (inPoly(p, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2) || p[0].some(([x, z]) => inRect(q, x, z, -0.6))))) return true;
      if (a < (way ? 3 : 6) || w < (way ? 1.1 : core ? 1.8 : 1.5)) return false;
      return n === 0 ? a > c.a * 0.3 || a > 30 || way : a >= 12 && w >= 2;
    });
    if (!good.length) { gone.push(c); continue; }
    good.forEach((p, n) => {
      let id = c.r.id;
      if (n) { id = `${c.r.id}-${n}`; while (ids.has(id)) id += '_'; ids.add(id); }
      const r: InteriorRoom = { ...c.r, id, polygon: F.polyToWorld(p).map((ring) => ring.map(([x, z]): XZ => [cm(x), cm(z)])) };
      if (r.furniture) r.furniture = n ? undefined : r.furniture.filter((t) => t?.at && inPoly(p, ...F.toLocal(t.at[0], t.at[1])));
      kept.push({ r, p, box: rectOf(p[0]), k: c.k, a: polyArea(p), cut: true });
    });
  }
  return { kept, gone };
}

function rehome(gone: Cell[], kept: Cell[], L: InteriorLayout) {
  const worth = (c: Cell) => (c.r.tenant || c.r.verified || c.r.space || c.r.use) && !isCirculation(c.k) && !isBackstage(c.k);
  const plain = (c: Cell) => !c.r.tenant && !c.r.verified && !c.r.space && !c.r.name && !c.r.use && !c.r.unit && !c.r.furniture && !isCirculation(c.k) && !isBackstage(c.k);
  for (const c of gone.filter(worth)) {
    if (c.r.tenant && kept.some((q) => q.r.tenant === c.r.tenant)) continue;
    const mid: XZ = [(c.box.x0 + c.box.x1) / 2, (c.box.z0 + c.box.z1) / 2];
    const cost = (q: Cell) => off(q.p, mid) + Math.abs(Math.log(q.a / Math.max(8, c.a))) * 15 + (q.k === c.k ? -8 : 0);
    const to = kept.filter((q) => plain(q) && q.a > c.a * 0.4 && q.a < c.a * 3 + 10).sort((m, n) => cost(m) - cost(n))[0];
    if (!to) continue;
    to.r = { ...c.r, id: to.r.id, polygon: to.r.polygon, furniture: undefined };
    to.k = normKind(to.r.kind, L.kind);
  }
}

function seat(kept: Cell[], from: XZ, out: XZ): { at: XZ; n: XZ } | null {
  let best: { at: XZ; n: XZ } | null = null, bs = Infinity;
  for (const c of kept) {
    if (!inRect(c.box, from[0], from[1], 25) || c.a < 5) continue;
    const bias = isCirculation(c.k) ? -4 : isBackstage(c.k) || c.k === 'bedroom' || c.k === 'dorm' ? 12 : c.a > 60 ? -1 : 1;
    c.p.forEach((ring, ri) => {
      const s = (area(ring) > 0 ? 1 : -1) * (ri ? -1 : 1);
      ring.forEach((a, j) => {
        const b = ring[(j + 1) % ring.length], len = gap(a, b);
        if (len < 1.6) return;
        const n: XZ = [((b[1] - a[1]) / len) * s, (-(b[0] - a[0]) / len) * s], t = clamp(segDist(from[0], from[1], a, b).t * len, 0.8, len - 0.8) / len;
        const at: XZ = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d = gap(at, from);
        const score = d + bias + (1 - (n[0] * out[0] + n[1] * out[1])) * 3 + Math.max(0, d - 8) * 3;
        if (score >= bs || d > 25) return;
        const o: XZ = [at[0] + n[0] * 0.4, at[1] + n[1] * 0.4];
        if (kept.some((q) => q !== c && inRect(q.box, o[0], o[1]) && inPoly(q.p, o[0], o[1]))) return;
        if (!inPoly(c.p, at[0] - n[0] * 1.2, at[1] - n[1] * 1.2)) return;
        bs = score; best = { at, n };
      });
    });
  }
  return best;
}

function relink(owner: InteriorFloor | undefined, other: InteriorFloor | undefined, cutAt: (p: XZ) => boolean, loc: (p: XZ) => XZ, world: (p: XZ) => XZ, kept: Cell[]) {
  if (!owner?.links?.length || !other) return;
  const inside = (p: XZ) => kept.some((c) => inRect(c.box, p[0], p[1]) && inPoly(c.p, p[0], p[1]));
  if (!owner.links.some((l) => cutAt(loc(l.at)) && !inside(loc(l.at)))) return;
  const there = other.rooms.filter(solid).map((r) => ({ p: r.polygon, b: rectOf(r.polygon[0]) }));
  const shared = (w: XZ) => there.some((q) => inRect(q.b, w[0], w[1]) && inPoly(q.p, w[0], w[1]));
  const stay = owner.links.filter((l) => !cutAt(loc(l.at)) || inside(loc(l.at)));
  const next = stay.slice();
  for (const l of owner.links) {
    if (stay.includes(l)) continue;
    if (stay.some((q) => gap(q.at, l.at) < 20)) continue;
    const p = loc(l.at);
    let best: XZ | null = null, bd = 30;
    for (const c of kept) {
      if (!inRect(c.box, p[0], p[1], bd)) continue;
      const bonus = c.k === 'stairs' ? -10 : isCirculation(c.k) ? -5 : isBackstage(c.k) ? 10 : 0;
      for (let x = c.box.x0 + 1; x < c.box.x1 - 0.9; x += 1) for (let z = c.box.z0 + 1; z < c.box.z1 - 0.9; z += 1) {
        const d = gap(p, [x, z]) + bonus;
        if (d < bd && inPoly(c.p, x, z) && edgeDist(c.p, x, z) > 0.9 && shared(world([x, z]))) { bd = d; best = world([x, z]); }
      }
    }
    if (best) next.push({ ...l, at: best });
  }
  owner.links = next;
}
