import { wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Staged } from '../ewperf/inwalk-hold.ts';
import type { Walker, Way } from '../ewperf/inwalk-way.ts';
import { endOf } from '../ewperf/raised-steps-way.ts';
import { inRect } from '../geom.ts';
import { MOST_TURN, type Guide, type Leg } from './walkin-fit-way.ts';

interface Fitter {
  fit(d: Doorway, plain: () => boolean, h?: { st?: Staged } | null): boolean;
  floors?: WeakMap<Doorway, Staged>;
  built?: WeakMap<Staged, unknown>;
}

const hooked = new WeakSet<Fitter>();
const wellFor = new WeakMap<object, Well>();

export function keepOpen(w: Well) {
  wellFor.set(w.exit, w);
  const F = (globalThis as { __inwalk?: { fitter?: Fitter } }).__inwalk?.fitter;
  if (!F || hooked.has(F) || typeof F.fit !== 'function') return;
  hooked.add(F);
  const fit = F.fit.bind(F);
  F.fit = (d, plain, h) => {
    const g: Guide | undefined = d.way.guide, was: Leg | undefined = g?.in;
    if (fit(d, plain, h)) return true;
    const well = wellFor.get(d.exit), st = F.floors?.get(d);
    if (!g || !was || !well || !st || !F.built?.has(st)) return false;
    const [ax, az] = d.exit.door.at, [ix, iz] = d.exit.door.n, [x, z] = st.plan.frame.toWorld(ax, az), [ox, oz] = st.plan.frame.toWorld(ax + ix, az + iz);
    if (Math.acos(Math.max(-1, Math.min(1, -((ox - x) * g.out.nx + (oz - z) * g.out.nz)))) > MOST_TURN) return false;
    if (!endOf(well, { ...d.in, reach: 1.2 })) return false;
    const real = F.built.get(st);
    F.built.delete(st);
    g.in = was;
    try { return fit(d, plain, null); } finally { F.built.set(st, real); }
  };
}

const MEANT = 0.6;

export function freeLanding(d: Doorway, st: Staged) {
  const g = d.way.guide, w = g?.in.floor && wellOf(st.plan, d.exit);
  if (!g || !w || !wellFor.has(d.exit) || Object.hasOwn(g, 'carry')) return;
  const end = endOf(w, { ...d.in, reach: 1.2 });
  if (!end || end.through) return;
  const carry = g.carry.bind(g), arrived = g.arrived.bind(g), pad = w.treads[0].r;
  let coming = false;
  g.arrived = (way, into, rel) => { coming = into; arrived(way, into, rel); };
  g.carry = (way: Way, b: Walker, dt: number) => {
    if (way.side < 0 && !g.due && !way.limp) {
      const l = g.in, v = b.vel, speed = Math.hypot(v.x, v.z), toward = speed > 0.3 ? -(v.x * l.nx + v.z * l.nz) / speed : 0;
      if (!way.held || toward > 0.3) coming = false;
      if (!way.held) {
        if (toward < MEANT || !inRect(pad, ...st.plan.frame.toLocal(b.feet.x, b.feet.z))) return false;
      } else if (speed > 0.5 && Math.abs(toward) < MEANT && !coming) {
        way.held = false; g.reset();
        return false;
      }
    }
    return carry(way, b, dt);
  };
}
