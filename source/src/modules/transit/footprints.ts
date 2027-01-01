import type { Building, XZ } from '../../core/data.ts';
import { ringArea, type Geo } from '../../core/geo.ts';
import { rect, type Blob } from './clutter.ts';
import type { Stop } from './network.ts';
import { pose, type Path } from './path.ts';

export interface Footprint extends Blob { id: string }

const SHED = /^(other|yes|canopy|roof|shelter|shed|hut)$/i;
const REACH = 30;

function box(ring: XZ[]): Blob {
  let best: Blob | null = null;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const l = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
    if (l < 0.3) continue;
    const ux = (ring[i][0] - ring[j][0]) / l, uz = (ring[i][1] - ring[j][1]) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * ux + z * uz, v = z * ux - x * uz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const hu = (u1 - u0) / 2, hv = (v1 - v0) / 2, u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    if (best && hu * hv >= best.hu * best.hv) continue;
    const x = u * ux - v * uz, z = u * uz + v * ux;
    best = hu >= hv ? rect(x, z, ux, uz, hu, hv) : rect(x, z, -uz, ux, hv, hu);
  }
  return best ?? rect(ring[0][0], ring[0][1], 1, 0, 0, 0);
}

function shelterShaped(b: Building): Blob | null {
  if (b.name || b.landmark || b.interiorId || b.parts?.length || b.entrances?.some((e) => !e.inferred) || !SHED.test(b.kind ?? '') || b.height > 4) return null;
  const ring = b.polygon[0], area = Math.abs(ringArea(ring));
  if (area < 3 || area > 60) return null;
  const o = box(ring);
  return o.hv > 0.5 && o.hv < 1.8 && o.hu < 10 && o.hu > o.hv * 1.3 ? o : null;
}

const q = pose();

export function abreast(path: Path, s0: number, f: Blob): number | null {
  let at = s0, near = Infinity;
  for (let k = -REACH - 15; k <= REACH + 15; k += 0.5) {
    if (!path.loop && (s0 + k < 0 || s0 + k > path.length)) continue;
    path.at(path.wrap(s0 + k), q);
    const e = Math.hypot(f.x - q.x, f.z - q.z);
    if (e < near) { near = e; at = s0 + k; }
  }
  path.at(path.wrap(at), q);
  const rx = f.x - q.x, rz = f.z - q.z, side = rz * q.dx - rx * q.dz;
  return side > 1.5 && side < 22 && Math.abs(rx * q.dx + rz * q.dz) < 3 && Math.abs(f.ux * q.dx + f.uz * q.dz) > 0.6 ? at : null;
}

function share(stops: Iterable<Stop>, geo: Geo, fits: (s: Stop, o: Blob) => boolean) {
  const owned = new Map<string, { stop: Stop; d: number; o: Blob }>();
  for (const stop of stops) {
    if (stop.data.shelter === false) continue;
    const [ax, az] = stop.data.at;
    for (const b of geo.buildingsNear(ax, az, REACH)) {
      const o = owned.get(b.id)?.o ?? shelterShaped(b);
      if (!o) continue;
      const d = Math.hypot(o.x - ax, o.z - az);
      if (d <= REACH && d < (owned.get(b.id)?.d ?? Infinity) && fits(stop, o)) owned.set(b.id, { stop, d, o });
    }
  }
  const out = new Map<Stop, Footprint[]>();
  for (const [id, { stop, o }] of [...owned].sort((m, n) => m[1].d - n[1].d)) out.set(stop, [...(out.get(stop) ?? []), { ...o, id }]);
  return out;
}

export function nearbyFootprints(stop: Stop, geo: Geo): Footprint[] {
  return share([stop], geo, () => true).get(stop) ?? [];
}

export function ownFootprints(stops: Stop[], geo: Geo) {
  const owned = share(stops, geo, (s, o) => { const c = s.calls[0]; return !!c && abreast(c.pattern.path, c.pattern.calls[c.i].s + 4, o) !== null; });
  for (const s of stops) s.footprints = owned.get(s);
}
