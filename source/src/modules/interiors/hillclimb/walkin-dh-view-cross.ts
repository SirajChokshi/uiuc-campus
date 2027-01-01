import type { Way } from '../../../core/hillclimb/walkin-way.ts';
import type { Load } from '../hero.ts';
import { along, aside, point, type Doorway } from './walkin-api.ts';
import { landOutside, Plan, type Outside, type Probe } from './walkin-cross-fit.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { settleWay } from './walkin-dh-stoop-way.ts';
import { stairs } from './walkin-dh-view-hook.ts';
import { anyStairs, layOver, liftOff, reachOver, stairAt, stairOn, type Stair } from './walkin-dh-view.ts';

type Frame = Pick<Doorway, 'at' | 'nx' | 'nz'>;

export const stairFor = (d: Frame): Stair | null => (anyStairs() ? stairAt(d.at.x, d.at.z, d.nx, d.nz, 'authored', d.at.y) : null);

export function outOver(d: Doorway, probe: Probe, lean: number, least: number): Outside | null | undefined {
  const s = stairFor(d);
  if (!s) return undefined;
  const need = reachOver(s, d.at.x, d.at.z, d.nx, d.nz).out;
  if (need <= 0.7) return undefined;
  const o = landOutside(d, probe, lean, Math.max(least, need));
  if (o) return o;
  const t = Math.max(need, 0.8), p = point(d, t, 0, s.f.outY), y = probe.floor(p.x, p.y + 0.5, p.z, 1) ?? p.y;
  return probe.free(p.x, y, p.z) || probe.free(p.x, y + 0.25, p.z) ? { out: t, side: 0, floor: y, half: Math.max(0, Math.min(0.3, s.half - 0.4)) } : null;
}

export { leaveSteps } from './walkin-dh-view.ts';
const looked = new WeakMap<Way, { v: number; a: Way['a'] }>();

export function overSteps(d: Doorway, w: Way, load?: Load, again = false) {
  if (!anyStairs() && !stairOn(w)) { if (!again) settleWay(d, w, load); return; }
  const L = looked.get(w);
  if (again && L && L.v === stairs.version && L.a === w.a) return;
  const s = stairFor(d);
  looked.set(w, { v: stairs.version, a: w.a });
  if (!s) { liftOff(w); settleWay(d, w, load); return; }
  layOver(w, s, (x, y, z) => {
    const a = along(d, x, z), o = aside(d, x, z);
    if (a > 0 || !load) return y;
    const P = new Plan(d, solidOf(load), y, a - 0.3, a + 0.3, o - 0.3, o + 0.3), c = P.cell(a, o);
    return P.open(c, 0.28) && Math.abs(P.floor[c] - y) < 0.3 ? P.floor[c] : undefined;
  });
  if (w.a !== d.out) { d.out = w.a; d.reachOut = w.out; }
  if (w.b !== d.in) { d.in = w.b; d.reachIn = w.in; }
  looked.get(w)!.a = w.a;
}

export const onSteps = (w: Way, p: { x: number; y: number; z: number }) => !!stairOn(w)?.holds(p.x, p.y, p.z, 0.3);
