import type { Entrance } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { routeOf } from '../door-routes.ts';
import { gap, type HeroExit } from '../hero-spec.ts';
import { point, type Doorway, type PartMaker } from './walkin-api.ts';
import { classifyDoor, DIRECT, GUIDED, type Verdict } from './walkin-survey.ts';
import { surveyDoor } from './walkin-survey-doors.ts';
import { solidOf } from './walkin-cross-parts.ts';
import { connects, walledIn } from './walkin-survey-fit.ts';

interface Body { floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null; free(x: number, y: number, z: number, mask?: number): boolean }
const STILL = GROUP.ground | GROUP.static;
export const verdicts = new WeakMap<HeroExit, Verdict>();

function ownDoor(d: Doorway): Entrance {
  const x = d.exit, own = x.serves ?? x.door;
  if (own === d.door || !own?.at) return d.door;
  const r = routeOf(d.spec, own);
  return (r ? r.exit === x : x.matched) ? own : d.door;
}

const reworked = (d: Doorway) => d.how === 'lead' || gap([d.at.x, d.at.z], d.exit.at.at) > 0.05 || Math.abs(d.at.y - d.exit.at.y) > 0.05;

const make: PartMaker = (w) => {
  const ctx = w.ctx, left = new WeakSet<HeroExit>();
  const body = () => (ctx.services.player as unknown as { body?: Body } | undefined)?.body;

  const outside = (d: Doorway) => {
    const b = body();
    if (!b || w.owner.inside) return undefined;
    for (const r of [0.7, 1, 1.4, 1.8, 2.4]) {
      const p = point(d, r), g = b.floorAt(p.x, d.at.y + GUIDED.rise, p.z, 2 * GUIDED.rise, STILL);
      if (g && b.free(p.x, g.y, p.z, STILL | GROUP.prop)) return g.y;
    }
    return undefined;
  };

  return {
    judge(d) {
      try {
        if (!d.spec.exits.includes(d.exit)) {
          verdicts.set(d.exit, classifyDoor({ along: 0, through: 0, rise: 0, turn: 0, authored: false }));
          return null;
        }
        const v = classifyDoor(surveyDoor(ctx, d.spec, d.exit, ownDoor(d)).facts);
        verdicts.set(d.exit, v);
        if (reworked(d)) { left.add(d.exit); return d; }
        left.delete(d.exit);
        if (v.how === 'loader') return null;
        return v.how === 'guided' ? { ...d, how: 'lead' } : d;
      } catch (e) { console.warn('[walkin] survey', e); return d; }
    },
    fitted(d, load) {
      try {
        const x = d.exit, solid = solidOf(load);
        if (connects(solid, d.in, { x: x.inside.at[0], y: x.inside.y, z: x.inside.at[1] }) === 'shut') {
          verdicts.set(x, { how: 'loader', why: ['inner'], huge: false });
          return null;
        }
        if (left.has(x)) return d;
        const inner = solid.v && d.reachIn > DIRECT.inner + 0.5 ? walledIn(solid, d.at, d.in) : 0;
        const y = outside(d);
        if (y === undefined && inner <= DIRECT.inner) return d;
        const s = surveyDoor(ctx, d.spec, x, ownDoor(d));
        const v = classifyDoor({ ...s.facts, inner, ...(y !== undefined && { rise: d.in.y - y }) });
        verdicts.set(x, v);
        if (v.how === 'loader') return null;
        d.how = v.how === 'guided' ? 'lead' : 'walk';
        return d;
      } catch (e) { console.warn('[walkin] survey', e); return d; }
    },
  };
};
export default make;
