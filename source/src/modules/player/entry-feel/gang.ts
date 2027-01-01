import type { Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { Bowl } from './bowl.ts';
import { escape } from './escape.ts';
import { Steady } from './steady.ts';
import { Stick, around, level, markOf, near, next, pointed, stand } from './steer.ts';

const CONE = 1.0, COUNTER_CONE = 0.6;

function usual(F: Field, was: Foe | null) {
  let best: Foe | null = null, score = Infinity;
  for (const f of F.foes) {
    const d = f.dist;
    if (d > (F.guarding ? 7 : 5.5) || (f.astray && f.state === 'approach' && d > 3) || !level(F, f, F.guarding && f === was)) continue;
    const s = d + (f === was ? -1.5 : 0) + (f.up ? 0 : 3) + (f.attacking ? -0.8 : 0);
    if (s < score) { score = s; best = f; }
  }
  return best;
}

export function gangFighting(F: Field): Part {
  const stick = new Stick(F), steady = new Steady(F), bowl = new Bowl(F);
  let owed: Foe | null = null, met: Foe | null = null, metAt = -9, owedAt = -9;
  let since = 9, step = 0, chained = false;
  const due = () => (F.foes[0]?.arena.owed ? owed : null);
  const meet = (f: Foe) => { met = f; metAt = F.ctx.time; };
  const settle = () => {
    if (!F.foes[0]?.arena.owed) owed = null;
    else if (met && F.ctx.time - metAt < 0.1) { owed = met; owedAt = metAt; met = null; }
  };
  F.ctx.events.on('melee:evade', (e) => { if (e.fighter) { meet(e.fighter as Foe); settle(); } });
  F.ctx.events.on('melee:hit', (e) => {
    if (e.by === 'player') { if (e.outcome !== 'stagger' && e.fighter === F.focus && !bowl.bumping) step = 0; return; }
    if (e.outcome !== 'blocked') step = 0;
    else if (e.fighter && !(owed && e.fighter !== owed && F.ctx.time - owedAt < 0.5)) meet(e.fighter as Foe);
  });
  F.ctx.events.on('melee:slip', () => { step = 0; });

  const part: Part & { dodgesLast: true } = {
    dodgesLast: true,
    tick(dt) {
      stick.watch(); settle(); bowl.tick(dt);
      since = F.melee.action === 'attack' ? 0 : since + dt;
    },
    ended(f) { if (f === owed) owed = null; if (f === met) met = null; bowl.ended(f); },

    focus(best, was, dt) {
      stand(F, dt);
      stick.watch(); settle();
      if (!best || !F.guarding || around(F, true) < 2 || best !== usual(F, was)) return steady.take(best);
      return steady.pick(best, was, dt, due(), since, F.ctx.time - owedAt);
    },

    aim(mark, marks, aim, counter) {
      stick.watch(); settle();
      const fresh = stick.fresh, tap = stick.tapped();
      chained = false;
      stick.spend();
      if (around(F, true) < 2 || (mark && (!mark.foe || mark.foe.timid))) return mark;
      if (counter) {
        const own = markOf(F, marks, owed ?? F.foes[0].arena.mark);
        if (!own) return mark;
        return (fresh && pointed(F, marks, own.foe!, aim, COUNTER_CONE)) || own;
      }
      if (!F.guarding) return mark;
      const going = since < 0.55 && step > 0 && step < 3 && F.melee.combo > 0;
      chained = going;
      const held = going ? markOf(F, marks, F.foes[0].arena.mark) : markOf(F, marks, F.focus);
      if (held) return ((going ? fresh : stick.held) ? pointed(F, marks, held.foe!, aim, CONE) : going && tap !== null ? pointed(F, marks, held.foe!, tap, CONE) : null) || held;
      return (stick.held && pointed(F, marks, null, aim, CONE)) || next(F, marks, F.player.yaw) || mark;
    },

    blow(f, m, counter) {
      step = m.heavy ? 3 : (chained ? step : counter ? 1 : 0) + 1; since = 0; owed = null;
      if (f && near(F, f)) steady.take(f);
      return bowl.blow(f, m, counter);
    },

    dodge(d) {
      stick.watch(); stick.spend();
      step = 0;
      return around(F) < 2 ? d : escape(F, d);
    },

    hit: (f, m, o, go) => bowl.hit(f, m, o, go),
    push: (f, p) => bowl.push(f, p),
    struck: (f, m, r) => bowl.struck(f, m, r),
    strays: (f) => bowl.caught(f),
  };
  return part;
}
