import type { Business, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { dist } from '../graph.ts';
import type { Sites } from '../sites.ts';

export interface Street { doors: (Entrance & { buildingId: string })[]; stops: XZ[] }
interface Services {
  interiors?: object;
  transit?: { stops?(): readonly { at: XZ }[] };
}

export function streetOf(S: Services): Street {
  const sites = (S.interiors as { authoredSites?(): { buildingId: string; name?: string; doors: Entrance[] }[] } | undefined)?.authoredSites?.() ?? [];
  return { doors: sites.flatMap((s) => s.doors.map((d) => ({ ...d, name: d.name || s.name, buildingId: s.buildingId }))), stops: (S.transit?.stops?.() ?? []).map((s) => s.at) };
}

const key = (s = '') => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');

function ownDoors(s: Business, doors: readonly Entrance[], from: XZ): Entrance[] {
  const n = key(s.name);
  if (n.length < 3) return [];
  const mine = (e: Entrance) => { const k = key(e.name); return k === n || (Math.min(k.length, n.length) >= 5 && (k.startsWith(n) || n.startsWith(k))); };
  return doors.filter(mine).sort((a, b) => dist(a.at, from) - dist(b.at, from));
}

const CLEAR = 3.6, STOP = 6.5;

export function besideOwnDoor(sites: Sites, s: Business, buildingId: string, doors: readonly Entrance[], from: XZ, base: (e: Entrance) => XZ, street?: Street): XZ | undefined {
  const built = street?.doors ?? [], own = ownDoors(s, built.filter((d) => d.buildingId === buildingId), from);
  let best: XZ | undefined, low = Infinity;
  for (const [i, e] of (own.length ? own : ownDoors(s, doors, from)).entries()) {
    const [fx, fz] = yawForward(e.yaw), o = base(e);
    const near = (l: readonly XZ[]) => l.filter((d) => dist(d, o) < 20);
    const all = near([e, ...doors, ...built, ...sites.geo.buildingsNear(o[0], o[1], 15).flatMap((b) => sites.entrances(b))].map((d) => d.at));
    const stops = near(street?.stops ?? []), taken = near(sites.shops.map((q) => q.at));
    for (const out of [0, 0.8, -0.6, 1.6]) for (let k = 2.5; k <= 9; k += 0.5) for (const side of [k, -k]) {
      const q: XZ = [o[0] - fz * side + fx * out, o[1] + fx * side + fz * out];
      const cost = dist(q, e.at) + Math.abs(out) + i * 3 + (taken.some((t) => dist(t, q) < CLEAR) ? 4 : 0);
      if (cost >= low || all.some((d) => dist(d, q) < CLEAR) || stops.some((d) => dist(d, q) < STOP)) continue;
      if (sites.blocked(q, 0.4) || sites.onRoadway(q) || !sites.clearLine(o, q)) continue;
      best = q; low = cost;
    }
  }
  return best;
}
