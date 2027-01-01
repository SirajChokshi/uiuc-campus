
import type { Entrance, XZ } from '../../../core/data.ts';
import { GROUP, refreshQueries, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor } from '../api.ts';
import { bevelEntries, sinking } from '../climb/sidegrade.ts';
import { RISER, TREAD, siteOf, wellFrom } from '../climb/sidegrade-fit.ts';
import { pinExits, type Well } from '../climb/sidegrade-well.ts';
import { tellDoorHeight } from '../ewperf/cause-seat-heights.ts';
import { moveFloors, seatedOf } from '../ewperf/cause-seat.ts';
import { rectOf } from '../geom.ts';
import { groundFloor, type Exit, type Plan } from '../plan.ts';
import type { RestFix, Staging, Unfitted } from './walkin-rest.ts';
import { SEATING, type Seating, type Sill } from './walkin-rest-shell1-table.ts';
import { carryOver } from './walkin-rest-shell1-way.ts';

const LEVEL = 0.05, SILL = 0.1;
const FURTHEST = 1.5;
const NONE = { n: 0, riser: 0, tread: 0 };
const BUSEY = 'osm:way/175628220';

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const street = (f: InteriorFloor) => f.level === 0 && !f.basement;

export const sillAt = (S: Seating, e: Pick<Entrance, 'at'>): Sill | undefined => S.doors.find((q) => gap(q, e.at) < 0.15);

export function tightWell(u: Unfitted): Well | null {
  if (u.why !== 'no room inside' && u.why !== 'would cut a room off') return null;
  const S = siteOf(u.plan, u.exit, u.drop, [], [], u.others, u.width);
  if (!S) return null;
  const door = u.exit.door, d = S.d, ax = d & 1, cx = 1 - ax, sg = d < 2 ? 1 : -1, at = door.at[ax], mid = door.at[cx];
  const n = Math.max(1, Math.ceil(Math.abs(u.drop) / RISER - 1e-6)), run = (n - 1) * TREAD;
  const half = Math.max(Math.min(u.width, door.w), 1) / 2;
  const P = (r: number, c: number): XZ => (ax ? [c, at + sg * r] : [at + sg * r, c]);
  const near = [at + sg * 0.1, at + sg * 0.35].sort((a, b) => a - b);
  const L = S.run(ax ? 2 : 3, mid, near[0], near[1], 3), R = S.run(ax ? 0 : 1, mid, near[0], near[1], 3);
  for (const land of [0.6, 0.45, 0.35]) for (const full of [true, false]) {
    const len = land + run;
    const c0 = mid - (full && L < half + 1.2 ? L : Math.min(half, L)), c1 = mid + (full && R < half + 1.2 ? R : Math.min(half, R));
    if (c1 - c0 < half * 2 - 0.06 || S.run(d, at, c0, c1, len + 0.6) < len + 0.5) continue;
    const box = rectOf([P(0.03, c0 + 0.03), P(len, c1 - 0.03)]);
    if (S.others.some((o) => o.x0 < box.x1 + 0.2 && o.x1 > box.x0 - 0.2 && o.z0 < box.z1 + 0.2 && o.z1 > box.z0 - 0.2)) continue;
    const top = P(len + 0.6, mid);
    if (Math.abs(u.drop) > 0.45 && !u.joins([box], top)) continue;
    return wellFrom(u.plan, u.exit, u.drop, [{ r: rectOf([P(0, c0), P(land, c1)]), d, n: 0 }, { r: rectOf([P(land, c0), P(len, c1)]), d, n }], top, TREAD);
  }
  return null;
}

function clearEast(f: InteriorFloor) {
  f.openings = f.openings.map((o) => (o.kind === 'door' && gap(o.at, [410.85, 199.2]) < 0.2 ? { ...o, at: [409.3, 199.2] as XZ, width: 1 } : o));
}

function passStair(plan: Plan) {
  for (const l of plan.links) {
    if (gap(plan.frame.toWorld(l.at[0], l.at[1]), [374.1, 221.4]) > 0.3) continue;
    const k = plan.nearest(...plan.frame.toLocal(372.2, 222.9), 1.2);
    if (k >= 0) l.spot = plan.pt(k);
  }
}

const STOOPS = [375, 398.2], FACE = 191.5, STOOP = 5.6;
const bridged = new Map<number, RAPIER.Collider>();
function bridge(ctx: Ctx) {
  const ph = ctx.physics, body = (ctx.services.player as unknown as { body?: { floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number; collider: RAPIER.Collider } | null } } | undefined)?.body;
  if (!ph || !body) return;
  for (const x of STOOPS) {
    if (bridged.get(x)?.isValid()) continue;
    const first = body.floorAt(x, STOOP + 0.3, FACE - 0.1, 2.5, GROUP.ground | GROUP.static), stoop = body.floorAt(x, STOOP + 0.3, FACE - 0.6, 2.5, GROUP.ground | GROUP.static);
    if (!first || !stoop || STOOP - first.y < 0.3 || Math.abs(stoop.y - STOOP) > 0.05) continue;
    const deep = stoop.y - first.y;
    bridged.set(x, ph.addBox({ x, y: stoop.y - deep / 2, z: FACE - 0.25 }, { x: 2.4, y: deep, z: 0.5 }, 0, ph.tagOf(stoop.collider) ?? undefined));
    refreshQueries(ph);
  }
}
let seen: Ctx | null = null;

function* lay(s: Staging, S: Seating): Generator<void, void> {
  const { plan, y, st, O, R } = s;
  const drops = new Map<Exit, number>(), ups = new Map<Exit, number>(), widths = new Map<Exit, number>(), pins: [Entrance, Exit][] = [];
  const paired = new Map(s.doors().map((d) => [d.e, d]));
  for (const e of R.ents) {
    if (!e?.at || O.floorBehind(R, e) !== s.f) continue;
    const d = paired.get(e) ?? [...paired.values()].find((q) => gap(q.door.at, e.at) < 0.05);
    const x = d?.exit ?? O.exitFor(plan, e);
    if (!x) continue;
    pins.push([e, x]);
    const q = sillAt(S, e);
    if (!q || s.laid.has(x)) continue;
    const rise = y - q[2], a = Math.abs(rise), kind = a <= LEVEL ? 'level' : a <= SILL ? 'sill' : 'none';
    s.laid.set(x, { outY: q[2], inY: y, steps: NONE, kind });
    tellDoorHeight(x, { outY: q[2], inY: y, steps: NONE });
    widths.set(x, d?.width ?? q[3]);
    if (kind === 'sill') ups.set(x, -rise); else if (kind === 'none') drops.set(x, rise);
  }
  bevelEntries(plan, ups);
  if (!drops.size) return;
  pinExits(plan, pins);
  const left = new Map<Exit, string>();
  const wells = yield* sinking(plan, drops, { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs, widths }, left);
  for (const w of wells) {
    const L = s.laid.get(w.exit)!;
    L.kind = 'steps'; L.steps = { n: w.n, riser: w.rise, tread: w.tread, width: w.width };
    tellDoorHeight(w.exit, { outY: L.outY, inY: L.inY, steps: L.steps });
  }
  for (const [x, why] of left) s.laid.get(x)!.why = why;
}

const fix: RestFix = {
  only: Object.keys(SEATING),
  ready({ ctx, b, L, generated, base }) {
    const S = SEATING[b.id], f = groundFloor(L);
    if (!S || !f || seatedOf(f)) return;
    const by = S.floor - (base + f.y);
    if (Math.abs(by) > FURTHEST) return;
    if (Math.abs(by) > 0.005) moveFloors(ctx, b, L, generated, by);
    if (b.id === BUSEY) clearEast(f);
  },
  plan({ R, f, plan }) { if (R.b.id === BUSEY && street(f)) passStair(plan); },
  well: tightWell,
  after(s) {
    seen = s.ctx;
    if (street(s.f) && SEATING[s.R.b.id]) return lay(s, SEATING[s.R.b.id]);
  },
  paired(h) { if (seen && h.R.b.id === BUSEY) bridge(seen); },
  fitted(d, st) { carryOver(d, st.plan, st.y); },
};
export default fix;
