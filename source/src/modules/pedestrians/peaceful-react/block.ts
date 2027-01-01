import { allows } from '../../../core/peaceful.ts';
import { HOSTILE_ACT } from '../../activities/casey-hostile/acts.ts';
import { borrowSuspects } from './borrow.ts';
import type { Agent } from '../agent.ts';
import type { Ped, Reaction } from '../api.ts';
import type { Brawls } from '../melee/api.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Act } from '../reactions/mind.ts';

export const mayFight = () => allows('fight');

const ROUGH: ReadonlySet<string> = new Set<Reaction>(['confront', 'shove', 'intervene', 'fight']);
const NAMED = /fight|brawl|shove|punch|scuffle|confront|attack|aggress|retaliat|rematch|argue|threat|taunt|grapple|tackle/i;

export const aggressive = (kind: string) => ROUGH.has(kind) || NAMED.test(kind) || HOSTILE_ACT.test(kind);

export function calmAct(act: Act) {
  if (mayFight()) return true;
  if (aggressive(act.kind) || borrowSuspects(act.kind)) return false;
  if (act.kind === 'bump' || act.kind === 'startle' || act.kind === 'rise') act.n = 0;
  return true;
}

export function brushPast(c: Crowd, a: Agent, nx: number, nz: number, on: number) {
  const act = c.start(a, 'bump', 0.3, 'idle');
  if (!act) return;
  const side = nx * c.f.vz - nz * c.f.vx > 0 ? -1 : 1, x = a.position.x - nz * side * 0.9, z = a.position.z + nx * side * 0.9;
  if (on > 0 && c.mobile(a) && c.clear(a, x, z)) c.walk(a, act, { x, z }, 1.6);
  c.cue(a, null, 0.5);
  act.n = 0;
}

export function guardBrawls(s: Brawls) {
  if (mayFight()) return false;
  const attach = s.attach.bind(s);
  s.attach = (h) => attach(h && { ...h, start: (b, p) => mayFight() && h.start(b, p) });
  const later = s as Brawls & { squareUp?(ped: Ped, reported: number): boolean; opened?(ped: Ped, at: number): void };
  const up = later.squareUp?.bind(s), opened = later.opened?.bind(s);
  if (up) later.squareUp = (p, n) => mayFight() && up(p, n);
  if (opened) later.opened = (p, n) => { if (mayFight()) opened(p, n); };
  return true;
}
