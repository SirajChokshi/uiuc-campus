import { allows, peaceful, type Rough } from '../../../core/peaceful.ts';

const norm = (k: unknown) => String(k ?? '').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const w = (words: string) => new RegExp(`(?:^|_)(?:${words})(?:_|$)`);

const HARD: [RegExp, Rough][] = [
  [w('police|cops?|coppers?|sheriff|vigilante|vigilantes|bounty|bounties|bounty_hunter|arrest|arrests|stakeout|sting|manhunt|roadblock|roadblocks|wanted|fugitive|fugitives|suspect|suspects|criminal|criminals|crime|crimes|crook|crooks|bail|lawman|enforcer'), 'police'],
  [w('repo|repos|repossess|repossession|theft|thief|thieves|steal|stealing|stolen|heist|heists|rob|robbery|robber|robbers|burglar|burglary|carjack|carjacking|carjacker|hijack|hijacking|joyride|joyrider|joyriders|joyriding|shoplift|shoplifting|shoplifter|pickpocket|pickpockets|break_in|breakin|loot|looting|smuggle|smuggling|smuggler|contraband|chop_shop|chopshop|hotwire|bandit|bandits|mugger|mugging|snatcher|getaway|getaways'), 'theft'],
  [w('fight|fights|fighter|fighters|fighting|brawl|brawls|brawler|brawling|sparring|boxing|duel|duels|combat|melee|beatdown|knockout|slugfest|ambush|raid|raids|thug|thugs|goon|goons|gang|gangs|gangster|bouncer|bouncers|bodyguard|bodyguards|bruiser|scuffle|takedown|takedowns|revenge|vendetta|mobster'), 'fight'],
  [w('hitman|assassin|assassination|sabotage|saboteur|vandal|vandals|vandalism|arson|arsonist|extort|extortion|intimidate|intimidation|rampage|demolition_derby|carnage|massacre|kidnap|kidnapping|hostage|terror|terrorist|riot|riots|weapons?|gun|guns|gunrunner|wrecking|ramming|road_rage|hit_and_run|hit_run'), 'harm'],
];
const SOFT: [RegExp, Rough][] = [
  [w('pursuit|pursuits|pursue|patrol|patrols|patrolling|security|guard|guards|guarding|intercept|interception|watchman|detective|escape|evade|evasion|evading'), 'police'],
];
const FRIENDLY = w('firefighter|firefighters|firefighting|firefight|fire|fire_crew|firecrew|fire_rescue|fire_brigade|fire_watch|paramedic|paramedics|medic|medics|ambulance|ems|emt|first_aid|medical|lifeguard|lifeguards|life_guard|rescue|rescues|rover|rovers|robot|robots|bot|bots|starship|drone|drones|pet|pets|dog|dogs|cat|cats|puppy|kitten|goose|geese|squirrel|squirrels|balloon|balloons|beach|coast_guard|coastguard|crossing_guard|ski|litter|cleanup|park|parks|nature|trail|tag|friendly|mascot|mail|library|book|books|snow|weather|wildlife|bird|birds|parade');
const INNOCENT = /(?:^|_)(fire_?fight(?:er|ers|ing)?|food_fight|pillow_fight|snowball_fight|water_fight|boxing_day|boxing_up|box_moving|moving_box|glue_gun|nail_gun|paint_gun|water_gun|heat_gun|derby_pie|bee_sting|sting_ray|stingray|bust_stop|bus_bust|showdown_chess|chess_showdown|chess|derby_day|soap_box_derby|soapbox_derby|robot|rumble_seat|mob_ile|wanted_ads|help_wanted|pirate_party|pirate_costume|costume|escape_room|escape_rooms|escape_artist|watch_repair|watchmaker|duel_chess|snow_fight|fight_song|punch_bowl|punch_bowl_delivery|punch_delivery|fruit_punch|bounty_harvest|harvest_bounty|raid_io|repo_rt|punch_card|punch_cards|showdown|punch)(?=_|$)/g;

const PHRASES: [RegExp, Rough][] = [
  [/\b(police (patrol|chase|pursuit|shift|work|officer shift)|patrol pursuit|patrol shift|on patrol|stakeouts?|roadblocks?|ringleader|vigilante|bounty hunt\w*|security (guard|shift|patrol|detail|job)|night watchman|manhunt|wanted level|most wanted)\b/i, 'police'],
  [/\b(arrest|cuff|handcuff|bust|apprehend|detain) (the|a|an|him|her|them|all|every|suspects?)\b|\b(book|bust) (the |a )?(suspects?|thie(f|ves)|crooks?|criminals?)\b|\b(cops?|police) (are|is) (coming|after|on)\b|\b(police|cop) chases?\b/i, 'police'],
  [/\b(lose|shake|evade|outrun|escape|ditch|dodge|outsmart|flee from|run from|hide from) (the )?(police|cops?|law|heat|cruisers?|patrol)\b/i, 'police'],
  [/\b(chase|pursue|catch|stop|corner|nab|hunt|track|tackle|intercept|run down|take down|spin out|box in) (down |off )?(the |a |an |that |those |some )?(suspects?|thie(f|ves)|crooks?|criminals?|fugitives?|robbers?|bandits?|joyriders?|burglars?|shoplifters?|pickpockets?|muggers?|vandals?|pranksters?|speeders?|getaway|stolen)\b/i, 'police'],
  [/\b(heist|carjack\w*|hijack\w*|hotwire\w*|shoplift\w*|burgl\w*|robbery|robbers?|getaway|joyrid\w*|repossess\w*|repo (man|job|work|shift)|repo|smuggl\w*|contraband|chop shop|stolen (car|cars|goods|bike|bikes|scooter|scooters)|break[- ]in|breaking and entering|five[- ]finger discount|pickpocket\w*)\b/i, 'theft'],
  [/\b(steal|swipe|snatch|nab|jack|rob|loot) (a|an|the|some|that|his|her|their|every|all|someone|somebody|cars?|bikes?|scooters?|vehicles?)\b|\bsteal(ing)? (it|them|from)\b|^\s*steal\b/i, 'theft'],
  [/\b(break into|sneak into|crack (the|a) safe|pick (the|a) lock|boost (a|the|some) (car|cars|bike|bikes|scooter|scooters))\b/i, 'theft'],
  [/\b(fist ?fights?|street fight\w*|brawl\w*|beatdown|beat[- ]down|slugfest|knockout|knock[- ]out punch|ambush\w*|bouncer|bodyguard|thugs?|goons?|gangsters?|mobsters?|turf war|fight club|scuffle|melee)\b/i, 'fight'],
  [/\b(beat up|punch|slug|sock|smack|clobber|deck|floor|thrash|whack|rough|shove|kick|slap|knock|tackle|fight|batter|pummel|wallop) (up |out |down )?(him|her|them|the (rival|rivals|guy|guys|man|men|owner|driver|thug|thugs|goons?|boss|leader|bully|bullies|crew|gang|guard|guards|bouncer|rival crew|enemies|enemy|foe|foes|people|crowd|customers?|pedestrians?)|everyone|somebody|someone|anyone|people|pedestrians)\b/i, 'fight'],
  [/\b(teach|show) (him|her|them) a lesson\b|\bsettle (it|this|the score) with (your )?fists\b|\bthrow (the first )?punch(es)?\b|\b(start|pick|win) a fight\b|\bget (in|into) a fight\b|\bhit (him|her|them|someone|somebody)\b|\bknock (him|her|them|out)\b/i, 'fight'],
  [/\b(hitman|assassin\w*|sabotage|saboteur|vandal\w*|arson\w*|extort\w*|intimidat\w*|rampage|demolition derby|kidnap\w*|hostages?|road rage|hit[- ]and[- ]run|run over|run down (the|a) (people|pedestrians?|crowd)|drive (into|through) (the )?crowd|run (him|her|them) (over|off the road)|ram (the|his|her|their|him|her|them)|wreck (the|his|her|their) (car|cars|van|truck|shop|store)|smash up|trash (the|his|her|their) (car|shop|store|house|place)|weapons?|guns?|payback|revenge)\b/i, 'harm'],
];
const HARMLESS = /\b(punch (in|out|card|cards|bowl|line|lines|ticket|tickets|clock|list)|fruit punch|beat (him|her|them|the (rival|rivals|crew|crowd|rush|heat|record|clock|boss|leader|driver|guy))( to| there| back| at| in)?|beat (the )?(clock|rush|heat|record)|knock (on|at|knock)|knock it off|fight(ing)? (the )?(fires?|flames?|blaze|blazes|cold|traffic|wind|clock)|fire ?fight\w*|food fight|pillow fight|snowball fight|water fight|steal (a |the )?(glance|look|peek|moment|kiss|scene|show|lead|thunder|march|spotlight)|steal away|snatch (a )?(bite|nap|win|victory|breath)|nab (a |the )?(bite|seat|spot|deal|snack|win|lead)|swipe (a |the )?(card|screen|badge|pass|left|right)|kick (off|back|start)|kick the (ball|can)|slap (a |the )?(sticker|label|stamp)|deck the halls?|show (him|her|them) (around|the way)|weekend getaway|getaway weekend|glue gun|nail gun|water gun|paint gun|heat gun|spray gun|staple gun|gun (it|the engine)|secret weapon|run over (to|and|with|for|before|after|here|there|now|by|(the|a) (plan|list|notes|lines|script|details|order))|ram (memory|chips?)|beach patrol|lifeguard patrol|fire patrol|ski patrol|litter patrol|rover patrol|robot patrol|shove off|kick (him|her|them) off|tackle (the|a) (list|pile|mess|job|task)|floor (him|her|them) with|smack dab|jack (him|her|them) up|break into (a |the )?(song|dance|smile|run|sprint|sweat)|break into song|bounty of|bounty bar|steal (a |the )?(base|bases)|knock (out )?(the )?(order|orders|list)|sock (hop|puppet)s?|punch (the )?(clock|order)|jack (the )?(car|truck|van|bike) up|knock them dead|jack up|floor (the )?(pedal)|rough (the )?(road)|showdown)\b/gi;

export function roughName(name: unknown): Rough | null {
  const k = norm(name).replace(INNOCENT, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (!k) return null;
  for (const [re, r] of HARD) if (re.test(k)) return r;
  if (FRIENDLY.test(k)) return null;
  for (const [re, r] of SOFT) if (re.test(k)) return r;
  return null;
}

export function roughText(text: unknown): Rough | null {
  if (typeof text !== 'string' || !text) return null;
  const t = text.replace(HARMLESS, ' ');
  for (const [re, r] of PHRASES) if (re.test(t)) return r;
  return null;
}

export const friendlyName = (name: unknown) => FRIENDLY.test(norm(name));
export const barred = (r: Rough | null) => !!r && peaceful() && !allows(r);
