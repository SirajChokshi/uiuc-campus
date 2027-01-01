import type { Building, BuildingPart, XZ } from '../../../core/data.ts';
import { inPoly, overlaps, rd, rectOf, rw } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import type { Site } from './pass.ts';

const SLAB = 0.3;
const THIN = /porch|canopy|chimney|spire|antenna|cupola/;
const HEAVY = /apparatus|fire ?(engine|truck|station|house|department)|ambulance|\btrucks?\b|\bbus(es)?\b|transit/i;
const VEHICLES = /vehicle|fleet|sally ?port|car ?wash|wash (bay|tunnel)|motor pool|car pool|auto(motive)? (repair|service|shop|body)|body shop|drive[ -](in|through)|machinery|tractor|implement|machine shed/i;
const NOT = /bike|bicycle|former|shoe|computer|electronic/i;

export function bayHeight(s: Site, r: PRoom): number {
  const src = r.src, raw = String(src.kind ?? '').toLowerCase();
  if (r.area < 30 || !(r.kind === 'workshop' || r.kind === 'garage' || r.kind === 'storage' || r.kind === 'lab')) return 0;
  const said = `${src.name ?? ''} ${src.use ?? ''}`, has = (re: RegExp) => Array.isArray(src.furnishings) && src.furnishings.some((f) => re.test(f?.item ?? ''));
  const place = `${s.L.name ?? ''} ${s.b.name ?? ''} ${(src.tenant && s.tenant(src.tenant)?.name) || src.tenant || ''}`, host = String(s.L.kind ?? '').toLowerCase();
  if (raw === 'apparatus_bay' || has(/fire_engine|fire_truck|ambulance/)) return 5.5;
  if (raw === 'parking_deck' || raw === 'greenhouse' || NOT.test(said) || (r.kind === 'garage' && s.L.floors.length > 1)) return 0;
  const home = s.use === 'house' || s.use === 'apartments' || /house|apartment|residential|greek/.test(host);
  const bay = raw === 'service_bay' || has(/car_lift|vehicle_lift|tractor|truck|parked_car/) || (r.kind !== 'lab' && (
    VEHICLES.test(said) || (has(/parking_stall/) && r.kind !== 'garage') || (/\bgarages?\b/i.test(said) && r.kind !== 'garage') ||
    ((r.kind === 'workshop' || r.kind === 'garage') && (host === 'auto_shop' || (s.generated && (HEAVY.test(place) || VEHICLES.test(place) || /\bgarages?\b/i.test(place) || (!!src.tenant && s.tenant(src.tenant)?.category === 'auto')))))));
  if (!bay) return 0;
  if (HEAVY.test(`${said} ${place}`)) return 5;
  if (home || /attached|private|two[ -]car/i.test(said)) return 3;
  return 4.5;
}

function roofAt(b: Building, parts: BuildingPart[], x: number, z: number, y: number) {
  if (!parts.length) return b.height;
  const here = parts.filter((q) => inPoly(q.polygon, x, z)).sort((m, n) => (m.minHeight || 0) - (n.minHeight || 0));
  let top = -Infinity;
  for (const q of here) if ((q.minHeight || 0) <= (top > -Infinity ? top + 1 : y + 2)) top = Math.max(top, q.height);
  return top;
}

export function headroom(s: Site, p: Plan, r: PRoom): number {
  const f = p.floor, y = f.y || 0;
  if (f.basement || f.level < 0 || f.under?.length || !(s.b.height > 0)) return 0;
  const box = rectOf(r.src.polygon[0]), pts: XZ[] = [], N = 8;
  for (let u = 0; u < N; u++) for (let v = 0; v < N; v++) {
    const x = box.x0 + ((u + 0.5) / N) * rw(box), z = box.z0 + ((v + 0.5) / N) * rd(box);
    if (inPoly(r.src.polygon, x, z)) pts.push([x, z]);
  }
  if (!pts.length) return 0;
  const parts = (s.b.parts ?? []).filter((q) => q.polygon?.[0] && q.height > 0 && !THIN.test(q.kind ?? ''));
  const tops = pts.map(([x, z]) => roofAt(s.b, parts, x, z, y)).filter((t) => t > -Infinity).sort((m, n) => m - n);
  if (tops.length < pts.length / 2) return 0;
  let h = tops[Math.floor(tops.length * 0.1)] - SLAB - y;
  for (const g of s.L.floors.slice(p.index + 1)) {
    if (g.basement || !(g.y > y) || g.y - y - SLAB >= h) continue;
    const over = g.rooms.filter((q) => q?.polygon?.[0] && q.kind !== 'void' && overlaps(rectOf(q.polygon[0]), box));
    if (over.length && pts.filter(([x, z]) => over.some((q) => inPoly(q.polygon, x, z))).length > pts.length * 0.15) { h = g.y - y - SLAB; break; }
  }
  return h;
}

export function raiseBays(s: Site, p: Plan): PRoom[] {
  const out: PRoom[] = [];
  for (const r of p.rooms) {
    if (r.h >= 5.2 || r.src.space || r.src.home || r.faces || r.look?.height) continue;
    const want = bayHeight(s, r);
    if (want < r.h + 0.3) continue;
    const h = Math.floor(Math.min(want, headroom(s, p, r)) * 20) / 20;
    if (h < r.h + 0.3) continue;
    r.h = h;
    out.push(r);
  }
  return out;
}
