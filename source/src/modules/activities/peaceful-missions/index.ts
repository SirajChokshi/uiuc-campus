import { allows } from '../../../core/peaceful.ts';
import { ENCOUNTER_STEPS, ENCOUNTERS } from './encounters.ts';
import { HOSTILE_STEPS, HOSTILE_WORDS } from '../casey-hostile/words.ts';
import { FRIENDLY, FRIENDLY_STEPS } from './friendly.ts';
import { INTRO, INTRO_STEPS } from './intro.ts';
import { JOB_STEPS, JOBS } from './jobs.ts';
import type { Mission, StepRule, Verdict } from './kinds.ts';
import { OFFER_STEPS, OFFERS } from './offers.ts';
import { PEOPLE, PEOPLE_STEPS } from './people.ts';
import { STORY, STORY_STEPS } from './story.ts';

export type { Mission, Rough, Verdict } from './kinds.ts';

const TABLE = { ...PEOPLE, ...OFFERS, ...FRIENDLY, ...STORY, ...JOBS, ...ENCOUNTERS, ...INTRO };
const STEPS: StepRule[] = [...INTRO_STEPS.filter((s) => s.verdict === 'friendly'), ...STORY_STEPS, ...JOB_STEPS, ...ENCOUNTER_STEPS, ...HOSTILE_STEPS, ...FRIENDLY_STEPS, ...INTRO_STEPS.filter((s) => s.verdict !== 'friendly'), ...OFFER_STEPS, ...PEOPLE_STEPS];
const PREFIXES = Object.keys(TABLE).filter((k) => k.endsWith('*')).map((k) => k.slice(0, -1)).sort((a, b) => b.length - a.length);

const WORDS: [RegExp, Verdict][] = [
  [/(^|[-_:])(fight|fights|brawl|spar|sparring|bout|boxing|boxer|scuffle|duel|melee|punch|fightclub|fight_club|brawler|combat|thugs?|goons?|beatdown|bodyguard|bouncer|tackle)([-_:]|$)/, 'fight'],
  [/(^|[-_:])(theft|thief|steal|stolen|heist|carjack|joyride|joyrider|repo|shoplift|repossession|repossess|thieves|robbery|robber|burglar\w*|hijack\w*|loot|pickpocket|carjacking|smuggl\w*|hotwire|mugg\w*|snatcher|bandits?)([-_:]|$)/, 'theft'],
  [/(^|[-_:])(chase|pursuit|pursuit\w*|patrol|stakeout|sting|takedown|takedowns|prankster|manhunt|bounty|vigilante|roadblock|arrest|suspect|crooks?|criminal|arson\w*)([-_:]|$)/, 'chase'],
  [/(^|[-_:])(getaway|escape|evade|fugitive|evasion)([-_:]|$)/, 'getaway'],
  [/(^|[-_:])(raid|raiders|ambush|assault|siege|raider)([-_:]|$)/, 'raid'],
  [/(^|[-_:])(mayhem|rampage|demolition|smash|vandal\w*|sabotage|kidnap\w*|hitman|assassin|demolition_derby|road_rage)([-_:]|$)/, 'harm'],
  ...HOSTILE_WORDS,
];

const ASKED: [RegExp, Verdict][] = [
  [/\b(fight|fighting|brawl|spar|sparring|punch|knock (him|her|them|out)|beat (him|her|them) up|scuffle|bout|tackle (him|her|them|the (thief|runner|rival))|shove (him|her|them)|hit (him|her|them)|knock (over|down) (the )?(guards?|rivals?)|thugs?|goons?)\b/i, 'fight'],
  [/\b(steal|stealing|thief|thieves|stolen|carjack|heist|loot|joyriders?|repo|repossess\w*|robbery|robbers?|hijack\w*|shoplift\w*|hotwire|pickpocket\w*|break into (the|a|his|her) (car|house|shop|store|van))\b/i, 'theft'],
  [/\b(chase|chasing|pursue|pursuit|takedown|take (him|her|them) down|tail (chip|him|her|them|the)|stakeout|suspect|spin (him|her|them) out|roadblock|take down the|arrest (him|her|them|the)|head (him|her|them) off|cut (him|her|them) off|bounty hunt\w*|vigilante|manhunt)\b/i, 'chase'],
  [/\b(getaway|lose the (police|cops)|shake off|escape the|outrun the (police|cops)|lose the (heat|cruisers)|hide from the (police|cops))\b/i, 'getaway'],
  [/\b(raid|raiders|ambush\w*|siege)\b/i, 'raid'],
  [/\b(ram|ramming|smash|wreck|run over|sabotage|vandal\w*|arson\w*|kidnap\w*|run (him|her|them) over)\b/i, 'harm'],
];

const FRIENDLY_KINDS = new Set(['delivery', 'street_race', 'bike_race', 'tour', 'collectibles', 'taxi', 'dash', 'photo', 'discovery']);
const FRIENDLY_ASKED: [RegExp, Verdict][] = [
  [/\b(chase|chasing) (down )?(the )?(runaway )?(flyers|papers|balloons|leaves|bubbles|rover|kite|time|record|ghost|leader)/i, 'friendly'],
  [/\b(smash|wreck) (the )?(record|time)/i, 'friendly'],
  [/\b(chase bank|punch (bowl|card|line)|fruit punch|fight(ing)? (the )?(fires?|flames?|blaze)|fight song|steal the show|run over to|weekend getaway|escape room)\b/i, 'friendly'],
];

const INNOCENT = /(^|[-_:])(escape[-_]room|fire[-_]?fight\w*|fight[-_]song|food[-_]fight|pillow[-_]fight|snowball[-_]fight|water[-_]fight|boxing[-_]day|punch[-_](bowl|card|line)|fruit[-_]punch|chase[-_]bank|rover[-_]chase|lifeguard[-_]patrol|litter[-_]patrol|weekend[-_]getaway|help[-_]wanted)(?=[-_:]|$)/g;

const listed = (id: string): Verdict | undefined => {
  if (Object.hasOwn(TABLE, id)) return TABLE[id];
  const p = PREFIXES.find((k) => id.startsWith(k));
  return p === undefined ? undefined : TABLE[`${p}*`];
};

export function classify(m: Mission | string): Verdict {
  const id = typeof m === 'string' ? m : m.id, kind = typeof m === 'string' ? '' : m.kind ?? '';
  const v = listed(id), p = Object.hasOwn(TABLE, id) ? undefined : PREFIXES.find((k) => id.startsWith(k));
  if (v && (v !== 'friendly' || p === undefined)) return v;
  const words = (p === undefined ? `${id}-${kind}` : `${id.slice(p.length)}-${kind}`).replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase().replace(INNOCENT, '-');
  for (const [r, w] of WORDS) if (r.test(words)) return w;
  if (v) return v;
  if (FRIENDLY_KINDS.has(kind)) return 'friendly';
  return typeof m === 'string' ? 'friendly' : classifyStep(id, `${m.name ?? ''} ${m.description ?? ''}`);
}

export function classifyStep(id: string, text: string): Verdict {
  for (const s of STEPS) if ((!s.mission || s.mission.test(id)) && s.match.test(text)) return s.verdict;
  let rest = text;
  for (const [r] of FRIENDLY_ASKED) rest = rest.replace(r, ' ');
  for (const [r, w] of ASKED) if (r.test(rest)) return w;
  return 'friendly';
}

export const missionAllowed = (m: Mission | string): boolean => allows('mission') || classify(m) === 'friendly';
export const stepAllowed = (id: string, text: string): boolean => allows('mission') || classifyStep(id, text) === 'friendly';
export const waived = (m: Mission | string): boolean => !missionAllowed(m);

const keepsOn = (m: Mission) => m.kind === 'intro' || m.id.startsWith('story') || m.id.startsWith('intro');

export function planAllowed(m: Mission, steps: readonly { text: string }[], vehicle?: string): boolean {
  if (allows('mission')) return true;
  if (!missionAllowed(m)) return false;
  if (keepsOn(m)) return true;
  return vehicle !== 'police' && steps.every((s) => stepAllowed(m.id, s.text));
}

export function nextStep(id: string, steps: readonly { text: string }[], i: number): number {
  while (i < steps.length && !stepAllowed(id, steps[i].text)) i++;
  return i;
}

export function dropRemoved<T extends Mission>(list: T[]): void {
  if (allows('mission')) return;
  let n = 0;
  for (const a of list) if (missionAllowed(a)) list[n++] = a;
  list.length = n;
}
