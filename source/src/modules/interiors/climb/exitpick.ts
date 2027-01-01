
import type { Building, Business, Entrance } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { isWayIn } from '../gen/exitseat.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { isCirculation, tenantKind, type Kind } from '../kinds.ts';
import { isBackstage, type Exit, type PRoom, type Plan } from '../plan.ts';

export interface Host {
  tenant(id: string): Business | undefined;
  tenants: Map<string, Business[]>;
  homesIn: Map<string, unknown>;
  result: Map<string, { b: Building; L: InteriorLayout; units: unknown[] }>;
}

const SHUT = new Set<Kind>(['restroom', 'bathroom', 'stairs', 'elevator', 'reserved']);
const PRIVATE = new Set<Kind>(['apartment', 'bedroom', 'dorm', 'living', 'dining_room', 'hall', 'garage', 'locker']);
const COMMON = /resid|apartment|apts|lobby|garage|loading|former|vacant/i;
const KEPT = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791', 'osm:way/621872387']);
const UNFIT = /trash|refuse|garbage|staff only|employees? only/i;

const held = (r: PRoom) => r.src.tenant || undefined;
const landing = (P: Plan, x: Exit) => P.rooms[P.roomAt(...(x.land ?? x.spot))] ?? P.rooms[x.door.a];
const alike = (label: string, t: Business) => (label === t.id ? 3 : Math.max(nameMatch(label, t.name), nameMatch(label, t.brand), nameMatch(label, t.id.replace(/-/g, ' '))));
const strength = (label: string, r: PRoom, host: Host) => {
  const h = held(r);
  if (!h) return 0;
  const t = host.tenant(h);
  return t ? (tenantKind(t) ? alike(label, t) : 0) : alike(label, { id: h, name: h } as Business);
};
const owner = (r: PRoom, host: Host) => { const h = held(r); return h && (host.tenant(h)?.id ?? h.toLowerCase()); };

const tier = (r: PRoom) => (SHUT.has(r.kind) || isBackstage(r.kind) || PRIVATE.has(r.kind) || r.src.unit || r.src.home ? 2 : isCirculation(r.kind) ? 0 : 1);

function fits(door: Entrance, from: PRoom, to: PRoom, host: Host, alone: boolean) {
  if (from === to) return true;
  if (SHUT.has(to.kind) || to.src.home || to.src.kind === 'stage' || to.src.kind === 'pool' || UNFIT.test(to.src.name ?? '')) return false;
  const a = owner(from, host), b = owner(to, host), was = tier(from), now = tier(to);
  if (a && a === b) return now <= was;
  if (now === 0) return !b;
  return was === 1 && now === 1 && ((!a && !b) || (alone && door.kind !== 'storefront'));
}

function sound(P: Plan, x: Exit, straight: boolean) {
  const s = x.land ?? x.spot, k = P.grid.idx(s[0], s[1]);
  if (!P.free(k) || !P.reach[k]) return false;
  if (!straight) return true;
  const { at, n, w } = x.door, dx = s[0] - at[0], dz = s[1] - at[1];
  return !!x.land || Math.abs(dx * n[1] - dz * n[0]) <= Math.max(1.2, w / 2);
}

type Laid = { b: Building; L: InteriorLayout; units: unknown[] };
let laying: Laid | undefined;
export function whileLaying<T>(b: Building, L: InteriorLayout, fn: () => T): T {
  laying = { b, L, units: [] };
  try { return fn(); } finally { laying = undefined; }
}

export function pickExit(P: Plan, door: Entrance | undefined, rank: (x: Exit) => number, host: Host): Exit | undefined {
  if (!door || P.exits.length < 2 || !isWayIn(door)) return undefined;
  try {
    let low = Infinity, tie: Exit[] = [];
    for (const x of P.exits) { const s = rank(x); if (s < low) { low = s; tie = [x]; } else if (s === low) tie.push(x); }
    if (tie.length < 2) return undefined;
    let R = laying?.L.floors[P.index] === P.floor ? laying : undefined;
    if (!R) for (const q of host.result.values()) if (q.L.floors[P.index] === P.floor) { R = q; break; }
    if (!R || R.units.length || host.homesIn.has(R.b.id) || KEPT.has(R.b.id)) return undefined;

    const at = P.frame.toLocal(door.at[0], door.at[1]), off = (x: Exit) => Math.hypot(x.door.at[0] - at[0], x.door.at[1] - at[1]);
    const near = tie.slice().sort((m, n) => off(m) - off(n)), was = landing(P, tie[0]), label = door.name?.trim();
    if (label && !COMMON.test(label)) {
      const best = Math.max(...near.map((x) => strength(label, landing(P, x), host)));
      if (best >= 2) {
        const mine = near.filter((x) => strength(label, landing(P, x), host) === best && (x === tie[0] || sound(P, x, false)));
        const open = mine.filter((x) => tier(landing(P, x)) < 2);
        const keep = open.includes(tie[0]) && landing(P, open[0]) === was && (off(tie[0]) - off(open[0]) < 1.5 || !sound(P, open[0], true));
        const own = (keep ? tie[0] : open[0]) ?? (tier(was) === 2 ? mine.find((x) => !SHUT.has(landing(P, x).kind)) : undefined);
        if (own) return own;
      }
    }
    const alone = (host.tenants.get(R.b.id)?.filter((t) => tenantKind(t)).length ?? 0) <= 1;
    return near.find((x) => x === tie[0] || (off(tie[0]) - off(x) >= 1.5 && fits(door, was, landing(P, x), host, alone) && sound(P, x, true)));
  } catch { return undefined; }
}
