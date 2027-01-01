import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Roads, Stop } from '../packs/jobs/roads.ts';
import { isCarRoad } from '../sites.ts';

const WORTH = 60;
const PACE = 7;

export interface Kerb { at: XZ; yaw: number }

const pins = new WeakMap<Roads, Stop>();
export const pinned = (roads: Roads): Stop | undefined => { const s = pins.get(roads); return s && { ...s }; };

function stopFor(roads: Roads, k: Kerb, like: Stop): Stop {
  const h = roads.sites.geo.nearestRoad(k.at[0], k.at[1], 15, (r) => isCarRoad(r) && r.kind !== 'service');
  const center: XZ = h && h.dist < h.road.width / 2 + 3 ? [h.x, h.z] : k.at;
  return { ...like, lane: k.at, center, yaw: k.yaw, oneway: !!h?.road.oneway, width: h?.road.width ?? like.width, name: h?.road.name || like.name };
}

export function fromRealStart<C extends { start: Stop }>(roads: Roads, c: C, from: XZ, again: (from: XZ) => C | null, first: (c: C) => XZ | null, where: (s: Stop) => Kerb | null): { c: C; extra: number } {
  const more = (q: C) => {
    const to = first(q), k = to && where(q.start);
    if (!to || !k || dist(k.at, q.start.lane) < 6) return { k, d: 0 };
    return { k, d: roads.drive(k.at, to) - roads.drive(q.start.center, to) };
  };
  let m = more(c);
  if (m.k && m.d > WORTH) {
    pins.set(roads, stopFor(roads, m.k, c.start));
    let next: C | null = null;
    try { next = again(from); } finally { pins.delete(roads); }
    if (next) { c = next; m = more(c); }
  }
  return { c, extra: m.d > 30 ? Math.ceil(m.d / PACE) : 0 };
}
