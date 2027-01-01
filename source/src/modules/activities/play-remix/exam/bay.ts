import type { Road } from '../../../../core/data.ts';
import { isStreet, streetUnder, type Route } from '../../packs/roadtrips/routes.ts';
import type { Sites } from '../../sites.ts';

const CLEAR = 2.4, EDGE = 1.15;

export function outerLane(r: Pick<Road, 'width' | 'lanes' | 'oneway' | 'bikeLane' | 'tags'>) {
  const t = r.tags ?? {}, half = r.width / 2, room = r.oneway ? r.width : half;
  const total = Math.max(1, Math.round(Number(r.lanes) || Number(t.lanes) || 2));
  const fit = (n: number) => Math.min(Math.max(1, Math.min(5, Math.floor((room + 0.4) / 2.6))), Math.max(1, Math.round(n)));
  const n = r.oneway ? fit(total) : fit(Math.max(Number(t['lanes:forward']) || 0, Number(t['lanes:backward']) || 0) || Math.max(1, Math.floor(total / 2)));
  const k = !r.oneway && Number(t['lanes:both_ways']) > 0 && room >= (n + 0.5) * 2.6 - 0.2 ? n + 0.5 : n;
  const bike = r.bikeLane ?? Object.entries(t).some(([key, v]) => key.startsWith('cycleway') && /lane|track/.test(v));
  const w = Math.max(2.6, Math.min(Math.min(3.5, Math.max(2.7, (room - (bike ? 1.5 : 0)) / k)), room / k + 0.3));
  return r.oneway ? ((n - 1) / 2) * w : Math.min(Math.max(0.5, half - 0.9), (k - 0.5) * w);
}

export function bayAt(sites: Sites, r: Route, s: number) {
  const q = r.path.sample(s), h = streetUnder(sites, q.at, q.dx, q.dz);
  if (!h || h.road.bridge || h.road.tunnel) return 0;
  const a = r.path.sample(s - 6), b = r.path.sample(s + 14);
  if (a.dx * b.dx + a.dz * b.dz < 0.97) return 0;
  if (sites.geo.roadsNear(q.at[0], q.at[1], 14, isStreet).some((o) => Math.abs(o.dx * q.dx + o.dz * q.dz) < 0.8)) return 0;
  const st = r.at(s), at = Math.min(st.width, h.road.width) / 2 - EDGE;
  return at - Math.max(outerLane(h.road), st.offset) >= CLEAR ? at - st.offset : 0;
}
