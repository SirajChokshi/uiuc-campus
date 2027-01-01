import type { Agent } from '../agent.ts';
import { CH } from '../density.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { mindOf, type Traits } from '../reactions/mind.ts';
import { clamp } from '../util.ts';

export function revelry(c: Crowd, a?: Agent) {
  const D = c.sim.demand, late = clamp((D.now[CH.night] - 0.25) / 0.45, 0, 1);
  if (!late) return 0;
  const near = clamp((D.mix(c.f.x, c.f.z)[CH.night] - 0.1) / 0.6, 0, 1);
  return late * (a?.ch === 'night' ? Math.max(near, 0.7) : near);
}

export const draws = (revel: number) => 0.5 + 0.35 * revel;
export const follows = (revel: number) => 0.15 + 0.4 * revel;
export const wadesIn = (t: Traits, revel: number) => t.courage > 0.45 - 0.1 * revel && t.courage + t.temper > 1 - 0.2 * revel;

const WATCHING = new Set<string>(['gape', 'film', 'gawk', 'glance', 'watch']);
export const looking = (c: Crowd, a: Agent) => { const k = a.mind?.act?.kind; return k ? WATCHING.has(k) : c.free(a); };

export type Company = Map<Agent, Agent[]>;
export function companyNear(c: Crowd) {
  const out: Company = new Map();
  for (const a of c.people(c.f.x, c.f.z, 30)) {
    const g = a.group?.members;
    if (g && g.length > 1 && !out.has(a)) { const all = g.slice(); for (const b of all) out.set(b, all); }
  }
  return out;
}
const companyOf = (a: Agent, was: Company) => (a.group && a.group.members.length > 1 ? a.group.members : was.get(a) ?? []);

export function outsider(c: Crowd, revel: number, was: Company, may: (a: Agent) => boolean) {
  const me = c.f;
  let best: Agent | null = null, top = -Infinity;
  for (const a of c.people(me.x, me.z, 20)) {
    if (a.npc || a.timid) continue;
    const m = mindOf(a);
    if (!wadesIn(m, revel) || m.errand?.hurry || !looking(c, a)) continue;
    const d = far(a.position, me.x, me.z);
    const s = m.courage + m.temper - d * 0.06 + (companyOf(a, was).length ? 0.2 : 0) + (m.act ? 0.2 : 0);
    if (s <= top || !may(a) || c.sim.obs.crossesWall(a.position.x, a.position.z, me.x, me.z)) continue;
    top = s; best = a;
  }
  return best;
}

export function companion(c: Crowd, a: Agent, was: Company, may: (a: Agent) => boolean) {
  let best: Agent | null = null, top = 0.7;
  for (const b of companyOf(a, was)) {
    if (b === a || b.npc || b.timid || !b.alive) continue;
    const m = mindOf(b), s = m.courage + m.temper;
    if (s > top && m.courage > 0.35 && !m.errand?.hurry && looking(c, b) && may(b) && far(b.position, a.position.x, a.position.z) < 8) { top = s; best = b; }
  }
  return best;
}
