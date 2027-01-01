
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { edgeDist, inPoly, rCenter, type Rect } from '../geom.ts';
import { groundFloor, otherEntries, type Exit, type Plan, type PRoom } from '../plan.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (x: Exit, p: XZ) => { const w = x.door.wall; return (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz; };

const SLIDE = 5;

export function slide(plan: Plan, x: Exit, toward: XZ, fits: () => boolean): boolean {
  const d = x.door, w = d.wall, cut = cutOf(x);
  if (!cut || fits()) return false;
  const was = { at: d.at, t0: cut.t0, t1: cut.t1, cuts: w.cuts }, t = along(x, d.at), half = d.w / 2, aim = along(x, toward);
  const tries: number[] = [];
  for (let s = half + 0.15; s <= w.len - half - 0.15; s += 0.25) if (Math.abs(s - t) <= SLIDE && Math.abs(s - t) > 0.2) tries.push(s);
  tries.sort((a, b) => Math.abs(a - t) + Math.abs(a - aim) * 0.5 - Math.abs(b - t) - Math.abs(b - aim) * 0.5);
  const put = (s: number) => { d.at = [w.a[0] + w.dx * s, w.a[1] + w.dz * s]; cut.t0 = s - half; cut.t1 = s + half; };
  for (const s of tries) {
    const hit = was.cuts.filter((c) => c !== cut && c.t0 < s + half + 0.1 && c.t1 > s - half - 0.1);
    if (hit.some((c) => c.kind !== 'window')) continue;
    put(s);
    w.cuts = was.cuts.filter((c) => !hit.includes(c));
    if (!fits()) continue;
    const gone = (q: { wall: unknown; at: XZ }) => q.wall === w && hit.some((c) => { const m = along(x, q.at); return m > c.t0 && m < c.t1; });
    if (hit.length) { plan.windows = plan.windows.filter((q) => !gone(q)); const r = plan.rooms[d.a]; r.windows = r.windows.filter((q) => !gone(q)); }
    const k = plan.nearest(d.at[0] + d.n[0] * 1.5, d.at[1] + d.n[1] * 1.5, 1.5, (q) => !!plan.reach[q] && plan.cellRoom[q] === d.a);
    if (k >= 0) x.spot = plan.pt(k);
    delete x.land; delete x.look;
    return true;
  }
  d.at = was.at; cut.t0 = was.t0; cut.t1 = was.t1; w.cuts = was.cuts;
  return false;
}

export function lift(plan: Plan, L: InteriorLayout, r: PRoom, h: number): boolean {
  if (r.h >= h) return true;
  const f = plan.floor;
  if (!f.stack || f.y + h > f.stack.lid) return false;
  const b: Rect = r.box, pts: XZ[] = [rCenter(r.inner)];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const p: XZ = [b.x0 + ((i + 0.5) / 5) * (b.x1 - b.x0), b.z0 + ((j + 0.5) / 5) * (b.z1 - b.z0)]; if (inPoly(r.poly, ...p)) pts.push(p); }
  const world = pts.map((p) => plan.frame.toWorld(...p));
  for (const up of L.floors.slice(plan.index + 1)) {
    if (up.basement || up.y >= f.y + h + 0.1) continue;
    if (up.rooms.some((q) => q.kind !== 'void' && q.polygon?.[0] && world.some((p) => inPoly(q.polygon, ...p)))) return false;
  }
  r.h = h;
  return true;
}

export function rehome(b: Building, L: InteriorLayout, ents: Entrance[], sill: (e: Entrance) => number | undefined, most = 1.2) {
  const g = groundFloor(L), up: InteriorFloor | undefined = L.floors[L.floors.indexOf(g) + 1];
  if (!up || g.basement) return;
  const now = otherEntries(L, ents, b.entrances), on = (e: Entrance) => now.find((q) => q.doors.includes(e))?.floor ?? g;
  const holds = (f: InteriorFloor, e: Entrance) => f.rooms.some((r) => r.kind !== 'void' && r.polygon?.[0] && (inPoly(r.polygon, ...e.at) || edgeDist(r.polygon, ...e.at) < 2.5));
  for (const e of ents) {
    if (!e?.at || e.main || on(e) !== g) continue;
    const y = sill(e);
    if (y === undefined || y - g.y <= most || Math.abs(up.y - y) > most || y - up.y > 0.45 || !holds(up, e)) continue;
    const o = g.openings.find((q) => q.kind === 'exit' && gap(q.at, e.at) < 3);
    if (!o) continue;
    g.openings = g.openings.filter((q) => q !== o);
    up.openings = [...(up.openings ?? []), { ...o }];
    if (!otherEntries(L, ents, b.entrances).some((q) => q.floor === up && q.doors.includes(e))) {
      g.openings = [...g.openings, o];
      up.openings = up.openings.slice(0, -1);
    }
  }
}
