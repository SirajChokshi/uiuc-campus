import { allows, type Rough } from '../../../core/peaceful.ts';
import { borrowAlarm } from '../../../core/peaceful-theft/borrow.ts';
import { SOUNDS, normName, resolve } from '../library.ts';

const SHARED = new Set(['swing', 'gasp', 'whistle', 'heartbeat', 'body_fall', 'siren_fire', 'siren_hilo', 'siren_ambulance']);

const NAMES: Record<string, Rough> = {
  punch: 'fight', punch_heavy: 'fight', kick: 'fight', block: 'fight', hit: 'fight', stumble_steps: 'fight',
  hurt: 'harm', grunt: 'harm', scream: 'harm', death: 'harm', crash_body: 'harm',
  siren: 'police', siren_chirp: 'police', siren_blip: 'police', siren_yelp: 'police', siren_phaser: 'police', distant_siren: 'police',
  police_radio: 'police', handcuffs: 'police', wanted: 'police', wanted_clear: 'police', busted: 'police',
  radio_static: 'police', helicopter: 'police', car_alarm: 'theft',
};

const GROUPS: [RegExp, Rough][] = [
  [/combat|melee|fight|fray|brawl|weapon/i, 'fight'],
  [/police|chase|pursuit|wanted|arrest/i, 'police'],
  [/theft|carjack|break-?in|crime/i, 'theft'],
  [/hurt|pain|injur|death/i, 'harm'],
];

const WORDS: [RegExp, Rough][] = [
  [/(^|_)(melee|fray|fight|fights|fighting|fighter\w*|brawl\w*|combat|punch|punches|punching|jab|uppercut|haymaker|smack|slap|shove\w*|takedown|knockout|ko|tackle|grapple|clinch|sparring|attack\w*|taunt\w*|threat\w*|gun|guns|gunfire|gunshot\w*|shotgun|rifle|pistol|weapon\w*|baton|taser|stab\w*)(_|$)/, 'fight'],
  [/(^|_)(hurt\w*|pain|painful|pained|pains|grunt\w*|scream\w*|shriek\w*|groan\w*|injur\w*|wound\w*|death|dead|died|wasted|panic\w*|cower\w*|yelp|body_hit|body_hit\w*|hit_body|hit_ped|crash_body|run_over|runover|ped_hit|flesh|bone|bones|blood|bloody|ouch|agony|cry_out|victim\w*)(_|$)/, 'harm'],
  [/(^|_)(siren\w*|police\w*|cops?|officer\w*|chase\w*|getaway|patrol|pursuit\w*|wanted|busted|arrest\w*|handcuff\w*|cuffs?|cuff\w*|scanner|squelch|megaphone|bullhorn|evade\w*|evasion|escaped|spotted|roadblock|suspect\w*|helicopter|chopper|air_one|radio_chatter)(_|$)/, 'police'],
  [/(^|_)(theft\w*|thief|thieves|steal\w*|stolen|carjack\w*|jack|jacking|jacked|breakin|break_in|hotwire\w*|hot_wire|lockpick\w*|pry|prying|shoplift\w*|loot|looting|heist\w*|robbery|car_alarm|burglar\w*)(_|$)/, 'theft'],
];

const KEPT = /^(engine|step|board|skate|tire|road|music|handset|campus|sport|ball|bowl|drum|sfx_kazoo|carfx|drivetrain|passrider|bus|train|door)(_|$)/;
const KEPT_WORDS = /(^|_)(time_?attack|lifeguard|firefight\w*|confetti|balloon\w*|kazoo|drum\w*|bass_?kick|punch_?(card|ticket|clock|flag)|ticket_?punch|high_?five|slap_?bass|slap_?stick|soccer|football|tennis|hockey|bowling|golf|volleyball|frisbee|disc|rover|kite|kick_?flip|kick_?stand|kick_?drum|kick_?scooter|ball|dead_?end|dead_?bolt|deadline|jacket|jackets|jackpot|jack_o_lantern|jack_?hammer|jackhammer|purchase|checkout|barcode|ticket_?scanner|card_?scanner|scanner_?beep|tornado|fire|ambulance|medic|rescue|dog|squirrel|bird|owl|crow|fox|coyote|geese|goose)(_|$)/;

const CATALOG = new Set(SOUNDS.keys());
const known = new Map<string, Rough | null>();

export function roughSound(name: string, group = ''): Rough | null {
  if (borrowAlarm(name) || borrowAlarm(group)) return 'theft';
  const key = `${name}\n${group}`, had = known.get(key);
  if (had !== undefined) return had;
  const r = classify(name, group);
  if (known.size > 4000) known.clear();
  known.set(key, r);
  return r;
}

function classify(name: string, group: string): Rough | null {
  const n = normName(name).replace(/^(sfx|snd|sound|audio|ui)_/, '');
  if (SHARED.has(n)) return null;
  if (Object.hasOwn(NAMES, n)) return NAMES[n];
  const def = resolve(name), alias = def && def.name !== n ? def.name : '';
  if (alias) {
    if (SHARED.has(alias)) return null;
    if (Object.hasOwn(NAMES, alias)) return NAMES[alias];
  }
  if (def && CATALOG.has(def.name) && !GROUPS.some(([re]) => re.test(group || def.group))) return null;
  for (const [re, r] of GROUPS) if (re.test(group || def?.group || '')) return r;
  if (KEPT.test(n) || KEPT_WORDS.test(n)) return null;
  if (n.startsWith('amb_') && !/siren|fight|brawl|police|scream|chase|panic/.test(n)) return null;
  for (const [re, r] of WORDS) if (re.test(n)) return r;
  return null;
}

const blocked: Record<string, number> = {};
let total = 0;

export function hushed(what: string) {
  total++;
  if (blocked[what] !== undefined || Object.keys(blocked).length < 200) blocked[what] = (blocked[what] ?? 0) + 1;
}

export const hushStats = () => ({ total, blocked: { ...blocked } });

export function may(r: Rough | null, what: string) {
  if (!r || allows(r)) return true;
  hushed(what);
  return false;
}

export const mayHear = (name: string, group = '') => may(roughSound(name, group), name);
