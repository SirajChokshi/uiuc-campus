import { treads, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { V3 } from '../../../core/physics.ts';
import { standOn } from '../../characters/hillclimb/walkin-folk-stand.ts';
import { simOf } from '../../pedestrians/hillclimb/walkin-folk-bodies.ts';
import type { PartMaker } from './walkin-api.ts';
import { stairAt, stairUnder, treadUnder, treading, walkUnder } from './walkin-dh-view.ts';

interface Walker { position: V3; inside: string | null; alive: boolean; hurtKind?: unknown; ride?: unknown; cast?: { list: Walker[] } }
interface Mouths { floor(t: { endY: number }, x: number, z: number): number }

const EDGE = 0.6;

export function passageFloor(d: Pick<Passage, 'at' | 'nx' | 'nz' | 'out' | 'in'>) {
  const s = stairAt(d.at.x, d.at.z, d.nx, d.nz, 'authored', d.at.y);
  if (!s) return undefined;
  return (x: number, z: number) => {
    const t = s.along(x, z);
    if (t > s.hi + 1) return d.out.y;
    if (t < s.lo - 1) return d.in.y;
    return s.floor(t);
  };
}

export function streetFloor(x: number, z: number, y: number) {
  const s = stairUnder(x, y, z, EDGE, true);
  if (!s || Math.abs(s.aside(x, z)) > s.half) return y;
  const t = s.along(x, z);
  return t > s.hi ? y : s.floor(t);
}

const make: PartMaker = (w) => {
  const { ctx } = w;
  if (ctx.config?.capture || !ctx.services?.player) return null;
  const H = new Hooks();
  let on = false, cast: { list: Walker[] } | null = null, look = 0;

  const wake = () => {
    on = true;
    standOn(treadUnder);
    treads.of = passageFloor;
    const sim = simOf(ctx);
    if (!sim?.obs) return;
    H.wrap(sim.obs, 'lift', (lift) => (x, z, y) => streetFloor(x, z, lift(x, z, y)));
    const T = sim.classChange?.doors?.through as unknown as Mouths | undefined;
    if (typeof T?.floor === 'function') H.wrap(T, 'floor', (floor) => (t, x, z) => {
      const s = stairUnder(x, t.endY, z, EDGE, true);
      return s && Math.abs(s.aside(x, z)) <= s.half + 0.2 && s.along(x, z) <= s.hi ? s.floor(s.along(x, z)) : floor(t, x, z);
    });
  };
  const rest = () => { if (!on) return; on = false; standOn(null); treads.of = null; H.off(); cast = null; };

  const settle = (dt: number) => {
    if (!ctx.services.interiors?.inside) return;
    if (!cast && (look -= dt) <= 0) {
      look = 1;
      for (const a of simOf(ctx)?.npcs ?? []) { const c = (a.npc?.actor as unknown as Walker | undefined)?.cast; if (c?.list) { cast = c; break; } }
    }
    for (const b of cast?.list ?? []) {
      if (!b.inside || !b.alive || b.hurtKind || b.ride) continue;
      const p = b.position, y = walkUnder(p.x, p.y, p.z) ?? beyond(p);
      if (y !== undefined) p.y += (y - p.y) * Math.min(1, dt * 14);
    }
  };
  const beyond = (p: V3) => {
    const s = stairUnder(p.x, p.y, p.z, EDGE, true);
    return s && s.along(p.x, p.z) < s.lo && Math.abs(s.aside(p.x, p.z)) <= s.half ? s.floor(s.lo) : undefined;
  };

  return {
    rest,
    tick(dt) {
      if (!treading()) { rest(); return; }
      if (!on) wake();
      settle(dt);
    },
  };
};
export default make;
