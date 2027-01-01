import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import { line } from '../chatter.ts';
import { calm, far, type Crowd } from '../reactions/crowd.ts';
import { mindOf, type Traits } from '../reactions/mind.ts';
import { pick } from '../util.ts';
import { coverTheftOff } from '../../vehicles/peaceful-cover/off.ts';

const REACH = 16;
const SHOCK = ['Did they just steal that car?!', 'Hey! That\'s not your car!', 'Somebody stop them!', 'Whoa, did you see that?'];
const BIKE = ['Hey, that\'s somebody\'s ride!', 'Seriously? Right off the bike?'];

export type Answer = 'flee' | 'back' | 'film' | 'shout' | 'gape' | 'ignore';

export function answerTo(t: Traits, d: number, light: boolean, roll: number): Answer {
  const nerve = t.courage + (roll - 0.5) * 0.3 + (light ? 0.3 : 0) + (d - 8) * 0.02;
  if (nerve < 0.3) return 'flee';
  if (d > 10 && roll > 0.4 + t.nosy * 0.6) return 'ignore';
  if (nerve < 0.5 || (d < 5 && nerve < 0.75)) return 'back';
  if (t.temper > 0.7 && nerve > 0.6) return 'shout';
  return t.nosy > 0.5 ? 'film' : 'gape';
}

export function sawTheft(c: Crowd, v: Vehicle) {
  if (coverTheftOff()) return;
  if (c.f.inside) return;
  const { x, y, z } = v.position, light = v.kind === 'bike' || v.kind === 'scooter', at = v.position;
  c.host.quiet(3);
  let films = 0, shouts = 0, spoke = false;
  const speak = (a: Agent, text: string, kind: 'annoyed' | 'panic') => {
    if (spoke) return;
    spoke = true;
    c.after(2.6, a, () => { if (a.alive && c.every('theftSay', 6)) c.say(a, text, kind); });
  };
  for (const a of c.people(x, z, light ? 10 : REACH, y)) {
    const p = a.position, d = far(p, x, z);
    if (a.npc || !calm(a.state) || c.sim.obs.crossesWall(p.x, p.z, x, z)) continue;
    const m = mindOf(a);
    c.gaze(a, at, 4);
    if (!c.free(a)) continue;
    let w = answerTo(m, d, light, c.rng());
    if (w === 'film' && films >= 2) w = 'gape';
    if (w === 'shout' && shouts >= 1) w = 'gape';
    if (w !== 'ignore' && w !== 'flee' && c.sim.net.roadAt(p.x, p.z, 0.3, false)) w = light ? 'ignore' : 'flee';
    if (w === 'ignore') continue;
    if (w === 'film') films++;
    if (w === 'shout') shouts++;
    const choice = w;
    c.after(0.25 + d * 0.04 + c.r(0, 0.4), a, () => {
      if (!a.alive || a.mind?.act || !calm(a.state) || a.state === 'cross') return;
      if (choice === 'flee') { m.panic = 0.25; c.flee(a, x, z, c.r(4, 7)); speak(a, line(c.rng, 'flee'), 'panic'); return; }
      if (a.state === 'sit') return;
      const act = choice === 'film' ? c.start(a, 'watch', c.r(6, 10), 'film', { show: 'phone' })
        : choice === 'shout' ? c.start(a, 'watch', c.r(3.5, 5), 'angry')
        : c.start(a, choice === 'back' ? 'avoid' : 'watch', c.r(3, 5.5), 'idle');
      if (!act) return;
      if (choice === 'back') { c.flash(act, 'startle'); c.retreat(a, act, x, z, Math.max(2, 8 - d), 2.6); }
      else c.flash(act, choice === 'shout' ? 'point' : 'gasp');
      if (choice === 'shout' || choice === 'gape') speak(a, pick(c.rng, light ? BIKE : SHOCK), 'annoyed');
      else if (choice === 'film') speak(a, 'film', 'annoyed');
    });
  }
}
