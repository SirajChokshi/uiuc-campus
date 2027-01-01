import { preferChaser } from '../entry-attack/chasers.ts';
import { Officer, officerProfile, starsOf } from '../entry-attack/drill.ts';
import type { Foe } from '../melee/foe.ts';
import type { MakePart } from './api.ts';

export const cop: MakePart = (field) => {
  const { ctx } = field;
  const known = new WeakMap<Foe, Officer | null>();
  const of = (f: Foe) => {
    if (!f.body.officer) return null;
    let o = known.get(f);
    if (o === undefined) known.set(f, (o = Officer.of(f, ctx)));
    return o;
  };
  return {
    profile: (w, p) => {
      if (p || !w.body.officer || w.timid) return p;
      const stars = starsOf(ctx.services.police?.level);
      return stars ? officerProfile(stars) : p;
    },
    sees: (f, c) => of(f)?.sees(c),
    hit: (f, m, o, next) => { const c = of(f); return c ? c.hit(m, o, next) : next(m, o); },
    aim: (mark, marks, aim, counter) => preferChaser(field, mark, marks, aim, counter),
    feet: (f, g, dt) => { const c = of(f); return c ? c.move(g, dt) : g; },
  };
};
