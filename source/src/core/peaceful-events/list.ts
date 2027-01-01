import { allows, type Rough } from '../peaceful.ts';
import { borrowEvent } from './borrow.ts';

interface Told {
  level?: number; searching?: boolean; beat?: string; state?: string; phase?: string; losing?: boolean;
  seconds?: number; person?: unknown; offence?: { person?: unknown }; source?: string; reaction?: string; kind?: string;
  stolen?: boolean; glance?: boolean;
}
interface Rule {
  what: Rough;
  keeps?: (e: Told) => boolean;
  calm?: (e: Told) => Told;
}

const BLOWS = new Set(['fight', 'melee', 'punch', 'shove', 'police', 'tackle', 'brawl']);
const ROUGH = new Set(['confront', 'shove', 'fight', 'intervene', 'report']);
const fight: Rule = { what: 'fight' }, police: Rule = { what: 'police' }, theft: Rule = { what: 'theft' };
const harm: Rule = { what: 'harm' }, chase: Rule = { what: 'mission' };
const blow: Rule = { what: 'harm', keeps: (e) => !BLOWS.has(e.source ?? '') };

export const BLOCKED: ReadonlyMap<string, Rule> = new Map<string, Rule>([
  ['player:attack', fight],
  ['melee:engage', fight],
  ['melee:swing', fight],
  ['melee:windup', fight],
  ['melee:hit', fight],
  ['melee:miss', fight],
  ['melee:dodge', fight],
  ['melee:evade', fight],
  ['melee:knockdown', fight],
  ['melee:ko', fight],
  ['melee:slip', fight],
  ['melee:puff', fight],
  ['melee:fall', fight],
  ['ped:react', { what: 'fight', keeps: (e) => !ROUGH.has(e.reaction ?? '') }],

  ['ped:hit', harm],
  ['ped:struck', harm],
  ['player:damaged', blow],
  ['player:knocked', blow],
  ['real:offence', { what: 'harm', keeps: (e) => !e.person }],
  ['real:verdict', { what: 'harm', keeps: (e) => !e.offence?.person }],

  ['police:crime', police],
  ['police:level', { what: 'police', keeps: (e) => e.level === 0 }],
  ['police:search', { what: 'police', keeps: (e) => e.searching === false }],
  ['police:callers', police],
  ['police:struck', police],
  ['police:tactic', police],
  ['police:moment', police],
  ['police:evade', police],
  ['police:busted', police],
  ['police:cited', police],
  ['takedown:engaged', police],
  ['takedown:hit', police],
  ['takedown:pitwarn', police],
  ['takedown:pit', police],
  ['takedown:holding', police],
  ['takedown:pinned', police],
  ['takedown:boxed', police],
  ['traffic:react', { what: 'fight', keeps: (e) => e.kind !== 'rage' }],

  ['pursuit:start', chase],
  ['pursuit:case', chase],
  ['pursuit:phase', { what: 'mission', keeps: (e) => e.phase === 'idle' }],
  ['pursuit:choice', chase],
  ['pursuit:suspicion', chase],
  ['pursuit:timing', chase],
  ['pursuit:roadblock', { what: 'mission', keeps: (e) => e.state === 'cleared' }],
  ['pursuit:backup', { what: 'mission', keeps: (e) => e.state === 'left' }],
  ['pursuit:trick', chase],
  ['pursuit:losing', { what: 'mission', keeps: (e) => e.losing === false }],
  ['pursuit:lead', chase],
  ['pursuit:bail', chase],
  ['pursuit:caught', chase],

  ['vehicle:carjack', { what: 'theft', keeps: (e) => e.beat === 'end' }],
  ['vehicle:breakin', theft],
  ['vehicle:bailout', harm],
  ['vehicle:approach', { what: 'theft', keeps: (e) => e.seconds === 0 }],
  ['vehicle:enter', { what: 'theft', calm: (e) => (e.stolen ? { ...e, stolen: false } : e) }],
  ['skate:collide', { what: 'harm', calm: (e) => (e.glance ? e : { ...e, glance: true }) }],
]);

export function blocked(name: string, payload: unknown) {
  const r = BLOCKED.get(name);
  if (payload && !allows('theft') && borrowEvent(name, payload)) return true;
  return !!r && !r.calm && !allows(r.what) && !r.keeps?.((payload ?? {}) as Told);
}

export function calmed<T>(name: string, payload: T): T {
  const r = BLOCKED.get(name);
  return r?.calm && payload && !allows(r.what) ? (r.calm(payload as Told) as T) : payload;
}
