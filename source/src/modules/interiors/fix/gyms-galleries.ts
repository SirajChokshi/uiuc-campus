import type { Building, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { clamp, cleanPoly, inPoly, overlaps, polyArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { normKind, type Kind } from '../kinds.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';
import { sportOf } from '../sport.ts';

export interface Deck { room: number; a: XZ; dx: number; dz: number; len: number; n: XZ; depth: number; y: number;   ends: [boolean, boolean];   trim: [number, number]; seats: boolean; body: number; rail: number }
export interface Edge { wall: Wall; t0: number; t1: number; n: XZ; room: number }
export interface Well { b: Building; hall: InteriorRoom; kind: Kind; poly: Polygon; box: Rect; drop: number; top: number; edges: Edge[]; from: number; windows: boolean }
export interface Galleries { decks: Deck[]; wells: Well[] }

const kept = new WeakMap<Plan, Galleries>();
const opened = new WeakSet<Cut>();
export const isEdge = (c: Cut) => opened.has(c);
export const galleriesOf = (plan: Plan): Galleries | undefined => kept.get(plan);

const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`;
const hollow = (r: InteriorRoom) => r.kind === 'void' && !!r.polygon?.[0] && /open (to|above|over)|volume/i.test(said(r)) && !/open[ -]air|outdoor|courtyard|roof/i.test(said(r));
const isHall = (r: InteriorRoom, k: Kind) => (k === 'gym' || sportOf(r, k) === 'pool') && !r.unit && !['track', 'racquetball', 'squash'].includes(sportOf(r, k) ?? '') && polyArea(r.polygon) >= 300;
const isGallery = (r: InteriorRoom, k: Kind) => !r.unit && (k === 'stands' || sportOf(r, k) === 'track' || (['concourse', 'corridor', 'lounge', 'lobby'].includes(k) && /balcon|galler|mezzanine|viewing|overlook|observ/i.test(said(r))));

function samples(p: Polygon, n = 8): XZ[] {
  const b = rectOf(p[0]), out: XZ[] = [];
  for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) { const x = b.x0 + ((u + 0.5) / n) * rw(b), z = b.z0 + ((v + 0.5) / n) * rd(b); if (inPoly(p, x, z)) out.push([x, z]); }
  return out;
}
const share = (pts: XZ[], list: Polygon[]) => (pts.length && list.length ? pts.filter(([x, z]) => list.some((p) => inPoly(p, x, z))).length / pts.length : 0);
const local = (plan: Plan, p: Polygon) => cleanPoly(plan.frame.polyToLocal(p));
const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const cutOf = (d: Door): Cut | undefined => d.wall.cuts.find((c) => c.kind === 'window' && Math.abs((c.t0 + c.t1) / 2 - along(d.wall, d.at)) < 0.05);
const outer = (w: Wall) => w.left < 0 || w.right < 0;
const into = (w: Wall, i: number): XZ => (w.left === i ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const on = (w: Wall, t: number, n: XZ, s: number): XZ => [w.a[0] + w.dx * t + n[0] * s, w.a[1] + w.dz * t + n[1] * s];

function runs(w: Wall, test: (t: number) => boolean, least: number): [number, number][] {
  const n = Math.max(1, Math.round(w.len / 0.5)), step = w.len / n, out: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= n; i++) {
    const hit = i < n && test((i + 0.5) * step);
    if (hit && from < 0) from = i;
    if (!hit && from >= 0) { if ((i - from) * step >= least) out.push([from * step, i === n ? w.len : i * step]); from = -1; }
  }
  return out;
}

function glaze(r: PRoom, y0: number, y1: number, only?: (w: Wall) => boolean) {
  for (const d of r.windows) {
    const c = cutOf(d);
    if (!c || !outer(d.wall) || (only && !only(d.wall))) continue;
    c.y0 = y0; c.y1 = y1; d.h = y1 - y0;
  }
}

function decksBelow(plan: Plan, L: InteriorLayout, r: PRoom, out: Deck[]) {
  const f = plan.floor, up = L.floors[plan.index + 1];
  const kind = (q: InteriorRoom) => normKind(q.kind, L.kind);
  const asked = r.src.spaceOf ? undefined : r.src.space?.features?.find((q) => /^(balcony|mezzanine|gallery)$/.test(q.feature));
  let y = 0, over: { p: Polygon; seats: boolean }[] = [], air: Polygon[] = [];
  if (up && !up.basement && up.y - f.y >= 2.6) {
    const box = rectOf(r.src.polygon[0]), near = up.rooms.filter((q) => q.polygon?.[0] && overlaps(rectOf(q.polygon[0]), box));
    const voids = near.filter(hollow);
    if (share(samples(r.src.polygon), voids.map((q) => q.polygon)) >= 0.35) {
      for (const q of near) if (q.kind !== 'void' && isGallery(q, kind(q))) { const p = local(plan, q.polygon); if (p) over.push({ p, seats: kind(q) === 'stands' }); }
      air = voids.map((q) => local(plan, q.polygon)).filter((p): p is Polygon => !!p);
      if (over.length) y = up.y - f.y;
    }
  }
  if (!over.length) {
    if (!asked || r.h < 6) return;
    y = clamp(asked.size?.[2] ?? 3.4, 3, r.h - 3); over = []; air = [];
  }
  y = Math.max(y, 3);
  const b = over.length ? r.box : r.inner, S = Math.min(rw(b), rd(b));
  if (S < 12) return;
  const most = Math.min(4, S * 0.2);
  const sides: { a: XZ; d: XZ; n: XZ; len: number }[] = [
    { a: [b.x0, b.z0], d: [1, 0], n: [0, 1], len: rw(b) }, { a: [b.x1, b.z0], d: [0, 1], n: [-1, 0], len: rd(b) },
    { a: [b.x1, b.z1], d: [-1, 0], n: [0, -1], len: rw(b) }, { a: [b.x0, b.z1], d: [0, -1], n: [1, 0], len: rd(b) },
  ];
  const open = air.length ? rectOf(air.flatMap((p) => p[0])) : b;
  const gaps = [open.z0 - b.z0, b.x1 - open.x1, b.z1 - open.z1, open.x0 - b.x0];
  const found = sides.map((s, i) => {
    if (!over.length) return { depth: clamp(asked?.size?.[1] ?? 2.5, 1.8, most), seats: false };
    if (gaps[i] < 1.2 || gaps[i] > S * 0.3) return null;
    let hits = 0, seats = false;
    for (let k = 0; k < 10; k++) {
      const t = ((k + 0.5) / 10) * s.len, q = gaps[i] - 0.6, x = s.a[0] + s.d[0] * t + s.n[0] * q, z = s.a[1] + s.d[1] * t + s.n[1] * q;
      const g = over.find((o) => inPoly(o.p, x, z));
      if (g) { hits++; seats ||= g.seats; }
    }
    return hits >= 4 ? { depth: Math.min(gaps[i], most), seats } : null;
  });
  if (!found.some(Boolean)) return;
  if (over.length && r.h < y + 2.4) r.h = Math.min(20, y + clamp(up.height || 3, 3, 6));
  const body = asked?.color ?? 0xd8d4cc, rail = 0x2c3036;
  sides.forEach((s, i) => {
    const g = found[i];
    if (!g) return;
    const prev = found[(i + 3) % 4], next = found[(i + 1) % 4];
    const through = i % 2 === 0;
    const t0 = !through && prev ? prev.depth : 0, t1 = s.len - (!through && next ? next.depth : 0);
    out.push({ room: r.i, a: [s.a[0] + s.d[0] * t0, s.a[1] + s.d[1] * t0], dx: s.d[0], dz: s.d[1], len: t1 - t0, n: s.n, depth: g.depth, y,
      ends: [!prev, !next], trim: [through && prev ? prev.depth : 0, through && next ? next.depth : 0], seats: g.seats, body, rail });
  });
  const head = r.h - clamp(r.h * 0.1, 0.35, 1.4) - 0.3, sill = y + 0.9;
  if (head - sill >= 1.2) glaze(r, sill, Math.min(head, sill + 4.5));
  else if (r.h - y > 2.2) glaze(r, y + 0.7, r.h - 0.4);
}

function wellsAbove(plan: Plan, L: InteriorLayout, b: Building, out: Well[]) {
  const f = plan.floor, i = plan.index, down = L.floors[i - 1];
  if (!down || down.basement || f.y - down.y < 2.6) return;
  const kind = (q: InteriorRoom) => normKind(q.kind, L.kind);
  const voids = f.rooms.filter(hollow);
  if (!voids.length) return;
  const watchers = plan.rooms.filter((r) => isGallery(r.src, r.kind));
  if (!watchers.length) return;
  for (const hall of down.rooms) {
    if (!hall.polygon?.[0] || !isHall(hall, kind(hall))) continue;
    const mine = voids.filter((v) => share(samples(v.polygon, 6), [hall.polygon]) >= 0.6);
    if (!mine.length) continue;
    const air = mine.map((v) => local(plan, v.polygon)).filter((p): p is Polygon => !!p);
    const edges: Edge[] = [];
    for (const r of watchers) for (const w of r.walls) {
      if (!outer(w) || w.cuts.some((c) => c.kind !== 'window')) continue;
      const m = into(w, r.i), n: XZ = [-m[0], -m[1]];
      for (const [t0, t1] of runs(w, (t) => air.some((p) => inPoly(p, ...on(w, t, n, 0.6))), Math.min(1.5, w.len - 0.01))) edges.push({ wall: w, t0, t1, n, room: r.i });
    }
    if (edges.reduce((s, e) => s + e.t1 - e.t0, 0) < 6) continue;
    const top = Math.max(...edges.map((e) => plan.rooms[e.room].h), Math.min(6, (hall.space?.look?.height ?? 0) - (f.y - down.y)));
    for (const e of edges) {
      const r = plan.rooms[e.room], w = e.wall;
      r.h = top;
      const gone = new Set(r.windows.filter((d) => d.wall === w));
      r.windows = r.windows.filter((d) => !gone.has(d)); plan.windows = plan.windows.filter((d) => !gone.has(d));
      w.cuts = w.cuts.filter((c) => c.kind !== 'window');
    }
    for (const e of edges) { const c: Cut = { t0: e.t0, t1: e.t1, y0: 0.1, y1: top, kind: 'open' }; opened.add(c); e.wall.cuts.push(c); }
    for (const id of new Set(edges.map((e) => e.room))) {
      const r = plan.rooms[id];
      if (r.windows.some((d) => d.h < 1.5)) glaze(r, 1, Math.min(top - 0.4, 4.5));
    }
    for (const p of air) out.push({ b, hall, kind: kind(hall), poly: p, box: rectOf(p[0]), drop: f.y - down.y, top, from: i - 1, windows: b.facade?.windowStyle !== 'none',
      edges: air.length === 1 ? edges : edges.filter((e) => inPoly(p, ...on(e.wall, (e.t0 + e.t1) / 2, e.n, 0.6))) });
  }
}

export function fitGalleries(plan: Plan, L: InteriorLayout, b: Building, generated: boolean) {
  if (generated || plan.floor.basement || plan.floor.under?.length || /stadium/.test(`${b.kind} ${L.kind ?? ''}`)) return;
  const g: Galleries = { decks: [], wells: [] };
  try {
    for (const r of plan.rooms) if (r.kind === 'gym' && isHall(r.src, r.kind)) decksBelow(plan, L, r, g.decks);
    wellsAbove(plan, L, b, g.wells);
  } catch (err) { console.warn(`[interiors] gyms galleries of ${b.id}`, err); }
  if (g.decks.length || g.wells.length) kept.set(plan, g);
}
