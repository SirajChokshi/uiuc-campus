import { peaceful } from '../../../core/peaceful.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { missionAllowed } from '../peaceful-missions/index.ts';
import type { Person } from '../play-real/api.ts';

const HOSTILE = /\b(foes?|enem(y|ies)|hostiles?|thie(f|ves)|robbers?|burglars?|muggers?|pickpockets?|shoplifters?|carjackers?|joyriders?|suspects?|fugitives?|crooks?|criminals?|bandits?|thugs?|goons?|bull(y|ies)|brawlers?|fighters?|raiders?|pursuers?|stalkers?|pranksters?|saboteurs?|vandals?|hooligans?|villains?|henchm[ae]n|attackers?|aggressors?|intruders?|smugglers?|arsonists?|prisoners?|arrested|custody|detainees?|captives?|opponents?|rivals?|challengers?|antagonists?|copycats?|snatchers?|dodgers?|speeders?|getaway|bounty|bouncers?|enforcers?|assassins?|kidnappers?|hitm[ae]n|sparring|debtors?|repo|chaser|pursuing|chasing|attacker)\b/i;
const INNOCENT = /\b(fire ?fighters?|firefighters?|lifeguards?)\b/i;
const ROUGH_STATE = /^(fight|brawl|attack|chase|pursue|confront|shove|arrest|flee)/;

export const hostileWords = (text: string | undefined) => !!text && HOSTILE.test(text.replace(INNOCENT, ''));

interface Body { state?: string; ped?: { state?: string; reaction?: string } | null; hostile?: boolean; foe?: boolean }

const refused = (ctx: Ctx, a: { id: string; kind?: string }) => {
  const ask = ctx.services?.activities?.allowed;
  try { return ask ? ask.call(ctx.services.activities, a) === false : !missionAllowed(a); } catch { return !missionAllowed(a); }
};

export function hostilePerson(p: Person | null | undefined, ctx: Ctx): boolean {
  if (!p?.alive) return false;
  if (p.role === 'foe' || p.ownFight || hostileWords(p.name)) return true;
  return peaceful() && !!p.activity && refused(ctx, p.activity);
}

export function hostileBody(ctx: Ctx, body: object | null | undefined): boolean {
  if (!body) return false;
  const b = body as Body;
  if (b.hostile || b.foe || ROUGH_STATE.test(b.state ?? '') || ROUGH_STATE.test(b.ped?.reaction ?? '') || ROUGH_STATE.test(b.ped?.state ?? '')) return true;
  const melee = ctx.services?.player?.melee;
  if (!melee) return false;
  try { return !!melee.isFighting?.(b as never) || (!!b.ped && !!melee.isFighting?.(b.ped as never)); } catch { return false; }
}

export function hostileAt(ctx: Ctx, at: V3, name: string): boolean {
  const people = ctx.services?.real?.people;
  if (people) for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p.alive) continue;
    const q = p.position, dx = q.x - at.x, dz = q.z - at.z;
    if (dx * dx + dz * dz > 0.36 || Math.abs(q.y - at.y) > 2) continue;
    if (p.name && p.name !== name && dx * dx + dz * dz > 0.04) continue;
    if (hostilePerson(p, ctx) || hostileBody(ctx, p.actor)) return true;
  }
  const foes = ctx.services?.player?.melee?.hostile;
  if (foes) for (let i = 0; i < foes.length; i++) {
    const q = foes[i].position, dx = q.x - at.x, dz = q.z - at.z;
    if (dx * dx + dz * dz < 0.36) return true;
  }
  return false;
}

export function hostileRun(ctx: Ctx): boolean {
  if (!peaceful()) return false;
  const a = ctx.services?.activities?.active;
  return !!a && refused(ctx, a);
}
