
import type { Polygon, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { edgeDist, inPoly, inRect, polyArea, rCenter, rd, rectOf, rw } from '../geom.ts';
import { fitNow } from '../climb/beside-plan.ts';
import { coredOf } from '../climb/staircore-plan.ts';
import { inCore } from '../climb/staircore-spec.ts';
import { fittingOf } from '../hero-site.ts';
import { gap, home, levelOf, roomIn, type HeroHop, type HeroLevel, type HeroSpec, type Place } from '../hero-spec.ts';
import { nearestFloor } from '../prepare.ts';
import { handIn, stepOff } from './hop-arrival.ts';

const TWIN = 15;
const OWN = 8;
const BESIDE = 3;
const MOST = 0.5, NEARLY_ALL = 0.8;

interface Hosted { spec: HeroSpec; broken: boolean }
export interface Ride { kind: string; at: XZ }
interface From { plan: { floor: InteriorFloor }; R: { L: InteriorLayout; units: readonly { level: number }[] } }
export interface Handover<H> { h: H; to: Place }

function beside(k: HeroHop): Place {
  if (k.id === 'onward') return k.at;
  const [fx, fz] = yawForward(k.at.yaw);
  return { ...k.at, at: [k.at.at[0] - fx * 0.4, k.at.at[1] - fz * 0.4], yaw: wrapAngle(k.at.yaw + Math.PI) };
}

const shares = new WeakMap<HeroLevel, WeakMap<InteriorFloor, number>>();
export function share(l: HeroLevel, f: InteriorFloor): number {
  let m = shares.get(l);
  if (!m) shares.set(l, (m = new WeakMap()));
  const known = m.get(f);
  if (known !== undefined) return known;
  let rooms: Polygon[] = (f.rooms ?? []).filter((r) => r?.polygon?.[0]?.length && r.kind !== 'void').map((r) => r.polygon);
  if (!rooms.length && f.outline?.[0]?.length) rooms = [f.outline];
  let all = 0, held = 0;
  for (const p of rooms) {
    const a = polyArea(p), b = rectOf(p[0]);
    all += a;
    if (!inRect(l.box, ...rCenter(b), Math.max(rw(b), rd(b)) / 2)) continue;
    const n = a < 30 ? 1 : 6;
    let seen = 0, hit = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = b.x0 + ((i + 0.5) / n) * rw(b), z = b.z0 + ((j + 0.5) / n) * rd(b);
      if (!inPoly(p, x, z)) continue;
      seen++; if (roomIn(l, x, z)) hit++;
    }
    if (seen) held += (a * hit) / seen;
  }
  const s = all > 0 ? held / all : 0;
  m.set(f, s);
  return s;
}

function off(l: HeroLevel, at: XZ) {
  let d = Infinity;
  for (const r of l.rooms) {
    if (!inRect(r.box, ...at, BESIDE)) continue;
    if (inPoly(r.room.polygon, ...at)) return 0;
    d = Math.min(d, edgeDist(r.room.polygon, ...at));
  }
  return d;
}

const leavable = (s: HeroSpec, l: HeroLevel) => !s.exits.length || s.exits.some((x) => x.at.level === l.level)
  || s.hops.some((k) => k.at.level === l.level) || s.stairs.some((k) => k.at.level === l.level || k.to.level === l.level);

export function handover<H extends Hosted>(hosts: readonly H[], L: InteriorLayout, from: number, f: InteriorFloor, { at, kind }: Ride): Handover<H> | null {
  let best: Handover<H> | null = null, score = Infinity;
  const offer = (h: H, to: Place, s: number) => { if (s < score) { score = s; best = { h, to }; } };
  const up = Math.sign(from - f.level), toward = (level: number) => Math.sign(level - f.level) === up;
  const odd = (k: string) => (k === kind ? 0 : 6);

  for (const h of hosts) {
    const spec = h.spec, l = h.broken ? undefined : levelOf(spec, f.level);
    if (!l || !leavable(spec, l)) continue;

    const ends: { to: Place; at: XZ; back: boolean; reach: number; cost: number }[] = [];
    for (const k of spec.hops) {
      if (k.at.level !== l.level || k.to.level === l.level) continue;
      const back = toward(k.to.level), miss = nearestFloor(L, k.to.level).level === from ? 0 : 2;
      if (!k.leave) { ends.push({ to: stepOff(spec, k), at: k.at.at, back, reach: k.kind === kind ? OWN : 0, cost: gap(k.at.at, at) + odd(k.kind) + (back ? miss : 8) }); continue; }
      const d = Math.min(gap(k.at.at, at), gap(k.to.at, at));
      ends.push({ to: beside(k), at: k.at.at, back, reach: d <= TWIN ? Infinity : 0, cost: d + odd(k.kind) + (back ? miss - 2 : 6) });
    }
    for (const s of spec.stairs) for (const [p, q] of [[s.at, s.to], [s.to, s.at]]) {
      if (p.level !== l.level || (coredOf(f) && inCore(spec, p.at) && !inCore(spec, at))) continue;
      const back = toward(q.level);
      ends.push({ to: p, at: p.at, back, reach: kind === 'stairs' ? OWN : 0, cost: gap(p.at, at) + odd('stairs') + (back ? 0 : 8) });
    }
    ends.sort((m, n) => m.cost - n.cost);
    const twin = ends.find((e) => e.back && (e.reach === Infinity || gap(e.at, at) <= e.reach));
    if (twin) { offer(h, twin.to, twin.cost - 100); continue; }
    if (kind === 'elevator' && l.rooms.some((r) => /elev|lift/i.test(r.room.kind) && (inPoly(r.room.polygon, ...at) || edgeDist(r.room.polygon, ...at) < BESIDE))) {
      const own = spec.hops.filter((k) => k.kind === 'elevator' && k.at.level === l.level && k.to.level !== l.level && gap(k.at.at, at) <= OWN).sort((m, n) => gap(m.at.at, at) - gap(n.at.at, at))[0];
      if (own) { offer(h, own.leave ? own.at : stepOff(spec, own), gap(own.at.at, at) - 90); continue; }
    }

    const d = off(l, at), tenant = !!fittingOf(spec)?.only;
    if (d > (tenant ? 0 : BESIDE) || (coredOf(f)?.doors.length && !inCore(spec, at))) {
      if (tenant) continue;
      const rest = spec.hops.some((k) => k.leave && nearestFloor(L, k.to.level) === f);
      if (spec.partial && share(l, f) < (rest ? MOST : NEARLY_ALL)) continue;
    }
    if (coredOf(f)?.doors.length && !inCore(spec, at)) continue;
    const near = ends.find((e) => gap(e.at, at) <= TWIN);
    offer(h, near?.to ?? home(spec, l, at), Math.min(d, 1000));
  }
  return best;
}

let end: <H extends Hosted>(hosts: readonly H[], L: InteriorLayout, from: number, f: InteriorFloor, ride: Ride) => Handover<H> | null = handover;
export const endRides = (f: typeof end) => { end = f; };
export const rideEnds = <H extends Hosted>(hosts: readonly H[], L: InteriorLayout, from: number, f: InteriorFloor, ride: Ride) => end(hosts, L, from, f, ride);

export async function handOver<H extends Hosted>(hosts: readonly H[], prev: From, f: InteriorFloor, ride: Ride | undefined, kept: InteriorFloor | undefined, enter: (h: H, to: Place) => Promise<boolean>): Promise<boolean> {
  fitNow(f);
  const { R, plan: P } = prev;
  if (!ride || !hosts.length || kept === f || R.units.some((u) => u.level === f.level)) return false;
  const w = end(hosts, R.L, P.floor.level, f, ride);
  return !!w && enter(w.h, handIn(w.h.spec, w.to));
}
