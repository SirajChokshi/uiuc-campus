import type { Rough } from '../../../core/peaceful.ts';
import * as shared from '../../../core/peaceful-keys/words.ts';
import { theftSeam } from './seams.ts';

const later = shared as { roughBesidesTheft?(t: string, play?: boolean): Rough | null };

const KIND = /fire ?fight(?:er|ers|ing)?|fight(?:ing)? (?:the |a )?(?:fires?|flames?|blaze)|(?:snowball|food|pillow|water|snow) ?fights?|punch(?:ing)? (?:in|the clock)|clean punch|steal (?:the )?(?:spotlight|lead|ball|look)|steal \w+ back|break(?:ing)? into (?:a |an )?(?:song|dance|smile|run|sprint)|weekend getaway|run over (?:to|here|there|and)|escape the (?:heat|cold|rain|maze|puzzle|crowd)|(?:confetti|balloon|snowball) (?:explosion|ambush)|explosion of (?:confetti|colou?r|flavor)|explosive (?:speed|start|acceleration)|(?:water|glue|nail|paint|confetti|heat) guns?|secret weapon|help wanted|wanted ads|shove off|boxing (?:up|day)|dodge (?:the )?(?:cones?|puddles?|balloons?|obstacles?|traffic|rain)|tackle (?:the |a |your )?(?:list|pile|mess|job|task|fires?|flames?)|knock down (?:the )?(?:pins|cans|cardboard|cutouts?)|chase (?:the )?(?:rover|flyers|papers|leaves|bubbles|time|record|ghost|leader|balloons?|kite|runaway rover)|graffiti (?:cleanup|removal|tour)|clean up graffiti|pursuit of|hurt (?:far )?less|hurt engine|not hurt|treat (?:the )?injur\w*|help (?:the )?injured|injured (?:runner|people|person|student|patient)|injuries|pit crew|dead battery|counter offer|police station|police department|escape (?:the )?(?:city|noise)|take down (?:the )?(?:signs?|banners?|tents?|decorations?)|smash (?:the )?(?:record|time|ball)|smash burger|swipe (?:a |the )?(?:card|left|right)|chase (?:the )?(?:sun|sunset|light)|photo chase|barcode scanner|scan(?:ner)? (?:tickets?|codes?)/gi;
const PLAYFUL = /\b(?:knock(?:s|ing|ed)? (?:down|out)(?! (?:him|her|them|someone|the (?:driver|rival|boss|thief)))|kick(?:ing)? (?:down|in|over)|explo(?:de|sion|sive)s?|dodg(?:e|es|ing|ed)|ambush(?:es)?|set fire|break away|struggle|smash(?:es|ing)?|wreck|topple|force (?:open )?(?:the |a )?door|break (?:down|open|through)|ram)\b/gi;

const MORE: readonly (readonly [Rough, RegExp])[] = [
  ['fight', /\b(?:heavy (?:punch|attack|blow|hit)|fists?|scuffl(?:e|es|ing)|takedowns?|beat (?:up|(?:him|her|them) up)|beatdown|bout|duel|clinch|counter(?:attack| ?punch| ?hit)|block(?:ing)? (?:up|now)|hold to block|raise (?:your )?guard|break away|back off|provoke|threaten|swat|bully|thugs?|knuckles|brass knuckles|pepper spray|taser|baton|crowbar|knives|sword|(?:hit|kick|slap|smack|grab|push|drag|throw|strike|swing at|slam|knock) (?:him|her|them|someone|somebody|a pedestrian|the (?:driver|rider|officer|cop|rival|boss))|knock (?:off|over) (?:the )?(?:rider|cyclist)|take (?:him|her|them) down|damage (?:dealt|bonus)|(?:more|extra|bonus) damage)\b/i],
  ['theft', /\b(?:repo|repossess\w*|smuggl\w*|burgl\w*|mugg(?:er|ing)|robbers?|joyriders?|lockpick|crowbar|slim ?jim|bolt ?cutters?|disguise|fence (?:goods|loot)|stolen goods|contraband|(?:push|pull|drag|yank|throw) (?:the )?(?:driver|rider) (?:out|off)|(?:snatch|swipe|nab|jack|boost) (?:a |the |his |her |their )?(?:car|bike|scooter|wallet|bag|purse|vehicle|van)|without paying|sabotage|deface|spray paint|graffiti|pranksters?|(?:pull|play) a prank)\b/i],
  ['police', /\b(?:wanted|chased|being chased|(?:during|in|while|after|start|end|join|stop) (?:a |the )?chase|chas(?:e|es|ing) (?:him|her|them|down|the (?:suspect|thief|boss|speeder))|pursue|pursuing|pursuits|evade|evading|evasion|suspects?|stakeout|fugitives?|criminals?|crimes?|crooks?|vigilante|bounty|cops|police (?:scanner|radio|patrol|car|cruiser|siren|chase|after|are|is|alerted|incoming|fine)|(?:call|calling|from) (?:the )?police|scanner|respray|fake plates?|heat level|lower (?:the )?heat|less heat|hide from|bribes?|jail|pit maneuver|box in|spin (?:him|her|them) out|tail (?:him|her|them|chip)|patrol|take down|quick escape|escape (?:now|faster)|make (?:an |your )?escape)\b/i],
  ['harm', /\b(?:guns?|bombs?|stabb?(?:ing)?|shoot(?:ing)? (?:at|him|her|them|someone)|kidnap\w*|hostages?|revenge|road rage|rampage|mayhem|assault|demolition|hit and run|knock (?:over|down) (?:people|pedestrians|riders?)|bail out)\b/i],
];
const BARE: Record<string, Rough> = {
  hit: 'fight', strike: 'fight', slap: 'fight', block: 'fight', guard: 'fight', grab: 'fight', counter: 'fight', heavy: 'fight', attack: 'fight',
  hide: 'police', chase: 'police', escape: 'police', bust: 'police', heat: 'police', backup: 'police',
  mug: 'theft', smash: 'theft', wreck: 'theft', destroy: 'theft',
};
const BARE_PLAY = new Set(['hit', 'strike', 'block', 'grab', 'chase', 'counter', 'smash', 'wreck', 'destroy']);
const VANDAL = /^(?:smash|wreck|destroy|demolish|trash|shatter|topple|tip over|kick (?:in|down|over)|knock over|break (?:down|open|through)|force (?:open|entry)|pry|sneak (?:in|into))\b/i;
const THEFT_WORDS = /\b(?:steal(?:s|ing)?|stolen|theft|thie(?:f|ves)|carjack(?:s|ing)?|hijack(?:s|ing)?|hot-?wir(?:e|ing)|break(?:ing)? ?(?:in|into)|break-in|smash(?:ing)? (?:the |a )?(?:window|lock|door|glass)|pick(?:ing)? (?:the |a )?lock|lock ?pick|shoplift(?:s|ing)?|pickpocket(?:s|ing)?|rob(?:s|bing|bery)?|mug(?:ging)? (?:him|her|them|someone)|loot(?:ing)?|heist|joyrid(?:e|ing)|pry open|force (?:the )?(?:door|lock)|chop shop|trespass(?:ing)?|vandal(?:ism|ize)?|getaway)\b/gi;
const PLAIN_THEFT = /\b(?:steal\w*|stolen|theft|thie(?:f|ves)|carjack\w*|hijack\w*|hot-?wir\w*|shoplift\w*|pickpocket\w*|robbery|heist|joyrid\w*|repo|repossess\w*|getaway|vandal\w*|without paying)\b/i;

const ROOMS = /\b(?:boxing|wrestling|sparring|combatives?|fighting|grappling|takedowns?)(?: (?:and|&) \w+)? (?:rooms?|gyms?|gymnasium|halls?|studio|club|lounge|arena|practice room|training room|locker rooms?)\b/gi;
const STREET = /\b(?:\d{1,5}[a-z]? (?:[nsew]\.? )?)?(?:bash|chase|dodge|smash|wreck|burn) (?:court|ct|street|st|avenue|ave|road|rd|drive|dr|lane|ln|hall|lounge|boulevard|blvd|place|pl)\b/gi;
const SPORT = /^(?:(?:(?:floor|level|basement|b?\d{1,2}|g|l) ?\w{0,3} ?[·:-] ?)?|(?:(?:take|ride|use|climb|descend|ascend|walk|go|head|continue|follow|cross|open|through|up|down|upstairs|downstairs|to|into|stairs?|stairwell|staircase|elevator|lift|ramp|door|doorway|hallway)\b.*\b(?:to|into|toward|towards) )(?:the )?)(?:boxing|wrestling|combatives?)$/i;
const withoutPlaces = (label: string) => (SPORT.test(label.trim()) ? label.replace(/\S+\s*$/, 'room') : label.replace(ROOMS, 'room').replace(STREET, 'street'));

export function roughWords(text: string | undefined | null, theft = true, play = false): Rough | null {
  if (!text) return null;
  let t = withoutPlaces(String(text)).replace(KIND, ' ');
  if (play) t = t.replace(PLAYFUL, ' ');
  const bare = t.trim().toLowerCase();
  if (Object.hasOwn(BARE, bare) && !(play && BARE_PLAY.has(bare)) && (theft || BARE[bare] !== 'theft')) return BARE[bare];
  const k = shared.roughIn(t);
  if (k && (k !== 'theft' || theft)) return k;
  if (k === 'theft') {
    const o = later.roughBesidesTheft ? later.roughBesidesTheft(t, play) : shared.roughIn(t.replace(THEFT_WORDS, ' '));
    if (o && o !== 'theft') return o;
  }
  for (const [r, re] of MORE) {
    if (r === 'theft' && (!theft || (play && !PLAIN_THEFT.test(t)))) continue;
    if (re.test(t)) return r;
  }
  if (theft) {
    if (theftSeam.isTheft) { if (theftSeam.isTheft({ label: t, play })) return 'theft'; }
    else if (!play && VANDAL.test(bare)) return 'theft';
  }
  return null;
}

const IDS: readonly (readonly [Rough, RegExp])[] = [
  ['fight', /(?:^|_)(?:attack|heavy|heavy_punch|puncher|punches|punch|jab|fight|fighter|fights|brawl|brawler|brawls|bruiser|slugger|spar|sparring|bout|boxing|boxer|scuffle|duel|melee|shove|tackle|clinch|counter|dodge|guard|block|knockout|ko|knuckles|weapon|weapons|baton|crowbar|knife|taser|combat|taunt|provoke|ambush|raid|raiders|assault)(?:_|$)/],
  ['theft', /(?:^|_)(?:theft|thief|steal|stolen|heist|carjack|hotwire|joyride|joyrider|repo|shoplift|pickpocket|lockpick|lock_pick|breakin|break_in|loot|rob|robbery|vandal|vandalism|sabotage|smash|smuggle|contraband|chop_shop|disguise|garage_pickup|prankster)(?:_|$)/],
  ['police', /(?:^|_)(?:chase|pursuit|pursue|patrol|stakeout|sting|takedown|getaway|escape|evade|fugitive|police|cops?|wanted|surrender|arrest|bribe|scanner|respray|crime|crimes|suspect|bounty|vigilante|roadblock|spikes|bail|bailout|hideout|hide)(?:_|$)/],
  ['harm', /(?:^|_)(?:ram|ramming|gun|guns|bomb|grenade|molotov|mayhem|rampage|demolition|arson|kill|runover|run_over|explode|explosive)(?:_|$)/],
];
const KIND_IDS = /(?:^|_)(?:fire_?fight\w*|fight_song|punch_(?:card|bowl|in)|fruit_punch|escape_room|chase_(?:rover|arlo|kite)|rover_chase|kite_chase|balloon_chase|lifeguard|coast_guard|crossing_guard|help_wanted|wanted_ads|boxing_up|pit_crew|hide_and_seek|block_party|city_block|heavy_rain|heavy_load|heavy_traffic|heavy_lifting|smash_burger|water_gun|glue_gun|paint_gun|heat_gun|beach_patrol|litter_patrol|skate_?bail|dodge_?ball|pursuit_of|counter_?offer|police_station|guard_?rail|dodge_?cones)(?=_|$)/g;

export function roughId(id: string | undefined | null, theft = true, play = false): Rough | null {
  if (!id) return null;
  const k = String(id).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(KIND_IDS, '');
  for (const [r, re] of IDS) {
    if (r === 'theft' && !theft) continue;
    if (play && /(?:^|_)(?:dodge|guard|block|counter|smash|chase|ambush|ram|explode|raid|raiders|knockout)(?:_|$)/.test(k) && !/(?:^|_)(?:punch|fight|attack|brawl|melee|steal|theft|pursuit|police|getaway)(?:_|$)/.test(k)) continue;
    if (re.test(k)) return r;
  }
  return null;
}

export const roughAct = (a: string | undefined): Rough | null => (a === 'heavy' ? 'fight' : a && /^(?:punch|fight|shove|steal|carjack|takedown|surrender|ram|dodge|guard|block)$/.test(a) ? roughId(a) ?? 'fight' : null);

export const PLAY_ACT = /\b(?:(?:fire|fires|flames|blaze)(?=\b)|hose|spray|soak|douse|water|extinguish|put out|confetti|cannon|balloons?|bubbles?|snowball|throw|toss|shoot|hoops?|basket|ball|kick|swing|catch|pass|disc|frisbee|dart|bowl|play|drums?|beat|notes?|photo|snap|camera|picture|tricks?|ollie|kickflip|flip|manual|grind|skate|paint|clean|wash|kazoo|horn|cheer|wave|launch|aim|serve|collect|feed|sweep|hammer|fix|repair|pump|cook|pour|scoop|release)\b/i;
