import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { isCirculation } from '../kinds.ts';
import type { Exit, Plan, PRoom } from '../plan.ts';

export const ELSEWHERE = new Set(['ebisu', 'oozu-ramen', 'skeuwep', 'meat-and-egg-sales-room']);

const key = (s: string | undefined) => (s ?? '').normalize('NFD').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const spot = (at: XZ) => `${at[0].toFixed(1)},${at[1].toFixed(1)}`;

const learned = new Map<string, boolean>();

export const leadsElsewhere = (t: Pick<Business, 'id'>, at: XZ | undefined) => (at && learned.get(spot(at))) ?? ELSEWHERE.has(t.id);
export const forgetDoors = () => learned.clear();

type Find = (id: string) => Business | undefined;
const holder = (r: PRoom, find: Find) => (r.src.tenant ? find(r.src.tenant)?.name ?? r.src.tenant : undefined);
const holds = (r: PRoom, shop: string, find: Find) => { const h = holder(r, find); return h ? key(h) === key(shop) : key(r.src.name) === key(shop); };

export function arrivesElsewhere(P: Plan, x: Exit, shop: string, find: Find) {
  const s = x.land ?? x.spot, r = P.rooms[P.cellRoom[P.grid.idx(s[0], s[1])]] ?? P.rooms[x.door.a];
  if (!r || holds(r, shop, find)) return false;
  if (holder(r, find)) return true;
  if (!isCirculation(r.kind)) return false;
  const next = r.doors.filter((d) => d.b >= 0).map((d) => P.rooms[d.a === r.i ? d.b : d.a]);
  const own = next.some((q) => holds(q, shop, find));
  const shared = r.area > 40 || next.some((q) => !holds(q, shop, find) && (holder(q, find) || isCirculation(q.kind) || q.kind === 'stairs' || q.kind === 'elevator' || q.kind === 'mailroom'));
  return !(own && !shared);
}

export interface DoorHost {
  tenants: Map<string, Business[]>;
  find: Find;
  named(b: Building, e: Entrance, ts: Business[]): string | undefined;
  floorOf(e: Entrance): InteriorFloor;
  exitFor(P: Plan, e: Entrance): Exit | undefined;
}

export function learnShopDoors(R: { b: Building; ents: Entrance[] }, P: Plan, H: DoorHost) {
  const ts = H.tenants.get(R.b.id);
  if (!ts?.length) return false;
  let changed = false;
  for (const e of R.ents) {
    if (!e.name || H.floorOf(e) !== P.floor) continue;
    const shop = H.named(R.b, e, ts), t = shop && ts.find((q) => q.name === shop), x = t && H.exitFor(P, e);
    if (!t || !x) continue;
    const was = leadsElsewhere(t, e.at), now = arrivesElsewhere(P, x, shop!, H.find);
    learned.set(spot(e.at), now);
    if (was !== now) changed = true;
  }
  return changed;
}
