import type { Anim, Character, CharactersService } from '../../characters/api.ts';
import { markFall, markLying } from '../../characters/climb/react/blows.ts';
import { pushed, reacting } from '../../characters/climb/bystand/play.ts';
import { showDodge } from '../../characters/climb/react/dodge.ts';
import { showSwing } from '../../characters/climb/react/swing.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';

const ONCE: Partial<Record<Anim, number>> = {
  stagger: 0.6, flinch: 0.6, startle: 1, gasp: 1.6, duck: 1.2, shove: 0.7, apologize: 1.3, hit: 0.5, punch: 0.7,
  handoff: 1.2, receive: 1.2, stumble: 1.1, throw: 0.8, high_five: 0.8, nod: 1, shake_head: 1.1, shrug: 1.2, point: 1.4, look_around: 3.4,
};
export const ONCE_CLIPS = Object.keys(ONCE) as Anim[];
export const onceFor = (a: Anim) => ONCE[a];
const HIT: Partial<Record<Anim, number>> = {};
export const hitAt = (a: Anim, d: number) => HIT[a] ?? d;

export function learnClips(svc: Pick<CharactersService, 'clipInfo'> | undefined) {
  for (const k of ONCE_CLIPS) { const i = svc?.clipInfo?.(k); if (i && !i.loop) { ONCE[k] = i.duration; if (i.impact) HIT[k] = i.impact; } }
}

const looking = new WeakSet<Character>();
const eye = { x: 0, y: 0, z: 0 };
export function express(c: Character, a: Agent, sim: Sim) {
  if (!c.lookAt) return;
  if (a.state === 'hit' && !a.npc) markFall(c, a.anim === 'hit');
  else if (a.state === 'down' && !a.npc && a.anim === 'down' && !a.airborne) markLying(c, a.timer);
  showDodge(c, a.state === 'dodge', a.timer, sim.time);
  showSwing(c, a.anim === 'punch' && a.reaction === 'fight', sim.focus, sim.time);
  const m = a.mind, act = a.reaction ? m!.act : null, at = m && a.state !== 'down' && a.state !== 'hit' ? sim.crowd.gazeOf(a) ?? (act && act.kind !== 'talk' ? act.look : null) : null;
  reacting(c, act?.kind);
  pushed(c, !!act && act.kind === 'bump' && a.anim === 'stagger', act?.px ?? 0, act?.pz ?? 0, act?.n === 3 || act?.n === 4);
  if (at) { eye.x = at.x; eye.y = at.y + 1.6; eye.z = at.z; c.lookAt(eye); looking.add(c); }
  else if (looking.delete(c)) c.lookAt(null);
  const q = m?.cue;
  if (!q) return;
  m!.cue = null;
  if (sim.time - q.at > 0.3) return;
  if (!q.anim) c.impact?.(sim.focus, q.k);
  else c.oneShot?.(q.anim, q.k ? { upper: true, seconds: q.k } : { upper: true });
}
