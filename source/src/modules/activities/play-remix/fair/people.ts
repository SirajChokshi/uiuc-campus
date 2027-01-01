import { roleGender, type Appearance, type CharactersService } from '../../../characters/api.ts';
import { hostLook, hostName, judgeLook as fairJudge, keeperLook, rivalLook, rivalName, visitorLook as fairVisitor } from '../../packs/quadlife/people.ts';
import { standRole } from '../../play-uniforms/gender.ts';
import { keepLook, type CastLook } from '../persona.ts';
import type { CrowdId } from './kinds.ts';

export { HOST } from '../../packs/quadlife/people.ts';
type Club = { name: string; short?: string };
const full = (c: Club) => ({ name: c.name, short: c.short ?? '' });

export const standLook = (stand: string, i: number): CastLook => keeperLook(stand, 300 + i * 51);

export function hostOf(club: Club, color: string, C?: CharactersService) {
  const name = hostName(full(club));
  return { name, look: keepLook(hostLook(C, { ...full(club), color }), { role: standRole(club.name, club.short), name }, C) };
}

export function rivalOf(foe: { name: string; club: string; short?: string }, C?: CharactersService) {
  const name = rivalName(foe), seed = 5150 + foe.name.length * 13;
  return { name, look: keepLook(rivalLook(C, { ...foe, name }, seed, '#e0402e'), { role: standRole(foe.club, foe.short), name }, C) };
}

export function visitorLook(c: CrowdId, seed: number, club: Club, rival?: { club: string; short?: string } | null): CastLook {
  const plain: Appearance = c === 'sport' ? { outfit: 'athlete' } : c === 'study' ? { outfit: 'casual', backpack: true } : { outfit: 'student', backpack: seed % 2 === 0 };
  const own = full(club), other = rival ? full({ name: rival.club, short: rival.short }) : null;
  return fairVisitor(seed, plain, !roleGender(standRole(own.name, own.short)) && other ? other : own);
}

export const judgeLook = (C?: CharactersService): CastLook => keepLook(fairJudge(C), { role: 'fair judge' }, C);
