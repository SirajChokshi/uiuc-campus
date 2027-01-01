import type { Rough } from '../../../core/peaceful.ts';
import { LINES, type Topic } from '../../pedestrians/chatter.ts';
import { BARKS, type Bark } from '../../pedestrians/reactions/lines.ts';
import { friendlyNow, keptLine, type Friendly } from './friendly.ts';
import { may } from './sounds.ts';

import { borrowNear } from '../../../core/peaceful-keys/borrow.ts';
import { borrowBlame } from '../../../core/peaceful-theft/borrow.ts';

const TOPICS: Partial<Record<Topic, Rough>> = { flee: 'harm', hit: 'harm', recover: 'harm', witness: 'harm', police: 'police' };
const ROUGH_BARKS: Partial<Record<Bark, Rough>> = {
  shoved: 'fight', confront: 'fight', shoveBack: 'fight', backOff: 'fight', intervene: 'fight', standUp: 'fight', fight: 'fight',
  backDown: 'fight', beaten: 'fight', refuse: 'fight', bowled: 'harm', skated: 'harm', tendVictim: 'harm', spread: 'harm', uneasy: 'harm',
  report: 'police', siren: 'police', chase: 'police', wary: 'police', avoid: 'police', pointOut: 'police', fleeWanted: 'police',
};

const norm = (t: string) => t.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

const KNOWN = new Map<string, Rough>();
for (const k of Object.keys(TOPICS) as Topic[]) for (const t of LINES[k]) KNOWN.set(norm(t), TOPICS[k]!);
for (const k of Object.keys(ROUGH_BARKS) as Bark[]) for (const t of BARKS[k]) KNOWN.set(norm(t), ROUGH_BARKS[k]!);

const WORDS: [RegExp, Rough][] = [
  [/\b(punch(ed|ing|es)? (you|him|her|them|me|in the)|punched|punching|uppercut|knock(ed|ing)? (you|him|her|them|me) (out|down|flat)|beat(ing)? (you |him |her |them |me )?up|kick(ed|ing)? (you|him|her|them|me)|(fight|fights|fighting)|brawl\w*|fists?|shov(e|ed|ing)|tackle (him|her|them)|put 'em up|you asked for (it|this)|you picked the wrong|come at me|back off|(i'll|gonna|going to) (end|hurt|kill|smash|crush|destroy) (you|him|her|them)|you're (dead|gonna pay)|you'll pay for|make (you|him|her|them) pay|want some of this|take (him|her|them) down|break it up|teach (you|him|her|them) a lesson|sparring)\b|\bget (him|her|them)!/, 'fight'],
  [/\b(kill(s|ed|ing|er)?|murder\w*|stab(s|bed|bing)?|shoot(ing)? (you|him|her|them|me)|guns?|gunfire|gunshots?|weapons?|knives|blood|bleeding|ow+|ouch|a+gh+|argh|that (really )?hurt|it hurts|you hit me|hit (me|him|her|them)|(ran|run) (me|him|her|them|you) over|don't hurt|leave (me|him|her|them) alone|stay away from me|(somebody|someone) help|everybody run|run for your|gonna die|(are you|anybody|is he|is she) hurt)\b|(^|[.!?] )help( me)?!|\bmy (leg|arm|nose|ribs|jaw)!/, 'harm'],
  [/\b(suspects?|perp|perpetrator|in pursuit|pursu(e|ing|it)|all units|(send|need|request\w*|call\w*) backup|backup (is|units|on)|roadblocks?|under arrest|arrest(ed|ing)?|handcuff\w*|cuff (him|her|them)|busted|wanted level|most wanted|hands up|hands where|get on the ground|get down on the ground|pull over now|pull over, police|police,? pull over|pull the vehicle over|step out of the vehicle|lose (the|your) (cops|police|tail)|cops|police chase|car chase|(call(ing)?|get) (the police|911)|10-4|code (3|three)|visual on|lost visual|in custody|getaway|manhunt|evad(e|ing)|sirens?)\b|\bfreeze!/, 'police'],
  [/\b(car ?jack\w*|thie(f|ves)|(stole|steal|stealing) (my|your|his|her|the|a|that|this) (car|bike|scooter|wallet|bag|bus|truck|van|phone|ride)|stolen (car|bike|scooter|vehicle)|hot-?wir\w*|(break|breaking|broke) into (a|the|my|that|your|his|her) (car|house|store|shop|van|truck)|shoplift\w*|heist|robber\w*|robbed|robbing|out of my car|joyrid\w*)\b|that's my (car|bike|scooter|wallet)!/, 'theft'],
];

const HARMLESS = /\b((snowball|pillow|food|water|nerf|foam|balloon|thumb|dance|rap|trivia) ?fight\w*|fighting illini|fight song|fightin' illini|fire ?fight\w*|fight(ing)? (the |a |this )?(big |little |last )?(fires?|blaze|flames|traffic|crowds?|sleep|urge|fatigue|boredom|cold)|fight(ing)? with (my|the|this|that) (laptop|code|wifi|wi-fi|printer|computer|zipper|umbrella|phone|map|gps|alarm|schedule|door|lock|bike|car)|fighting chance|kill(ing)? (it|time|the (fire|flames?|blaze|vibe|mood|lights?|engine|music|power|motor|buzz|switch)|my (phone|battery))|killed (it|the vibe|the lights?)|killer (view|idea|move|beat|playlist|party|set|deal|show|song|look|trick)|killing me|(glue|nail|heat|water|squirt|spray|caulk|t-shirt|bubble|foam|confetti) guns?|blood (drive|donor|pressure|test|bank)|butter knife|plastic knife|cake knife|knife and fork|hit me (up|with)|back off the (gas|throttle|pedal)|pull over (here|there|ahead|at|for|by|near|to)|on the ground floor|hands up (if|who|for)|pursuit of|(i|we|you|they|nobody|everybody|everyone|will) suspect|suspects? (that|so|nothing|a thing)|suspect board|busted (tire|tyre|bike|chain|spoke|light|lamp|pipe|board|wheel|phone|screen|skateboard|scooter|engine|battery)|(is|are|looks|was) busted|gonna die (laughing|of laughter)|kick(ed)? (me|you|him|her|them) out|punch(ed|ing) (in|out|(the |this |that |a |my |your |another )?(ticket|code|flag|card|control|checkpoint|station|button)s?)|stab(bing|bed)? (it|the brakes|the button)|crowd thieves|show thieves|scene thieves|break it up into|fist ?(bump|pump)s?|(almost|nearly) hit (me|him|her|them)|you're going down!|freeze tag|brain freeze|freeze frame)\b/g;

const POLICE = /^(officer|officers|cop|cops|police|police (radio|officer|dispatch|helicopter)|campus police|trooper|sheriff|sergeant|air one|air support|unit \d+|k-?9|patrol|patrol car|scanner|detective)\b/;
const THUG = /^(thief|thieves|thug|brawler|robber|mugger|carjacker|suspect|fighter|bouncer|rival fighter|joyrider|bandit)\b/;

const KINDS: Record<string, Rough> = { pain: 'harm', panic: 'harm', fight: 'fight', threat: 'fight', angry: 'fight', taunt: 'fight', police: 'police', theft: 'theft' };

export function roughLine(text: string, kind?: string, speaker?: string): Rough | null {
  if (borrowBlame(text, borrowNear())) return 'theft';
  if (kind && Object.hasOwn(KINDS, kind)) return KINDS[kind];
  const who = speaker ? norm(speaker) : '';
  if (who && POLICE.test(who)) return 'police';
  if (who && THUG.test(who)) return 'theft';
  const t = norm(text);
  if (!t) return null;
  const k = KNOWN.get(t);
  if (k) return k;
  const rest = t.replace(HARMLESS, ' ');
  for (const [re, r] of WORDS) if (re.test(rest)) return r;
  return null;
}

const MILD = /\b(ow+|ouch|a+gh+|argh|that (really )?hurt|it hurts|hurts so|(somebody|someone) help|help( me)?|(are you|anybody|is he|is she) hurt|everybody run|my (leg|arm|nose|ribs|jaw)|sirens?|10-4|busted|(quick|clean|fastest|great) getaway|getaway drivers?|hands up|freeze|fight(ing)? for|kicked (me|you|him|her|them) (off|out)|shoved aside|shoving|want some of this|you'll pay for this|kicked (me|you|him|her|them)|do not knock them down|don't knock them down)\b/g;
const RESCUE = /\b(bleeding|blood|gonna die|run for your|call(ing)? 911|code (3|three)|all units|(send|need|request\w*|call\w*) backup|backup (is|units|on)|roadblocks?|fight(ing)?|leave (me|him|her|them) alone)\b/g;
const SPORT = /\b(fight(ing)?|fists?|tackle (him|her|them)|get (him|her|them)|hit (me|him|her|them)|evad(e|ing)|pursu(e|ing|it)|robbed|take (him|her|them) down|shoved|shov(e|ing)|back off)\b/g;

const NEVER = /\b(kill(s|ed|ing|er)?|murder\w*|stab(s|bed|bing)?|shoot(ing)? (you|him|her|them|me)|guns?|gunfire|gunshots?|weapons?|knives|(i'll|gonna|going to|will) (end|hurt|kill|smash|crush|destroy|punch|hit) (you|him|her|them)|punch(ed|ing|es)? (you|him|her|them|me)|beat(ing)? (you |him |her |them |me )?up|you asked for (it|this)|you picked the wrong|come at me|uppercut|brawl\w*|car ?jack\w*|thie(f|ves)|hot-?wir\w*|shoplift\w*|heist|robber\w*|car chase|police chase|under arrest|arrest(ed|ing)?|handcuff\w*|suspects?|perp|in pursuit|all units|cops|lose the (police|cops)|call(ing)? the police|in custody|manhunt|wanted level|most wanted|(ran|run) (me|him|her|them|you) over|don't hurt|you hit me)\b/;
const NEVER_RESCUE = /\b(kill(s|ed|ing|er)?|murder\w*|stab(s|bed|bing)?|shoot(ing)? (you|him|her|them|me)|guns?|gunfire|gunshots?|weapons?|knives|(i'll|gonna|going to|will) (end|hurt|kill|smash|crush|destroy|punch|hit) (you|him|her|them)|punch(ed|ing|es)? (you|him|her|them|me)|beat(ing)? (you |him |her |them |me )?up|you asked for (it|this)|you picked the wrong|come at me|uppercut|brawl\w*|car ?jack\w*|thie(f|ves)|hot-?wir\w*|shoplift\w*|heist|robber\w*|car chase|police chase|under arrest|arrest(ed|ing)?|handcuff\w*|suspects?|perp|in pursuit|cops|lose the (police|cops)|call(ing)? the police|in custody|manhunt|wanted level|most wanted|don't hurt)\b/;

const SIRENS = new Set(BARKS.siren.map(norm));

export function friendlyRough(text: string, f: Friendly, kind?: string, speaker?: string, keep = false): Rough | null {
  const r = roughLine(text, kind, speaker);
  if (!r) return null;
  const who = speaker ? norm(speaker) : '';
  if (who && (POLICE.test(who) || THUG.test(who))) return r;
  if (kind && Object.hasOwn(KINDS, kind) && kind !== 'pain' && kind !== 'panic') return r;
  if ((kind === 'pain' || kind === 'panic') && f !== 'rescue' && !keep) return r;
  let rest = norm(text).replace(HARMLESS, ' ').replace(/\bnot a (brawl|fight)\b/g, ' ');
  if (/\b(confetti|cutouts|cones|leaves)\b/.test(rest)) rest = rest.replace(/\b(run|ran) them over\b/g, ' ');
  if ((f === 'rescue' ? NEVER_RESCUE : NEVER).test(rest)) return r;
  if (keep) return null;
  rest = rest.replace(MILD, ' ');
  if (f === 'rescue') rest = rest.replace(RESCUE, ' ');
  if (f === 'sport' || f === 'parade') rest = rest.replace(SPORT, ' ');
  const k = KNOWN.get(norm(text));
  if (k) return f === 'rescue' && (k === 'harm' || SIRENS.has(norm(text))) ? null : k;
  for (const [re, q] of WORDS) if (re.test(rest)) return q;
  return null;
}

export function maySay(text: string, kind?: string, speaker?: string) {
  const t = String(text ?? ''), f = friendlyNow();
  return may(f ? friendlyRough(t, f, kind, speaker, keptLine(t)) : roughLine(t, kind, speaker), `line:${kind || speaker || 'said'}`);
}
