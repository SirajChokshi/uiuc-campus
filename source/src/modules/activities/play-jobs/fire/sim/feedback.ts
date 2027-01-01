import { COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import type { Behaviour, Crew, SimEvent, ThreatKind } from '../api.ts';
import { heading } from './mechanics.ts';

const WARNS: Record<ThreatKind, string> = { victim: 'Hurry, get them out!', stakes: 'Running out of time!', hazard: 'It’s about to blow!', spread: 'About to catch!', surge: 'Surge coming!' };

export function simFeedback(crew: Crew, own: Behaviour = {}): Behaviour {
  const sh = crew.shift, paid = new Set<string>();
  let turns = 0, gusts = 0, puff = 0, told = false;
  const spot = (i: number) => crew.spots[i];
  const drift = (i: number) => {
    const w = crew.sim.wind, f = spot(i);
    if (w && f) sh.burst('sparks', { x: f.src.x, y: f.src.y + 1, z: f.src.z }, { count: 12, scale: 1.3, dir: { x: w.toward[0], y: 0.4, z: w.toward[1] } });
  };

  const react = (e: SimEvent): boolean => {
    const sim = crew.sim, why = sim.cause(e);
    if (e.type === 'out') {
      if (sim.cells[e.at].embers && !told) { told = true; sh.panel.callout('Still smouldering!', WARN, 'Keep spraying to finish the embers'); return true; }
      return false;
    }
    if (e.type === 'warn') {
      const f = spot(e.at);
      if (!f || e.what === 'surge') return false;
      if (why === 'wind') { if (sim.wind?.coming === 'gust') sh.panel.callout('Gust coming!', WARN, 'It’ll push the fire along'); else sh.panel.callout('The wind is turning!', WARN, 'Watch where it pushes the fire'); sh.sound('gust', 1, f.src); return true; }
      const who = e.what === 'victim' ? sim.victims.find((v) => sim.active(v) && v.blockers.includes(e.at)) : undefined;
      sh.panel.callout(why === 'flare' ? 'Embers glowing!' : who ? `${who.name} can’t wait!` : WARNS[e.what], WARN, f.spec.label);
      sh.sound(e.what === 'victim' ? 'heartbeat' : 'timer_tick', 0.8); sh.touch?.('warn', 0.5, 150);
      return true;
    }
    if (e.type === 'soaked' && why === 'flare') {
      sh.sound('splash_big', 0.6); sh.cheerUp('Embers drowned', spot(e.at).spec.label); return true;
    }
    if (e.type === 'caught' && why === 'flare') { sh.alarm('Flare-back!', spot(e.at).spec.label, 'notify'); return true; }
    if (e.type === 'caught' && why === 'overflow') { sh.panel.callout('More fire!', WARN, spot(e.at).spec.label); return true; }
    if (e.type === 'cooled' || e.type === 'soaked' || e.type === 'held') {
      const key = `${e.type}${e.at}`;
      if (paid.has(key)) { sh.panel.callout(e.type === 'cooled' ? 'Cooled again' : e.type === 'held' ? 'Held again' : 'Soaked again', e.type === 'held' ? GOOD : COOL, spot(e.at).spec.label, true); return true; }
      paid.add(key);
    }
    return false;
  };

  const hint = () => {
    const sim = crew.sim, aim = crew.aim;
    if (aim && sim.cells[aim.i]?.embers) return 'Keep spraying to drown the embers';
    if (sim.cells.some((c) => c.embers)) return 'Embers! [H] switches back to drown them';
    if (sim.wind?.gusting && sim.chains.some((k) => k.next >= 0)) return 'Gusting! Soak the spot downwind';
    return undefined;
  };

  return {
    ...own,
    tick(dt) {
      own.tick?.(dt);
      const w = crew.sim.wind;
      if (!w || !crew.arrived) return;
      const k = crew.sim.chains.find((q) => q.next >= 0), at = k ? k.from : crew.sim.cells.find((c) => c.lit)?.i ?? -1;
      if (w.turns !== turns) { turns = w.turns; sh.panel.callout('Wind shifted!', WARN, `Now blowing ${heading(w.toward)}`); sh.sound('gust', 1); drift(at); }
      if (w.gusts !== gusts) { gusts = w.gusts; sh.sound('gust', 0.9); drift(at); }
      if ((puff -= dt) <= 0 && k && w.strength > 0.2) { puff = w.gusting ? 0.8 : 3; drift(at); }
    },
    on: (e) => own.on?.(e) || react(e),
    hint: () => own.hint?.() ?? hint(),
    paint(fx) {
      own.paint?.(fx);
      for (const c of crew.sim.cells) {
        const f = spot(c.i);
        if (f && c.soaked > 0 && !c.lit) crew.mark(c, { x: f.src.x, y: f.src.y + 3, z: f.src.z }, 'shield');
      }
    },
  };
}
