import type { Feet } from '../brawl/api.ts';
import { bear, unbear } from '../entry-attack/carriage.ts';
import { clamp } from '../melee/rules.ts';
import type { Foe } from '../melee/foe.ts';
import type { MakePart } from './api.ts';

interface Held { who: object | null; rested: boolean; feet: Feet }

export const styles: MakePart = (F) => {
  const held = new Map<Foe, Held>();
  const habits = (f: Foe) => { const h = f.mind?.read.habits; return h?.on && !f.body.officer ? h : null; };
  const bind = (f: Foe, o: Held) => {
    const h = habits(f), who = f.doll.pose;
    if (o.who && (o.who !== who || !h)) { unbear(o.who); o.who = null; }
    if (h && who) { bear(who, h); o.who = who; }
  };
  return {
    joined(f) {
      if (f.timid || f.body.officer) return;
      const o: Held = { who: null, rested: false, feet: { keep: 1.5, drift: 0, pace: 1 } };
      held.set(f, o); bind(f, o);
    },
    ended(f) { const o = held.get(f); if (o?.who) unbear(o.who); held.delete(f); },
    tick() {
      for (const [f, o] of held) {
        bind(f, o);
        const h = habits(f);
        if (!h) continue;
        if (f.state === 'recover') o.rested = true;
        else if (o.rested && f.state === 'circle') { o.rested = false; if (h.tired && f.crowd < 2) f.wait *= h.rest; }
        else if (f.state !== 'strike') o.rested = false;
      }
    },
    feet(f, g) {
      const h = habits(f), o = held.get(f), T = f.mind?.tactics;
      if (!g || !h || !o || !T || F.inside || f.closing || f.exposed > 0 || f.crowd > 1 || T.feinting || T.mending || (f.arena.owed && f.arena.mark === f)) return g;
      let keep = g.keep + h.keep, still = 1;
      if (h.mood === 'winded' || h.mood === 'shake') { keep = f.dist; still = 0; }
      else if (h.mood === 'clam') still = 0.4;
      else if (h.mood === 'bait') { keep = Math.min(keep, 1.5); still = 0.5; }
      else if (h.mood === 'flee') keep = Math.max(keep, 2.5);
      else if (!h.keep) return g;
      const out = o.feet, ahead = g.ahead ?? 0;
      out.keep = keep; out.pace = g.pace; out.drift = g.drift * still;
      if (still === 0) out.ahead = 0;
      else if (Math.abs(keep - g.keep) < 0.05) out.ahead = g.ahead;
      else {
        const gap = f.dist - keep, me = f.arena.me, p = f.position, d = f.dist || 1;
        let v = Math.abs(gap) < 0.1 ? 0 : clamp(gap * 3, h.mood === 'flee' ? -2.4 : -1.5, 1.8);
        if (v < 0 && f.room(p, (p.x - me.x) / d, (p.z - me.z) / d, 0.8) < 0.6) v = Math.max(ahead, 0);
        out.ahead = v;
      }
      return out;
    },
  };
};
