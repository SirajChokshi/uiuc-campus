import type { XZ } from '../../../../core/data.ts';
import type { CabbyCar, DrivePhase, DriveState, Hotspot, LiveRide, RideOffer, RideStop } from '../../cabby-core/api.ts';

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export type TripPhase = 'toPickup' | 'boarding' | 'riding' | 'dropoff';
export const onTrip = (p: DrivePhase): p is TripPhase => p === 'toPickup' || p === 'boarding' || p === 'riding' || p === 'dropoff';

export function shown(s: DriveState): DrivePhase {
  switch (s.phase) {
    case 'offline': return s.receipt ? 'receipt' : 'offline';
    case 'toCar': case 'searching': case 'receipt': return s.phase;
    case 'offer': return s.offer ? 'offer' : 'searching';
    case 'toPickup': case 'boarding': case 'riding': case 'dropoff':
      return s.ride ? s.phase : s.receipt ? 'receipt' : s.online ? 'searching' : 'offline';
    default: { const never: never = s.phase; void never; return s.online ? 'searching' : 'offline'; }
  }
}

export function scene(s: DriveState): string {
  const p = shown(s);
  const id = p === 'offer' ? s.offer?.id : onTrip(p) ? s.ride?.offer.id : p === 'receipt' ? s.receipt?.id : '';
  return `${p}:${id ?? ''}`;
}

export const usable = (c: CabbyCar | null | undefined): c is CabbyCar => !!c && !c.blocked;

export type Readiness = 'ready' | 'refused' | 'choose' | 'noCar';
export function readiness(s: DriveState): Readiness {
  if (!usable(s.car)) {
    if (s.cars.some(usable)) return 'choose';
    return 'noCar';
  }
  return s.refusal ? 'refused' : 'ready';
}

export function signature(s: DriveState): string {
  const p = shown(s), c = s.car, r = s.ride;
  const car = c ? [c.id, c.name, c.paint, c.kind, c.blocked ?? '', c.out, c.driving, c.callFee, c.tiers.join(), c.seats, far(c), Math.round(c.health / 10)].join(',') : '-';
  const parts: (string | number | boolean | undefined)[] = [scene(s), s.stopping, s.online];
  if (p === 'offline') parts.push(s.refusal, car, s.cars.map((x) => `${x.id}${x.blocked ?? ''}`).join(), spotsKey(s.hotspots));
  else if (p === 'toCar') parts.push(car);
  else if (p === 'searching') parts.push(car, spotsKey(s.hotspots));
  else if (onTrip(p) && r) parts.push(r.viaDone, gaugesOf(p, r).map((g) => g.name).join(), !!c && !c.driving && p !== 'dropoff');
  return parts.join('|');
}

const spotsKey = (h: readonly Hotspot[]) => h.map((x) => `${x.name}@${Math.round(x.at[0] / 20)},${Math.round(x.at[1] / 20)}x${x.surge.toFixed(1)}`).join(';');

export const far = (c: CabbyCar) => !c.out || (c.distance ?? 0) > 150;

export function eta(sec: number): string {
  if (!Number.isFinite(sec)) return '—';
  if (sec < 55) return `${Math.max(5, Math.ceil(sec / 5) * 5)} s`;
  const m = Math.max(1, Math.round(sec / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}

export function spent(sec: number): string {
  if (!(sec > 0)) return '0 min';
  return sec < 55 ? `${Math.max(1, Math.round(sec))} s` : eta(sec);
}

export const surging = (v: number) => v >= 1.05;
export const surgeText = (v: number) => `${(Math.round(v * 10) / 10).toFixed(1)}×`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function gauge(v: number, all: readonly { value: number }[]): number {
  return clamp01(all.some((g) => g.value > 1.001) ? v / 100 : v);
}
export const grade = (v: number) => (v >= 0.7 ? 'good' : v >= 0.4 ? 'fair' : 'poor');

export function busiest(spots: readonly Hotspot[], me: XZ): Hotspot[] {
  const worth = (h: Hotspot) => (h.surge - 1) * 1000 - Math.max(0, gap(me, h.at) - h.radius) * 0.25;
  return spots.filter((h) => isXZ(h.at)).sort((a, b) => worth(b) - worth(a));
}
export function nearestSpot(spots: readonly Hotspot[], me: XZ): Hotspot | undefined {
  let best: Hotspot | undefined, low = 1200;
  for (const h of spots) { const d = gap(me, h.at); if (d < low) { low = d; best = h; } }
  return best;
}
export const inside = (h: Hotspot, me: XZ) => gap(me, h.at) <= h.radius;

export const target = (p: TripPhase, r: LiveRide): RideStop => (p === 'toPickup' || p === 'boarding' ? r.offer.pickup : r.offer.dropoff);

export function gaugesOf(p: TripPhase, r: LiveRide): LiveRide['gauges'] {
  const g = r.gauges ?? [];
  if (p === 'riding' || p === 'dropoff') return g.slice(0, 4);
  return p === 'toPickup' && g[0] && gauge(g[0].value, g) < 0.98 ? [g[0]] : [];
}

export function headline(p: TripPhase, r: LiveRide): string {
  const who = r.offer.rider.name, group = r.offer.rider.party > 1;
  switch (p) {
    case 'toPickup': return `Picking up ${who}`;
    case 'boarding': return group ? `${who}’s group is getting in` : `${who} is getting in`;
    case 'riding': return `Dropping off ${who}`;
    case 'dropoff': return group ? `${who}’s group is getting out` : `${who} is getting out`;
    default: { const never: never = p; return never; }
  }
}

export const left = (expires: number, window: number) => clamp01(window > 0 ? expires / window : 0);


export function frame(pts: readonly XZ[], w: number, h: number, o: { air?: number; near?: number; far?: number } = {}): { center: XZ; span: number } {
  const ok = pts.filter(isXZ), air = o.air ?? 24, short = Math.max(40, Math.min(w, h));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ok) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!ok.length) x0 = x1 = z0 = z1 = 0;
  const k = Math.min(o.near ?? 1.1, Math.max(o.far ?? 0.12, Math.min(Math.max(30, w - 2 * air) / Math.max(1, x1 - x0), Math.max(30, h - 2 * air) / Math.max(1, z1 - z0))));
  return { center: [(x0 + x1) / 2, (z0 + z1) / 2], span: short / k };
}

export interface Rect { x: number; y: number; w: number; h: number }
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

export function labelAt(x: number, y: number, w: number, h: number, view: Rect, taken: readonly Rect[], r = 14): Rect {
  const cx = Math.min(view.x + view.w - w, Math.max(view.x, x - w / 2)), cy = Math.min(view.y + view.h - h, Math.max(view.y, y - h / 2));
  const tries: Rect[] = [
    { x: x + r, y: cy, w, h }, { x: x - r - w, y: cy, w, h },
    { x: cx, y: y + r, w, h }, { x: cx, y: y - r - h, w, h },
  ];
  let best = tries[0], low = Infinity;
  tries.forEach((t, i) => {
    const out = w * h - overlap(t, view);
    const cost = out * 4 + taken.reduce((n, q) => n + overlap(t, q), 0) + i * 20;
    if (cost < low) { low = cost; best = t; }
  });
  return best;
}

export const clean = (path: readonly XZ[] | null | undefined): XZ[] => (Array.isArray(path) ? path.filter(isXZ) : []);

function nearestIndex(path: readonly XZ[], p: XZ, from = 0): number {
  let best = from, low = Infinity;
  for (let i = from; i < path.length; i++) { const d = gap(path[i], p); if (d < low) { low = d; best = i; } }
  return best;
}

export function split(path: readonly XZ[], me: XZ, o: RideOffer, road: (a: XZ, b: XZ) => XZ[]): { approach: XZ[]; trip: XZ[] } {
  const stops: XZ[] = [o.pickup.at, ...(o.via ? [o.via.stop.at] : []), o.dropoff.at];
  const through = () => stops.slice(1).flatMap((b, i) => road(stops[i], b));
  if (path.length < 2) return { approach: road(me, o.pickup.at), trip: through() };
  const end = path[path.length - 1];
  if (gap(end, o.dropoff.at) > 60 && gap(end, o.pickup.at) < 60) return { approach: [...path], trip: through() };
  if (gap(path[0], o.pickup.at) < 40 && gap(path[0], me) > 60) return { approach: road(me, o.pickup.at), trip: [...path] };
  const i = nearestIndex(path, o.pickup.at);
  return { approach: path.slice(0, i + 1), trip: path.slice(i) };
}

export function ahead(path: readonly XZ[], me: XZ): { rest: XZ[]; off: number } {
  if (path.length < 2) return { rest: [...path], off: path.length ? gap(path[0], me) : Infinity };
  let best = 0, low = Infinity, at: XZ = path[0];
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i], [bx, bz] = path[i + 1], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
    const t = l ? clamp01(((me[0] - ax) * dx + (me[1] - az) * dz) / l) : 0;
    const q: XZ = [ax + dx * t, az + dz * t], d = gap(q, me);
    if (d < low) { low = d; best = i; at = q; }
  }
  return { rest: [at, ...path.slice(best + 1)], off: low };
}

export function feeText(c: CabbyCar, money: (v: number) => string): string {
  if (!(c.callFee > 0) || (c.driving && c.health >= 25)) return '';
  return c.health < 25 ? `${money(c.callFee)} ${c.health < 1 ? 'tow' : 'repair'} to go online` : `${money(c.callFee)} to bring it here`;
}

export function brief(name: string, most = 24): string {
  const s = name.trim();
  if (s.length <= most) return s;
  const cut = s.slice(0, most).replace(/[\s,]+\S*$/, '').replace(/(\s+(and|&|of|for|the|at|on|in|-))+$/i, '');
  return `${cut.length >= 8 ? cut : s.slice(0, most - 1).trimEnd()}…`;
}
