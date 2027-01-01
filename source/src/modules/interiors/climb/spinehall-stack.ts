import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { cleanPoly, inPoly, polyArea, rCenter, rectOf, type Frame2 } from '../geom.ts';
import { normKind } from '../kinds.ts';
import { breadth, join, seams, split } from './stairway-shape.ts';

const mm = (v: number) => Math.round(v * 1000) / 1000;

export function stackStair(L: InteriorLayout, i: number, F: Frame2): (() => void) | undefined {
  const lo = L.floors[i], hi = L.floors[i + 1], kind = (r: InteriorRoom) => normKind(r.kind, L.kind);
  const up = lo.links ?? [], down = L.floors[i - 1]?.links ?? [];
  if (!hi || up.length !== 1 || down.length !== 1 || hi.links?.length || up[0].kind !== 'stairs' || down[0].kind !== 'stairs') return;
  if (Math.hypot(up[0].at[0] - down[0].at[0], up[0].at[1] - down[0].at[1]) < 10) return;
  const only = (f: InteriorFloor) => { const l = f.rooms.filter((r) => kind(r) === 'stairs' || kind(r) === 'elevator'); return l.length === 1 && kind(l[0]) === 'stairs' && !l[0].verified && !l[0].space ? l[0] : undefined; };
  const A = only(lo), B = only(hi);
  if (!A || !B || !inPoly(A.polygon, ...down[0].at) || inPoly(A.polygon, ...up[0].at) || !inPoly(B.polygon, ...up[0].at)) return;
  const local = (r: InteriorRoom) => cleanPoly(F.polyToLocal(r.polygon), 0.01);
  const a = local(A), b = local(B);
  if (!a || !b || a[0].length !== 4 || b[0].length !== 4) return;
  const flats = hi.rooms.filter((r) => kind(r) === 'apartment' && !r.verified && !r.unit && !r.home && !r.tenant && !r.furniture?.length && !r.space)
    .map((r) => ({ r, p: local(r) })).filter((q): q is { r: InteriorRoom; p: Polygon } => !!q.p);
  const box = rectOf(a[0]), c = rCenter(box);
  const host = flats.find((q) => inPoly(q.p, c[0], c[1]));
  const heir = flats.map((q) => ({ q, len: seams(q.p, b, 0.1).reduce((s, e) => s + e.len, 0) })).sort((m, n) => n.len - m.len)[0];
  if (!host || !heir?.len || heir.q === host) return;
  const cut = split(host.p, [box]), whole = join([heir.q.p, b]);
  if (!cut || cut.inside.length !== 1 || cut.outside.length !== 1 || !whole || whole.length > 1) return;
  if (polyArea(cut.inside[0]) < polyArea(a) * 0.95 || breadth(cut.outside[0]) < 3) return;
  const world = (p: Polygon): Polygon => p.map((r) => r.map((v): XZ => { const w = F.toWorld(v[0], v[1]); return [mm(w[0]), mm(w[1])]; }));
  const swap = new Map([[B, cut.inside[0]], [host.r, cut.outside[0]], [heir.q.r, whole]]);
  const was = { rooms: hi.rooms, openings: hi.openings, links: lo.links };
  hi.rooms = hi.rooms.map((r) => (swap.has(r) ? { ...r, polygon: world(swap.get(r)!) } : r));
  hi.openings = (hi.openings ?? []).filter((o) => o?.kind === 'window');
  lo.links = [{ ...up[0], at: down[0].at, yaw: down[0].yaw }];
  return () => { hi.rooms = was.rooms; hi.openings = was.openings; lo.links = was.links; };
}
