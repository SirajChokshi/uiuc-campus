import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout, Spot } from '../api.ts';
import { twinSpot } from '../climb/stack-wells.ts';
import { coreStand, onCoreLanding } from '../climb/staircore-plan.ts';
import { coreDoor } from '../climb/staircore-spec.ts';
import { onWalk, standOf, wellFor } from '../climb/walkstair-plan.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { nearestFloor } from '../prepare.ts';
import { isBackstage, type Plan } from '../plan.ts';
import { clashes } from './leave-ids.ts';
import { land, onwardSpot } from './onward-arrive.ts';
import { backSpot } from './onward-back.ts';

type Tenants = (id: string) => { name?: string } | undefined;
const APART = 3;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fixed = (P: Plan, k: HeroHop) => k.exact || !!coreStand(P, k) || !!wellFor(P.floor, k) || !!twinSpot(P, k);

export function aside(P: Plan, at: XZ, taken: readonly XZ[], label: string, apart = APART): XZ {
  if (!taken.some((q) => gap(q, at) < apart)) return at;
  const r = P.roomAt(at[0], at[1]);
  const ok = (c: number, d: number) => {
    if (!P.free(c) || !P.reach[c]) return false;
    const q = P.pt(c), room = P.rooms[P.cellRoom[c]];
    return room.kind !== 'reserved' && !onWalk(P, q[0], q[1], 0.8) && !onCoreLanding(P, q[0], q[1], 0.8) && !taken.some((t) => gap(t, q) < d);
  };
  const k0 = P.grid.idx(at[0], at[1]), part = P.wings.length && k0 >= 0 && P.free(k0) ? P.flood([k0]) : P.reach;
  for (const d of [apart, 2, 1.2]) {
    let c = P.nearest(at[0], at[1], 12, (q) => P.cellRoom[q] === r && ok(q, d));
    if (c < 0) c = P.nearest(at[0], at[1], 12, (q) => !!part[q] && ok(q, d) && !isBackstage(P.rooms[P.cellRoom[q]].kind) && !clashes(label, P.rooms[P.cellRoom[q]].src.name));
    if (c >= 0) return P.pt(c);
  }
  return at;
}

const lands = new WeakMap<Plan, Map<string, XZ>>();

function landings(P: Plan, L: InteriorLayout, hops: readonly HeroHop[], spec: HeroSpec | null, tenant: Tenants) {
  let out = lands.get(P);
  if (out && hops.every((k) => out!.has(k.id))) return out;
  out = new Map();
  const taken: XZ[] = [];
  for (const k of [...hops.filter((q) => fixed(P, q)), ...hops.filter((q) => !fixed(P, q))]) {
    const w = wellFor(P.floor, k), twin = twinSpot(P, k), at = coreStand(P, k) ?? (w ? P.frame.toLocal(...standOf(w)) : twin ? P.frame.toLocal(...twin) : land(P, L, k, spec, (id) => tenant(id)?.name)?.at);
    if (!at) continue;
    const s = fixed(P, k) ? at : aside(P, at, taken, k.label);
    out.set(k.id, s); taken.push(s);
  }
  lands.set(P, out);
  return out;
}

export function eachSpot(l: { plan: Plan; y: number; R: { L: InteriorLayout } }, k: HeroHop | undefined, host: { spec: HeroSpec } | null, tenant: Tenants, at?: XZ | null, yaw?: number): Spot | null {
  const s = onwardSpot(l, k, host, tenant, at, yaw);
  if (!s || !k || !host || fixed(l.plan, k)) return s;
  const P = l.plan, hops = host.spec.hops.filter((q) => q.leave && nearestFloor(l.R.L, q.to.level) === P.floor);
  if (hops.length < 2) return s;
  const own = landings(P, l.R.L, hops, host.spec, tenant).get(k.id);
  return own ? { ...s, at: P.frame.toWorld(own[0], own[1]) } : s;
}

export function backSpots(P: Plan, L: InteriorLayout, hops: readonly HeroHop[], landed: HeroHop | undefined, spec: HeroSpec | null, tenant: Tenants, here?: XZ): Map<HeroHop, XZ> {
  const out = new Map<HeroHop, XZ>(), taken: XZ[] = [], all = landings(P, L, hops, spec, tenant);
  const mine = landed && hops.includes(landed) ? landed : undefined;
  const order = [...hops.filter((k) => coreDoor(k) || !!twinSpot(P, k)), ...(mine && !coreDoor(mine) && !twinSpot(P, mine) ? [mine] : []), ...hops.filter((k) => k !== mine && !coreDoor(k) && !twinSpot(P, k) && fixed(P, k)), ...hops.filter((k) => k !== mine && !coreDoor(k) && !fixed(P, k))];
  for (const k of order) {
    const q = P.frame.toLocal(...k.to.at), twin = twinSpot(P, k), core = coreStand(P, k) ?? (twin && P.frame.toLocal(...twin));
    const at = core ?? (k === mine && here ? P.frame.toLocal(...here) : all.get(k.id) ?? backSpot(P, k, P.spotAt(q[0], q[1], 40), true));
    if (!at) continue;
    const s = core || k === mine ? at : aside(P, at, taken, k.label, k.exact ? 1.2 : APART);
    out.set(k, P.frame.toWorld(s[0], s[1]));
    taken.push(s);
  }
  return out;
}
