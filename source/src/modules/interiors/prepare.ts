import type { Building, Business, Entrance, Polygon, XZ } from '../../core/data.ts';
import type { UnitRequest } from '../homes/api.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from './api.ts';
import { Frame2, Grid, clamp, cleanPoly, edgeDist, inPoly, inRect, inset, maxRect, overlaps, polyArea, rArea, rCenter, rd, rectOf, rPoly, rw, type Rect } from './geom.ts';
import { leastHeight, leastPitch, stoodOn } from './gen/fit-stack-mark.ts';
import { stageKind } from './fix/understage.ts';
import { isCirculation, normKind, tenantKind, type Kind } from './kinds.ts';
import { Partition } from './partition.ts';
import { Plan, floorLabel, frameFor, groundFloor, snapRooms } from './plan.ts';

const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
export const UNIT_MARGIN = 0.4;

export interface Carved { homeId: string; level: number; frame: Frame2; door: XZ; face: XZ; n: XZ; corners: [XZ, XZ, XZ, XZ] }

export const nearestFloor = (L: InteriorLayout, level: number) =>
  L.floors.reduce((a, f) => (Math.abs(f.level - level) < Math.abs(a.level - level) ? f : a), L.floors[0]);

export function normalise(L: InteriorLayout, lift: number): InteriorLayout | null {
  if (!L || !Array.isArray(L.floors)) return null;
  L.floors = L.floors.filter((f) => f && Array.isArray(f.rooms));
  L.floors.forEach((f, i) => {
    f.level = Number.isFinite(f.level) ? f.level : i;
    f.rooms = f.rooms.filter((r) => r && Array.isArray(r.polygon) && cleanPoly(r.polygon, 0.01));
    const seen = new Set<string>();
    f.rooms.forEach((r, k) => { r.id = String(r.id ?? `${f.level}_${k}`); if (seen.has(r.id)) r.id = `${r.id}_${k}`; seen.add(r.id); r.kind = stageKind(String(r.kind ?? ''), r.name); });
    f.openings = (Array.isArray(f.openings) ? f.openings : []).filter((o) => isXZ(o?.at));
    f.links = Array.isArray(f.links) ? f.links.filter((l) => isXZ(l?.at)) : undefined;
  });
  L.floors = L.floors.filter((f) => f.rooms.length).sort((a, b) => a.level - b.level);
  if (!L.floors.length) return null;
  const g = stoodOn(L.floors) ?? L.floors.find((f) => f.level >= 0) ?? L.floors[0];
  const base = Number.isFinite(g.y) ? g.y : 0, shift = Math.max(0, lift - base);
  let top = base;
  for (const f of L.floors) {
    f.height = clamp(Number(f.height) || 3.2, leastHeight(f), 14);
    if (typeof f.name === 'string') f.name = floorLabel(f); else delete f.name;
    if (!cleanPoly(f.outline ?? [])) f.outline = g.outline && cleanPoly(g.outline) ? g.outline : undefined;
    const y = (Number.isFinite(f.y) ? f.y : top) + shift;
    if (f.level < g.level || y < base + shift - 0.5) { f.basement = true; f.y = base + shift; continue; }
    f.y = Math.max(y, top + shift);
    top = f.y - shift + leastPitch(f);
  }
  return L;
}

export function groundSamples(polys: Polygon[]): XZ[] {
  const good = polys.filter((p) => Array.isArray(p?.[0]) && p[0].length > 2 && p[0].every(isXZ));
  const pts = good.flatMap((p) => p[0]), st = Math.max(1, Math.floor(pts.length / 600)), out: XZ[] = [];
  for (let i = 0; i < pts.length; i += st) out.push(pts[i]);
  if (!pts.length) return out;
  const box = rectOf(pts), cell = Math.max(4, Math.sqrt(rArea(box) / 600));
  for (const p of good) {
    const ring = p[0], b = rectOf(ring);
    if (Math.max(rw(b), rd(b)) < cell) continue;
    ring.forEach((u, i) => {
      const v = ring[(i + 1) % ring.length], n = Math.ceil(Math.hypot(v[0] - u[0], v[1] - u[1]) / cell);
      for (let j = 1; j < n; j++) out.push([u[0] + ((v[0] - u[0]) * j) / n, u[1] + ((v[1] - u[1]) * j) / n]);
    });
    const holes: Polygon = p.filter((h) => Array.isArray(h) && h.every(isXZ));
    for (let x = Math.ceil(b.x0 / cell) * cell; x < b.x1; x += cell) for (let z = Math.ceil(b.z0 / cell) * cell; z < b.z1; z += cell) if (inPoly(holes, x, z)) out.push([x, z]);
  }
  return out;
}

export function coveringBuildings(f: InteriorFloor, b: Building, near: Iterable<Building>): string[] {
  const out: string[] = [], box = rectOf(f.rooms.flatMap((r) => r.polygon[0])), cell = Math.max(1, Math.sqrt(rArea(box) / 20000));
  for (const o of near) {
    if (o.id === b.id || o.kind === 'canopy' || !o.polygon?.[0]?.length || !overlaps(box, rectOf(o.polygon[0]))) continue;
    const g = new Grid(box, cell, 0);
    let n = 0;
    for (const r of f.rooms) if (r.kind !== 'void') g.fill(r.polygon, (k) => { const x = g.cx(k), z = g.cz(k); if (inPoly(o.polygon, x, z) && !inPoly(b.polygon, x, z) && edgeDist(o.polygon, x, z) > 1) n++; });
    if (n * cell * cell > 10) out.push(o.id);
  }
  return out;
}

function subtract(rooms: { r: InteriorRoom; p: Polygon }[], hole: Rect) {
  const out: { r: InteriorRoom; p: Polygon }[] = [], ids = new Set(rooms.map((q) => q.r.id));
  for (const { r, p } of rooms) {
    if (!overlaps(rectOf(p[0]), hole)) { out.push({ r, p }); continue; }
    const P = new Partition(p, [hole.x0, hole.x1], [hole.z0, hole.z1]);
    const lab = P.pieces.map((c) => (inRect(hole, c.cx, c.cz) ? -1 : 0));
    if (!lab.includes(-1)) { out.push({ r, p }); continue; }
    const parts = (P.merge(lab).get(0) ?? []).filter((q) => {
      if (polyArea(q) < 5) return false;
      const c = 0.25, g = new Grid(rectOf(q[0]), Math.max(c, Math.sqrt(rArea(rectOf(q[0])) / 4000)), 0), m = new Uint8Array(g.n);
      g.fill(q, (k) => (m[k] = 1));
      const b = maxRect(m, g.w, [0, 0, g.w, g.h]);
      return !!b && Math.min(b[2] - b[0], b[3] - b[1]) * g.cell >= 1.5;
    });
    parts.forEach((q, i) => out.push({ r: i ? { ...r, id: uniq(`${r.id}-${i}`, ids), furniture: undefined } : r, p: q }));
  }
  return out;
}
const uniq = (id: string, ids: Set<string>) => { while (ids.has(id)) id += '_'; ids.add(id); return id; };

type Side = { door: XZ; n: XZ };

export function carve(L: InteriorLayout, req: UnitRequest, footprint: Polygon, name: string, taken: Carved[], fallbacks: [number, number][] = [], valid?: (c: Carved) => boolean): Carved | null {
  if (!isXZ(req.at) || !isXZ(req.size)) return null;
  const f = nearestFloor(L, Number(req.level) || 0), fi = L.floors.indexOf(f);
  const prior = taken.find((t) => t.level === f.level);
  const frame = prior?.frame ?? frameFor(f, footprint);
  const local = snapRooms(f.rooms.map((r) => frame.polyToLocal(cleanPoly(r.polygon, 0.01)!)), 0.16);
  const rooms = f.rooms.map((r, i) => ({ r, p: local[i], circ: isCirculation(normKind(r.kind)), core: /stair|elevator/.test(String(r.kind)) || r.kind === 'reserved' }));
  const named = rooms.filter((q) => req.roomIds?.includes(q.r.id));
  const near = named.length ? rCenter(rectOf(named.flatMap((q) => q.p[0]))) : frame.toLocal(req.at[0], req.at[1]);
  const keep = [...(f.links ?? []), ...(L.floors[fi - 1]?.links ?? []), ...f.openings.filter((o) => o.kind === 'exit')].map((l) => frame.toLocal(l.at[0], l.at[1]));

  const bb = rectOf(local.flatMap((p) => p[0])), cell = clamp(Math.sqrt(rArea(bb) / 60000), 0.25, 1);
  const g = new Grid(bb, cell, 1), occ = new Int32Array(g.n).fill(-1);
  rooms.map((q, i) => i).sort((a, b) => polyArea(rooms[b].p) - polyArea(rooms[a].p)).forEach((i) => g.fill(rooms[i].p, (k) => (occ[k] = i)));
  const at = (x: number, z: number) => { const k = g.idx(x, z); return k < 0 ? -1 : occ[k]; };
  const W0 = clamp(req.size[0], 2.5, 20), D0 = clamp(req.size[1], 2.5, 20);
  const sizes = ([[W0, D0], ...(fallbacks.length ? fallbacks : [[W0 * 0.93, D0 * 0.96]])] as [number, number][]).filter(([w, d], i, a) => (!i || w * d < W0 * D0) && a.findIndex(([p, q]) => p === w && q === d) === i);
  const S = g.w + 1, sum = (pred: (i: number) => boolean) => {
    const a = new Int32Array(S * (g.h + 1));
    for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) a[(j + 1) * S + i + 1] = (+pred(occ[j * g.w + i])) + a[j * S + i + 1] + a[(j + 1) * S + i] - a[j * S + i];
    return (r: Rect) => {
      const i0 = clamp(g.ci(r.x0), 0, g.w), i1 = clamp(g.ci(r.x1) + 1, 0, g.w), j0 = clamp(g.cj(r.z0), 0, g.h), j1 = clamp(g.cj(r.z1) + 1, 0, g.h);
      return a[j1 * S + i1] - a[j0 * S + i1] - a[j1 * S + i0] + a[j0 * S + i0];
    };
  };
  const empty = sum((i) => i < 0 || rooms[i].r.kind === 'reserved'), circ = sum((i) => i >= 0 && rooms[i].circ), core = sum((i) => i >= 0 && rooms[i].core);
  const inside = (r: Rect) => r.x0 > bb.x0 - 0.01 && r.z0 > bb.z0 - 0.01 && r.x1 < bb.x1 + 0.01 && r.z1 < bb.z1 + 0.01 && empty(r) === 0;

  const found: { best?: { rect: Rect; side: Side; sc: number } } = {};
  const consider = (rect: Rect, alongX: boolean) => {
    const hole = inset(rect, -UNIT_MARGIN), probe = inset(rect, -0.15);
    if (!inside(probe)) return;
    const [cx, cz] = rCenter(rect);
    let base = Math.hypot(cx - near[0], cz - near[1]) * (named.length ? 1 : 0.6) + (avoid.length ? shifted(cx, cz) : 0);
    if (found.best && base > found.best.sc) return;
    const ca = cell * cell;
    base += core(hole) * ca * 8 + circ(hole) * ca * 1.5 + keep.filter((p) => inRect(hole, p[0], p[1], 1.5)).length * 200;
    const sides: Side[] = alongX ? [{ door: [cx, rect.z0], n: [0, -1] }, { door: [cx, rect.z1], n: [0, 1] }] : [{ door: [rect.x0, cz], n: [-1, 0] }, { door: [rect.x1, cz], n: [1, 0] }];
    for (const s of sides) {
      const p = (d: number, o = 0): XZ => [s.door[0] + s.n[0] * d - s.n[1] * o, s.door[1] + s.n[1] * d + s.n[0] * o];
      const land = rectOf([p(UNIT_MARGIN + 0.1, -1.2), p(UNIT_MARGIN + 2, 1.2)]);
      if (!inside(land)) continue;
      const o = at(...p(UNIT_MARGIN + 0.8));
      const sc = base + (o >= 0 && rooms[o].circ ? 0 : named.length ? 14 : 40) + (o >= 0 && rooms[o].core ? 60 : 0);
      if (!found.best || sc < found.best.sc) found.best = { rect, side: s, sc };
    }
  };
  const avoid: XZ[] = [], shifted = (x: number, z: number) => avoid.reduce((s, p) => s + Math.max(0, 12 - Math.hypot(x - p[0], z - p[1])) * 20, 0);
  const saved = L.floors.slice(Math.max(0, fi - 1), fi + 1).map((fl) => ({ fl, rooms: fl.rooms, openings: fl.openings, links: fl.links }));
  for (const [w, d] of sizes) for (let attempt = 0; attempt < 3; attempt++, found.best = undefined) {
    for (const [sx, sz, alongX] of [[w, d, true], [d, w, false]] as [number, number, boolean][]) {
      const mk = (x: number, z: number): Rect => ({ x0: x, z0: z, x1: x + sx, z1: z + sz });
      for (const q of named) { const c = rCenter(rectOf(q.p[0])); consider(mk(c[0] - sx / 2, c[1] - sz / 2), alongX); }
      consider(mk(near[0] - sx / 2, near[1] - sz / 2), alongX);
      const st = Math.max(cell, 0.5, Math.sqrt(rArea(bb)) / 120);
      for (const q of rooms) if (q.circ || q.core) {
        const r = rectOf(q.p[0]), m = UNIT_MARGIN;
        if (alongX) for (let x = r.x0; x <= r.x1 - sx; x += Math.max(1, st)) { consider(mk(x, r.z1 + m), true); consider(mk(x, r.z0 - m - sz), true); }
        else for (let z = r.z0; z <= r.z1 - sz; z += Math.max(1, st)) { consider(mk(r.x1 + m, z), false); consider(mk(r.x0 - m - sz, z), false); }
      }
      for (let x = bb.x0 + 0.2; x + sx <= bb.x1; x += st) for (let z = bb.z0 + 0.2; z + sz <= bb.z1; z += st) consider(mk(x, z), alongX);
    }
    const pick = found.best;
    if (!pick) break;
    const c = place(pick.rect, pick.side);
    if (!valid || valid(c)) return c;
    for (const v of saved) Object.assign(v.fl, { rooms: v.rooms, openings: v.openings, links: v.links });
    avoid.push(rCenter(pick.rect));
  }
  return null;

  function place(rect: Rect, { door, n }: Side): Carved {
    const hole = inset(rect, -UNIT_MARGIN);
    const kept = subtract(rooms, hole);
    const out: XZ = [door[0] + n[0] * (UNIT_MARGIN + 0.9), door[1] + n[1] * (UNIT_MARGIN + 0.9)];
    let fin = kept;
    const host = kept.find((q) => inPoly(q.p, ...out));
    if (!host || named.some((q) => q.r === host.r) || (!isCirculation(normKind(host.r.kind)) && (polyArea(host.p) < 14 || host.r.unit))) {
      const e: XZ = [door[0] + n[0] * UNIT_MARGIN, door[1] + n[1] * UNIT_MARGIN], half = Math.min(rw(rect), rd(rect)) / 2;
      const land = rectOf([[e[0] - Math.abs(n[1]) * half, e[1] - Math.abs(n[0]) * half], [e[0] + n[0] * 2 + Math.abs(n[1]) * half, e[1] + n[1] * 2 + Math.abs(n[0]) * half]]);
      if (!kept.some((q) => q.r.kind === 'reserved' && overlaps(rectOf(q.p[0]), land))) fin = [...subtract(kept, land), { r: { id: `landing-${req.homeId}`, kind: 'corridor', polygon: [] }, p: rPoly(land) }];
    }
    const id = req.roomIds?.[0] ?? `home-${req.homeId}`;
    f.rooms = fin.map(({ r, p }) => ({ ...r, id: r.id === id ? `${id}-rest` : r.id, ...(r.home === req.homeId ? { home: undefined, name: r.name === name ? undefined : r.name } : {}), polygon: frame.polyToWorld(p) }));
    f.rooms.push({ id, kind: 'reserved', name, home: req.homeId, furniture: [], polygon: frame.polyToWorld(rPoly(hole)) });
    f.openings = f.openings.filter((o) => !inRect(hole, ...frame.toLocal(o.at[0], o.at[1]), 0.05));
    for (const fl of [f, L.floors[fi - 1]]) if (fl?.links) fl.links = fl.links.map((l) => (inRect(hole, ...frame.toLocal(l.at[0], l.at[1]), 1) ? { ...l, at: frame.toWorld(out[0], out[1]) } : l));
    const cs = rPoly(rect)[0].map((p) => frame.toWorld(p[0], p[1]));
    if (n[0]) cs.push(cs.shift()!);
    return { homeId: req.homeId, level: f.level, frame, door, n, face: [door[0] + n[0] * UNIT_MARGIN, door[1] + n[1] * UNIT_MARGIN], corners: cs as Carved['corners'] };
  }
}

export function doorstep(plan: Plan, c: Carved): XZ | null {
  const w = c.frame.toWorld(c.face[0] + c.n[0], c.face[1] + c.n[1]), [x, z] = plan.frame.toLocal(w[0], w[1]);
  const k = plan.nearest(x, z, 0.7);
  if (k < 0) return null;
  return plan.pt(k);
}

export function usable(L: InteriorLayout, c: Carved, b: Building, entrances: Entrance[], generated: boolean) {
  const i = L.floors.findIndex((f) => f.level === c.level);
  const plan = new Plan(L, i, b, c.frame, entrances, generated);
  if (!doorstep(plan, c)) return false;
  if (plan.floor === groundFloor(L) && !plan.exits.some((e) => plan.reach[plan.grid.idx(e.spot[0], e.spot[1])])) return false;
  if (L.floors.length > 1 && !plan.links.length) return false;
  const lost = plan.rooms.reduce((s, r) => s + (r.reached || r.kind === 'reserved' ? 0 : r.area), 0);
  return lost <= Math.max(15, plan.rooms.reduce((s, r) => s + r.area, 0) * 0.05);
}

const FAMILY: Partial<Record<Kind, Kind[]>> = { cafe: ['cafe', 'counter', 'restaurant', 'dining'], restaurant: ['restaurant', 'dining', 'cafe', 'counter'], bar: ['bar', 'restaurant'], shop: ['shop', 'counter'], clinic: ['clinic'], bank: ['bank'], salon: ['salon'], fitness: ['fitness', 'gym'], laundry: ['laundry'] };

export function seatTenants(L: InteriorLayout, tenants: Business[]) {
  const list = tenants.filter((t) => isXZ(t.at) && t.name && tenantKind(t) && tenantKind(t) !== 'office');

  const free = new Set<InteriorRoom>();
  for (const t of list.slice(0, 40)) {
    const kind = tenantKind(t)!, fam = FAMILY[kind] ?? [kind], f = nearestFloor(L, Math.round(Number(t.level) || 0));
    if (list.length === 1 && f.rooms.some((r) => r.name && !r.tenant && !r.unit && normKind(r.kind, L.kind) === kind) && !L.floors.some((q) => q.rooms.some((r) => r.tenant === t.id || r.tenant === t.name || r.name === t.name))) {
      const mine = f.rooms.filter((r) => !r.tenant && !r.unit && normKind(r.kind, L.kind) === kind).sort((m, n) => +!!n.name - +!!m.name || polyArea(n.polygon) - polyArea(m.polygon));
      for (const r of mine) r.tenant = t.id;
      mine[0].name = t.name;
      continue;
    }
    let best: InteriorRoom | undefined, bs = Infinity;
    for (const r of f.rooms) {
      if (free.has(r) || r.name || (r.tenant && r.tenant !== t.id && tenants.some((q) => q.id === r.tenant || q.name === r.tenant))) continue;
      const rank = fam.indexOf(normKind(r.kind, L.kind));
      if (rank < 0) continue;
      const [x, z] = rCenter(rectOf(r.polygon[0])), d = inPoly(r.polygon, t.at[0], t.at[1]) ? 0 : Math.hypot(x - t.at[0], z - t.at[1]);
      const sc = d + rank * 12 - Math.min(10, polyArea(r.polygon) / 30);
      if (sc < bs && (d < 45 || list.length === 1)) { bs = sc; best = r; }
    }
    if (best) { free.add(best); best.tenant = t.id; best.name = t.name; }
  }
}
