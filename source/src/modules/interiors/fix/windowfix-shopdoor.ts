import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FrontSurvey } from '../../signage/api.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { clamp } from '../geom.ts';
import type { Kind } from '../kinds.ts';
import { groundFloor, type Door, type Plan, type Wall } from '../plan.ts';

interface Drawn { at: XZ; n: XZ; w: number; y: number; left: XZ; width: number }
interface Outside { doors: Drawn[]; ents: Entrance[]; y: number }

const SLIDE = 6, DEPTH = 2.5, NEAR = 1.5, SQUARE = 0.95;
const LEAST = 1.4, EDGE = 0.15, GAP = 0.3;

const SKIP = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const ROOMS = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'laundry', 'fitness', 'clinic', 'lobby', 'lounge', 'gallery', 'studio', 'game_room', 'office', 'open_office']);

const outside = new WeakMap<InteriorFloor, Outside>();
const known = new WeakMap<Ctx, Map<string, Drawn[]>>();

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;

function drawn(q: FrontSurvey): Drawn | undefined {
  if (!q.door || !(q.kick > 0)) return;
  const n = yawForward(q.yaw), s = (q.door[0] + q.door[1]) / 2;
  return { at: [q.left[0] + n[1] * s, q.left[1] - n[0] * s], n, w: q.door[1] - q.door[0], y: q.y, left: q.left, width: q.width };
}

export function readShopDoors(ctx: Ctx, b: Building, L: InteriorLayout, ents: Entrance[], base: number, skip: boolean) {
  const S = ctx.services.signage;
  if (skip || !S?.survey || !S.forBuilding || SKIP.has(b.id) || L.provenance?.status === 'verified') return;
  try {
    const f = groundFloor(L);
    if (!f || f.basement || f.under?.length || f.openings?.some((o) => o?.kind === 'window')) return;
    let all = known.get(ctx);
    if (!all) known.set(ctx, (all = new Map()));
    let doors = all.get(b.id);
    if (!doors) {
      doors = [];
      for (const s of S.forBuilding(b.id) ?? []) {
        if ((s.mode !== 'full' && s.mode !== 'office') || s.kind === 'auto') continue;
        for (const q of S.survey(s.business.id)) if (q.buildingId === b.id) { const d = drawn(q); if (d) doors.push(d); }
      }
      all.set(b.id, doors);
      for (const k of all.keys()) { if (all.size <= 24) break; all.delete(k); }
    }
    if (doors.length) outside.set(f, { doors, ents, y: base + f.y });
  } catch (err) { console.warn(`[interiors] could not read the shop doors of ${b.id}`, err); }
}

export function slideShopDoors(plan: Plan) {
  const O = outside.get(plan.floor);
  if (!O) return;
  const F = plan.frame, bound = plan['bound'], through = plan['through'], arrivals = plan['arrivals'];
  const exits = plan.doors.filter((d) => d.kind === 'exit');
  const nearest = (p: XZ) => O.ents.reduce<Entrance | undefined>((m, e) => (!m || gap(e.at, p) < gap(m.at, p) ? e : m), undefined);
  const users = (d: Door) => bound.get(d) ?? [nearest(F.toWorld(d.at[0], d.at[1]))].filter((e): e is Entrance => !!e);
  for (const g of O.doors) {
    if (Math.abs(g.y - O.y) > 2.5) continue;
    const e = nearest(g.at);
    if (!e || gap(e.at, g.at) > NEAR || !isWayIn(e)) continue;
    const nx = g.n[0] * F.c - g.n[1] * F.s, nz = g.n[0] * F.s + g.n[1] * F.c, p = F.toLocal(g.at[0], g.at[1]);
    const mine = exits.filter((d) => users(d).some((u) => gap(u.at, e.at) < 0.05)).sort((m, n) => gap(m.at, p) - gap(n.at, p));
    const d = mine[0];
    if (!d || (mine[1] && gap(mine[1].at, p) < SLIDE)) continue;
    const w = d.wall, r = plan.rooms[d.a];
    if (users(d).length !== 1 || through.has(d) || arrivals.has(d) || w.gap || !ROOMS.has(r.kind) || r.src.verified || r.src.home || r.src.furniture?.length || r.faces) continue;
    if (-(nx * d.n[0] + nz * d.n[1]) < SQUARE) continue;
    const depth = (w.a[0] - p[0]) * d.n[0] + (w.a[1] - p[1]) * d.n[1];
    const was = along(w, d.at), want = along(w, p);
    if (Math.abs(depth) > DEPTH || Math.abs(want - was) > SLIDE) continue;
    const [X, Z] = F.toWorld(d.at[0], d.at[1]), s = (X - g.left[0]) * g.n[1] - (Z - g.left[1]) * g.n[0];
    if (s < -0.5 || s > g.width + 0.5) continue;
    const width = g.w > 1.6 ? Math.max(g.w, 1.8) : clamp(g.w, LEAST, 1.6);
    if (w.len < width + 2 * EDGE) continue;
    const t = clamp(want, EDGE + width / 2, w.len - EDGE - width / 2);
    if (Math.abs(t - want) > 0.5 || (Math.abs(t - was) < 0.15 && Math.abs(width - d.w) < 0.2)) continue;
    const c = w.cuts.find((k) => k.kind === 'exit' && Math.abs((k.t0 + k.t1) / 2 - was) < 0.02);
    if (!c || w.cuts.some((k) => k !== c && k.t0 < t + width / 2 + GAP && k.t1 > t - width / 2 - GAP)) continue;
    const at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
    const inside = (k: number, o: number) => plan.roomAt(at[0] + d.n[0] * k + w.dx * o, at[1] + d.n[1] * k + w.dz * o) === r.i;
    if (![0.5, 1.2, 2].every((k) => inside(k, -0.45) && inside(k, 0.45))) continue;
    if ((plan.floor.links ?? []).some((l) => l?.at && gap(F.toLocal(l.at[0], l.at[1]), at) < 3)) continue;
    c.t0 = t - width / 2; c.t1 = t + width / 2;
    d.at = at; d.w = width;
  }
}
