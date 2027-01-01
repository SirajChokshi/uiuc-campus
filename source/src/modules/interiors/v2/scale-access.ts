import type { Building, Entrance, Opening, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { Frame2, cleanPoly, inPoly, inRect, nearestEdge, overlaps, polyArea, rCenter, rectOf, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Plan, groundFloor, snapRooms } from '../plan.ts';

export interface AWall { a: XZ; b: XZ; dx: number; dz: number; len: number; left: number; right: number; gap?: number }
export interface ADoor { at: XZ; n: XZ; w: number; kind: Opening['kind']; a: number; b: number; wall: AWall; gap: number }
export interface ARoom { i: number; src: InteriorRoom; kind: Kind; poly: Polygon; box: Rect; area: number; doors: ADoor[]; walls: AWall[]; spot: XZ; reached: boolean; tall: boolean }
export interface Access { frame: Frame2; rooms: ARoom[]; exits: { door: ADoor; out: Entrance }[]; links: { room: number; spot: XZ }[]; starts: number[] }

export function accessOf(L: InteriorLayout, i: number, b: Building, frame: Frame2, ents: Entrance[], generated: boolean, asked: Set<InteriorRoom>): Access {
  return (!generated && read(L, i, frame, asked)) || planned(L, i, b, frame, ents, generated);
}

function planned(L: InteriorLayout, i: number, b: Building, frame: Frame2, ents: Entrance[], generated: boolean): Access {
  const p = new Plan(L, i, b, frame, ents, generated);
  const rooms = p.rooms.map((r): ARoom => ({ i: r.i, src: r.src, kind: r.kind, poly: r.poly, box: r.box, area: r.area, doors: r.doors, walls: r.walls, spot: r.spot, reached: r.reached, tall: r.h > p.height + 0.5 || !!r.faces }));
  return { frame, rooms, exits: p.exits, links: p.links, starts: p.starts().filter((k) => k >= 0).map((k) => p.cellRoom[k]) };
}

function read(L: InteriorLayout, i: number, frame: Frame2, asked: Set<InteriorRoom>): Access | null {
  const f = L.floors[i];
  const g = L.floors.indexOf(groundFloor(L));
  if (i === g || f.openings.some((o) => (o.kind === 'exit' ? !f.basement || Math.abs(i - g) === 1 : o.kind !== 'window' && o.between?.length !== 2))) return null;
  if (f.rooms.some((r) => r.kind === 'stage')) return null;
  const above = (L.floors[i + 1]?.rooms ?? []).filter((r) => r.kind === 'void').map((r) => rectOf(r.polygon[0]));
  const src = f.rooms.filter((r) => r.kind !== 'void');
  const polys = snapRooms(src.map((r) => { const q = frame.polyToLocal(cleanPoly(r.polygon, 0.01)!); return cleanPoly(q, 0.01) ?? q; }), 0.16);
  const rooms = polys.map((poly, k): ARoom => {
    const box = rectOf(poly[0]), area = polyArea(poly);
    let kind = normKind(src[k].kind, L.kind);
    if (kind === 'hall' && !src[k].unit && area > 30) kind = 'lobby';
    let spot = rCenter(box);
    if (!inPoly(poly, spot[0], spot[1])) { const e = nearestEdge(poly, spot[0], spot[1]); spot = [e.x + e.nx * 0.5, e.z + e.nz * 0.5]; }
    const tall = above.length > 0 && asked.has(src[k]) && above.some((v) => overlaps(v, rectOf(src[k].polygon[0])));
    return { i: k, src: src[k], kind, poly, box, area, doors: [], walls: [], spot, reached: true, tall };
  });
  const ids = new Map(rooms.map((r) => [r.src.id, r]));
  const edges = (r: ARoom) => r.poly.flatMap((g) => g.map((a, k) => [a, g[(k + 1) % g.length]] as [XZ, XZ]));
  const wall = (a: XZ, b: XZ, left: number, right: number): AWall => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, b, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, len, left, right }; };
  for (const r of rooms) {
    if (!asked.has(r.src)) continue;
    const mine = edges(r), grown = { x0: r.box.x0 - 0.3, z0: r.box.z0 - 0.3, x1: r.box.x1 + 0.3, z1: r.box.z1 + 0.3 };
    for (const o of rooms) {
      if (o === r || !overlaps(grown, o.box)) continue;
      const theirs = edges(o);
      for (const [a, b] of mine) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 1) continue;
        const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
        for (const [c, d] of theirs) {
          const l2 = Math.hypot(d[0] - c[0], d[1] - c[1]);
          if (l2 < 1 || ((d[0] - c[0]) * dx + (d[1] - c[1]) * dz) / l2 > -0.995) continue;
          if (Math.abs((c[0] - a[0]) * dz - (c[1] - a[1]) * dx) > 0.2) continue;
          const t0 = Math.max(0, (d[0] - a[0]) * dx + (d[1] - a[1]) * dz), t1 = Math.min(len, (c[0] - a[0]) * dx + (c[1] - a[1]) * dz);
          if (t1 - t0 > 0.8) r.walls.push(wall([a[0] + dx * t0, a[1] + dz * t0], [a[0] + dx * t1, a[1] + dz * t1], r.i, o.i));
        }
      }
    }
  }
  const none = wall([0, 0], [1, 0], -1, -1);
  for (const o of f.openings) {
    if (o.kind === 'window' || o.kind === 'exit') continue;
    const A = ids.get(o.between![0]), B = ids.get(o.between![1]);
    if (!A || !B) continue;
    const at = frame.toLocal(o.at[0], o.at[1]);
    let d: ADoor = { at, n: [0, 1], w: Math.max(1.2, Number(o.width) || 1.2), kind: o.kind ?? 'door', a: A.i, b: B.i, wall: none, gap: 0 };
    const R = asked.has(A.src) ? A : asked.has(B.src) ? B : null;
    if (R) {
      const O = R === A ? B : A;
      let best: AWall | undefined, bd = 1.6, bt = 0;
      for (const w of R.walls) {
        if (w.right !== O.i) continue;
        const t = Math.min(w.len, Math.max(0, (at[0] - w.a[0]) * w.dx + (at[1] - w.a[1]) * w.dz)), g = Math.hypot(w.a[0] + w.dx * t - at[0], w.a[1] + w.dz * t - at[1]);
        if (g < bd) { bd = g; best = w; bt = t; }
      }
      if (!best) { A.reached = B.reached = false; continue; }
      const w = Math.min(d.w, best.len);
      bt = Math.min(best.len - w / 2, Math.max(w / 2, bt));
      d = { ...d, at: [best.a[0] + best.dx * bt, best.a[1] + best.dz * bt], n: [-best.dz, best.dx], w, a: R.i, b: O.i, wall: best };
    }
    A.doors.push(d); B.doors.push(d);
  }
  const bare = rooms.filter((r) => asked.has(r.src) && (!r.doors.length || !r.reached));
  if (bare.length > Math.max(1, asked.size * 0.3)) return null;
  for (const r of bare) r.reached = false;
  const links: Access['links'] = [];
  for (const l of [...(L.floors[i + 1] ? f.links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])]) {
    const p = frame.toLocal(l.at[0], l.at[1]);
    const r = rooms.filter((q) => inRect(q.box, p[0], p[1]) && inPoly(q.poly, p[0], p[1])).sort((m, n) => m.area - n.area)[0];
    if (r) links.push({ room: r.i, spot: p });
  }
  const hall = rooms.filter((r) => isCirculation(r.kind)).sort((m, n) => n.area - m.area)[0];
  const starts = hall ? [hall.i] : links.map((l) => l.room), seen = new Set([...starts, ...links.map((l) => l.room)]);
  for (const k of seen) for (const d of rooms[k].doors) seen.add(d.a === k ? d.b : d.a);
  for (const r of rooms) if (!seen.has(r.i)) r.reached = false;
  return { frame, rooms, exits: [], links, starts };
}
