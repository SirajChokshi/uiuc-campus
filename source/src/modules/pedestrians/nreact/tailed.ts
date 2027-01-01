import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';
import { mindOf } from '../reactions/mind.ts';
import { mayFight } from '../peaceful-react/block.ts';
import { pick } from '../util.ts';

const TICK = 0.25, NEAR = 3.2, GLANCE = 4.5, ANSWER = 9;
const HURRY = ['Okay, this is weird.', 'I really have to go.', 'Why are you following me?'];
const ASIDE = ['Go on ahead. Please.', 'You first.', 'After you. Seriously.'];
const ASK = ['Can I help you?', 'Are you following me?', 'Do you need something?', 'Why are you right behind me?'];

interface Tail { a: Agent | null; t: number; off: number; glanced: boolean; quiet: number; pace: Map<Agent, { was: number; until: number }> }
const tails = new WeakMap<Crowd, Tail>();

function behind(c: Crowd, a: Agent, slack = 0) {
  const f = c.f, dx = f.x - a.position.x, dz = f.z - a.position.z, d = Math.hypot(dx, dz);
  if (d > NEAR + slack || d < 0.3 || Math.abs(f.y - a.position.y) > 1.5) return false;
  return (-Math.sin(a.yaw) * dx - Math.cos(a.yaw) * dz) / d < -0.3 + slack * 0.3;
}

const alone = (c: Crowd, a: Agent) => a.state === 'walk' && !a.group && !a.jogger && a.speed > 0.6 && a.speed < 2.6 && c.free(a) && !a.mind?.rider && !a.mind?.talked && c.now >= (a.mind?.cool ?? 0);

export function tailed(c: Crowd) {
  let T = tails.get(c);
  if (!T) tails.set(c, (T = { a: null, t: 0, off: 0, glanced: false, quiet: 0, pace: new Map() }));
  for (const [a, h] of T.pace) if (c.now > h.until || !a.alive) { a.pace = h.was; T.pace.delete(a); }
  const f = c.f;
  if (!f.onFoot || c.sim.wanted > 0 || c.now < T.quiet || c.out.busy?.()) { T.a = null; return; }
  let a = T.a;
  if (a && (!a.alive || !behind(c, a, 1) || (a.state !== 'walk' && a.state !== 'wait' && a.state !== 'cross') || a.mind?.act)) {
    if (!a.alive || a.mind?.act || (T.off += TICK) > 2.5) { T.a = a = null; }
    else return;
  }
  if (!a) {
    if (Math.hypot(f.vx, f.vz) < 0.6) return;
    for (const b of c.sim.agents) if (b.dist < NEAR && alone(c, b) && behind(c, b)) { a = b; break; }
    if (!a) return;
    Object.assign(T, { a, t: 0, off: 0, glanced: false });
  }
  T.off = 0;
  if (a.state !== 'walk' || a.speed < 0.6) return;
  T.t += TICK;
  if (!T.glanced && T.t >= GLANCE) { T.glanced = true; c.gaze(a, f, 2); return; }
  if (T.t < ANSWER || !c.free(a)) return;
  T.a = null; T.quiet = c.now + 20;
  answer(c, T, a);
}

function answer(c: Crowd, T: Tail, a: Agent) {
  const m = mindOf(a), f = c.f;
  m.cool = c.now + 90;
  if (m.courage < 0.35) {
    c.gaze(a, f, 1.5);
    c.say(a, pick(c.rng, HURRY), 'annoyed', true);
    T.pace.set(a, { was: a.pace, until: c.now + 8 });
    a.pace = Math.max(a.pace, 2.9 / (m.errand?.hurry ?? 1));
    return;
  }
  if (m.temper < 0.55) {
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), side = (f.z - a.position.z) * fx - (f.x - a.position.x) * fz > 0 ? -1 : 1;
    for (const s of [side, -side]) {
      const x = a.position.x + fx * 0.8 - fz * s * 1.3, z = a.position.z + fz * 0.8 + fx * s * 1.3;
      if (!c.clear(a, x, z) || !c.spaced(a, x, z, 0.8)) continue;
      const act = c.start(a, 'aside', 3.5, 'idle');
      if (!act) return;
      c.walk(a, act, { x, z }, 1.5);
      c.flash(act, 'shrug');
      c.say(a, pick(c.rng, ASIDE), 'annoyed', true);
      return;
    }
  }
  if (!mayFight()) { const act = c.start(a, 'glance', 3, 'idle'); if (act) { c.flash(act, 'shrug'); c.say(a, pick(c.rng, ASK), 'annoyed', true); } return; }
  const cross = m.temper > 0.75, act = c.start(a, cross ? 'confront' : 'glance', 3, cross ? 'angry' : 'hands_on_hips');
  if (!act) return;
  if (!cross) c.flash(act, 'shrug');
  c.say(a, pick(c.rng, ASK), 'annoyed', true);
}
