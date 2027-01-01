import { allows, peaceful, type Rough } from '../../../core/peaceful.ts';
import { roughIn } from '../../../core/peaceful-keys/words.ts';

export type Field = 'street' | 'fire' | 'medic' | 'game' | 'skate' | 'orient' | 'errand' | 'race';

const FRIENDLY = new RegExp([
  String.raw`\b(?:fire ?)?fight(?:ing)? (?:the |a |that |this |any |all )?(?:[\w-]+ ){0,2}?(?:fires?|blazes?|flames?|grill|clock|wind|traffic|cold|cravings?)\b`,
  String.raw`\bfire ?fight\w*\b`,
  String.raw`\b(?:kill|knock ?(?:down|out)|attack|tackle) (?:the |a |that |this )?(?:[\w-]+ ){0,2}?(?:fires?|blazes?|flames?|grill|engine|embers|hot ?spots?)\b`,
  String.raw`\b(?:food|water|snowball|pillow|snow) fights?\b`,
  String.raw`\b(?:score|time|heart|panic|allergy|asthma|sneezing|giggle) attacks?\b`,
  String.raw`\bknock(?:ing)? down (?:some |the |all )?(?:[\w-]+ )?pins\b`,
  String.raw`\bdodg(?:e|ing) (?:the |a |all |some |those |these |any )?(?:[\w-]+ ){0,2}?(?:bumps?|potholes?|puddles?|cones?|traffic|sprinklers?|obstacles?|branches|leaves|balls?|discs?|cracks|holes?|debris|geese|rain|hail|bubbles|balloons?|crates|hazards?|cars|trucks|buses|bikes)\b`,
  String.raw`\bchas(?:e|ing) (?:down |after )?(?:the |a |your |that |some |all )?(?:[\w-]+ ){0,2}?(?:customers?|marker|lead|leader|joggers?|runners?|flyers?|papers?|pages?|sheet music|music|balloons?|leaves|bubbles?|rover|robot|bot|kite|time|record|ghost|bus|ball|disc|plane|light|sunsets?|notes?|tokens?|coins?|geese|goose|squirrels?|dog|puppy|cat|hat|umbrella|arlo|ledger|it|runaway (?:cart|rover|ball|kite|robot|bot))\b`,
  String.raw`\bpunch(?:es|ing|ed)? (?:the |a |an |all |each |every |your )?(?:[\w-]+ ){0,2}?(?:flags?|controls?|cards?|tickets?|decoy|post|posts|checkpoints?)\b`,
  String.raw`\bpunch (?:log|in|out|unit|bowl|line)\b`,
  String.raw`\b(?:clean|stray|wrong|fruit|lemon|party) punch\b`,
  String.raw`\bsteal(?:s|ing)? (?:the |a )?(?:lead|show|scene|spotlight|glance|look|thunder|win|ball|base|moment)\b`,
  String.raw`\brun over (?:to|and|here|there|for|before|after|the (?:plan|list|notes|lines))\b`,
  String.raw`\bbreak(?:ing)? into (?:a |the )?(?:song|dance|smile|run|sprint|sweat|laughter)\b`,
  String.raw`\bbreak in (?:the |your |a )?(?:new |[\w-]+ )?(?:shoes|board|deck|skates|boots|car|engine)\b`,
  String.raw`\b(?:tackle|knock out) (?:the |a |your )?(?:list|pile|mess|task|orders?|homework|errands?)\b`,
  String.raw`\b(?:hurt|hurts|hurting) (?:my|your|our|the) (?:chances|score|time|tips?|rating|grade)\b`,
  String.raw`\bstruggl(?:e|ing) with (?:a |the |my |your )?(?:phone|charger|map|math|homework)\b`,
  String.raw`\b(?:pursuit of|in pursuit of|snack bribe|knock down (?:the )?(?:cans|bottles))\b`,
  String.raw`\b(?:weekend getaway|getaway weekend|secret weapon|help wanted|boxing (?:day|up)|shove off|escape (?:the )?(?:heat|rain|cold|crowd|traffic|noise|jam)|kill(?:ing)? (?:the )?(?:lights?|engine|time|music|speed))\b`,
  String.raw`\b(?:confetti|balloon|water balloon|snowball|pillow) (?:ambush(?:es)?|raid(?:ers)?|raid)\b`,
  String.raw`\b(?:explo(?:de|sion|sive)s? of confetti|confetti explo\w+|explosive (?:start|speed|acceleration))\b`,
].join('|'), 'gi');

const LOCAL: Record<Field, RegExp | null> = {
  street: null,
  fire: /\b(?:fight(?:ing)?|attack|knock ?(?:down|out)|tackle|kill|explo(?:de|sion|sive)s?|hurt(?:s|ing)?|injur(?:e|ed|ing|y)|dodg(?:e|es|ing|ed)|break in(?:to)?|force (?:the )?door|run over|set fire|pull (?:him|her|them)|drag (?:him|her|them)|back off|break away|knocked down|knocked out)\b/gi,
  medic: /\b(?:hurt(?:s|ing)?|injur(?:e|ed|ing|y)|knockdown|knocked down|knock out|dodg(?:e|es|ing|ed)|chas(?:e|ed|ing) (?:down|them|him|her)|pull (?:him|her|them)|drag (?:him|her|them)|let them go|back off|explo(?:de|sion|sive)s?)\b/gi,
  game: /\b(?:dodg(?:e|es|ing|ed)|attack(?:s|ing|ed)?|steal(?:s|ing)?|knock(?:s|ing|ed)? ?(?:down|out)|tackle|explosive|hurts?|struggle|chas(?:e|ed|ing) (?:down|them|him|her)|counter ?attack|swat|finisher|break away|bluff|hold to block|block just in time|cut(?:ting)? (?:them|him|her) off|bump them|hold your ground|mayhem)\b/gi,
  skate: /\b(?:dodg(?:e|es|ing|ed)|attack(?:s|ing)?|explosive|hurts?|struggle|chas(?:e|ed|ing) (?:down|them)|knock(?:s|ing|ed)? ?(?:down|out)|knock off|break in|run over|finisher|break away|mayhem)\b/gi,
  orient: /\b(?:punch(?:es|ing|ed)?|dodg(?:e|es|ing|ed)|knock ?(?:down|out)|chas(?:e|ed|ing) (?:down|them|him|her)|hurts?|surrender|bluff|break away|cut(?:ting)? (?:them|him|her) off|stop them before)\b/gi,
  errand: /\b(?:dodg(?:e|es|ing|ed)|chas(?:e|ed|ing) (?:down|them|him|her)|knock(?:s|ing|ed)? ?(?:down|out)|hurts?|struggle|run over|break away|bluff|stop them before|let them go|back off|mayhem)\b/gi,
  race: /\b(?:dodg(?:e|es|ing|ed)|chas(?:e|ed|ing) (?:down|them|him|her)|attack|knock ?(?:down|out)|hurts?|struggle|explosive|run over|break away|cut(?:ting)? (?:them|him|her) off|stop them before|hold your ground|finisher|mayhem|bluff)\b/gi,
};
const PEOPLE = /\b(?:him|her|them|people|pedestrians?|someone|somebody|everyone|anyone|rivals?|riders?|guards?|cops?|police|officers?|thie(?:f|ves)|suspects?|chip|bully|bullies|crowd|bystanders?|cyclists?)\b/i;

const MORE: readonly (readonly [Rough, RegExp])[] = [
  ['fight', /\b(?:scuffle|bouts?|fist ?fight|beat(?:ing)? up|beat (?:him|her|them) up|slug(?:ging)? (?:him|her|them)|knock(?:ing)? (?:him|her|them|over|off)|bowl(?:ing)? over|topple (?:the |his |her )?(?:guards?|cardboard)|haymaker|sucker punch|hit (?:him|her|them)|kick (?:him|her|them)|counter(?:punch)?|parry|block|guard up|keep your guard|heavy (?:punch|swing)|light (?:punch|attack)|throw a punch|fists?|bully|bullies|thugs?|goons?|raiders?|raid|bouncer|sparring)\b/i],
  ['theft', /\b(?:repo|repossess\w*|joyriders?|burglar\w*|burgl\w*|snatch(?:er|ed)?|swipe (?:a |the |his |her )?(?:car|bike|scooter)|jack (?:a |the )?(?:car|ride)|robbers?|smuggl\w*|stole|nab (?:the|a)|break-ins?|crooks?|bandits?|find a car to drive|any car will do|borrow a stranger)\b/i],
  ['police', /\b(?:chase|chasing|pursue|pursuing|takedowns?|take (?:him|her|them) down|take down (?:the )?(?:car|driver|suspect|van)|spin (?:him|her|them|it|the \w+) out|box (?:him|her|them) in|box in|pit (?:him|her|them|maneuver)|suspects?|stakeouts?|fugitives?|cuff(?:s|ed)?|on patrol|patrol (?:car|shift|duty)|police patrol|pranksters?|ringleader|tail (?:him|her|them|chip|the \w+)|follow (?:him|her|them) without|unseen|suspicion|wanted|cops?|evade|evading|flee|fleeing|run from|cut (?:him|her|them) off|corner (?:him|her|them)|catch (?:him|her|them)|stop (?:him|her|them)|losing them|lose (?:the )?(?:tail|heat)|shake (?:off|them off)|lose them|loudspeaker|speeder|dodger|bust)\b/i],
  ['harm', /\b(?:sabotag\w+|rampage|demolition|wreck (?:the |his |her |their )?(?:car|van|truck)|smash up|run (?:him|her|them) (?:over|off)|drive into (?:the )?crowd|mow down|run over|guns?|shoot (?:him|her|them)|payback|revenge)\b/i],
];
const SOFT_FRIENDLY = /\b(?:(?:at|to|from|the|this|that|front|coffee|service|order|kitchen|food|pickup|next|behind|over|by|near) (?:the )?counter|counter (?:staff|service)|(?:a|the|this|next|city|one|two|three|few|whole|every|each|per|same) block|block (?:party|ahead|away|long)|blocks?|bust (?:a move)|(?:if|you|they|i|we|she|he|always|ever|just|really) wanted|wanted to|help wanted|knock(?:ing)? (?:over|off) (?:the |a |some )?(?:cones?|cans?|pins?|cups?|dust|snow)|knock off|snatch (?:a |the )?(?:bite|snack|seat|win|lead|disc|ball|catch)|(?:glue|nail|water|paint|heat|spray|staple|starting) gun|gun it|bust a|shake off (?:the )?(?:rust|nerves|snow|water|dust)|run from (?:the )?(?:start|here|there)|block (?:the )?(?:ball|shot|spike|kick|serve|net)|(?:to )?block (?:it|at)|unseen (?:sights?|corners?))\b/gi;

const SOFT_LOCAL: Record<Field, RegExp | null> = {
  street: null,
  fire: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|evade|flee|run from|unseen|run over|box in|stop (?:him|her|them)|shake off)\b/gi,
  medic: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|stop (?:him|her|them)|evade|unseen|run over|shake off|losing them)\b/gi,
  game: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|stop (?:him|her|them)|cut (?:him|her|them) off|shake off|lose them|losing them|evade|snatch(?:ed)?|nab (?:the|a)|run over|bust|unseen|run from|bouts?)\b/gi,
  skate: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|shake off|lose them|losing them|evade|snatch(?:ed)?|run over|bust|unseen|run from)\b/gi,
  orient: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|stop (?:him|her|them)|cut (?:him|her|them) off|shake off|lose them|losing them|evade|unseen|run over)\b/gi,
  errand: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|stop (?:him|her|them)|cut (?:him|her|them) off|shake off|lose them|losing them|evade|unseen|run over|snatch(?:ed)?|nab (?:the|a))\b/gi,
  race: /\b(?:counter|block|chase|chasing|knock(?:ing)? (?:over|off)|catch (?:him|her|them)|stop (?:him|her|them)|cut (?:him|her|them) off|shake off|lose them|losing them|evade|unseen|run over|bust)\b/gi,
};

const TOKENS = /\{(?:key|press|hold):\w+(?:@\w+)?\}/g;
const FIGHT_TOKEN = /\{(?:key|press|hold):(?:heavy|(?:attack|jump)@fight|\w+@fight)\}/;

export function fieldOf(m: { id?: string; kind?: string } | null | undefined): Field {
  const s = `${m?.id ?? ''} ${m?.kind ?? ''}`.toLowerCase();
  if (/fire/.test(s)) return 'fire';
  if (/medic|care\b|jobs-care|ambulance|rescue|nbike/.test(s)) return 'medic';
  if (/skate/.test(s)) return 'skate';
  if (/orient|treasure|explore|hunt/.test(s)) return 'orient';
  if (/pastimes|quadlife|inside(gym|night|study|union)|basketball|volley|field_goals|disc|drum|fair|sport|chess|darts|bowl|hoops|kicks|soccer|tennis|golf|pool/.test(s)) return 'game';
  if (/rac(e|ing)|sprint|time_trial|stoplight|challenge|showoff|dash|stunt|parking|driving_school/.test(s)) return 'race';
  if (/errand|deliver|taxi|cabby|gig|moving|veo|tour|collect|photo|roadtrip|mail|lantern|intro|parcel|lift|stranded|relay|search|jobs-box|auto_repair|ride_request|bike_share|riddle|guide/.test(s)) return 'errand';
  return 'street';
}

const seen = new Map<string, Rough | null>();
export function roughOf(text: string | null | undefined, field: Field = 'street'): Rough | null {
  if (!text || typeof text !== 'string') return null;
  const k = `${field}|${text}`;
  if (seen.has(k)) return seen.get(k)!;
  let out: Rough | null = null;
  if (FIGHT_TOKEN.test(text)) out = 'fight';
  else {
    let t = text.replace(TOKENS, ' ').replace(FRIENDLY, ' ');
    const local = LOCAL[field];
    if (local) t = t.replace(local, (w, at: number) => (keepsRough(t, at, w, field) ? w : ' '));
    out = roughIn(t);
    if (!out) {
      let u = t.replace(SOFT_FRIENDLY, ' ');
      const soft = SOFT_LOCAL[field];
      if (soft) u = u.replace(soft, (w, at: number) => (keepsRough(u, at, w, field) ? w : ' '));
      if (!/\b(?:hit|punch|blow|attack|fight)\b/i.test(u)) u = u.replace(/\b(?:counter|block|wanted|bust|unseen|run from|shake off|lose them|losing them|catch (?:him|her|them)|stop (?:him|her|them)|cut (?:him|her|them) off|snatch(?:ed)?|nab (?:the|a)|knock off)\b/gi, (w) => (/^(?:block|counter)$/i.test(w) && /^\s*(?:block|counter)\s*$/i.test(u) ? w : ' '));
      for (const [r, re] of MORE) if (re.test(u)) { out = r; break; }
    }
  }
  if (seen.size > 1500) seen.clear();
  seen.set(k, out);
  return out;
}

function keepsRough(t: string, at: number, w: string, field: Field) {
  if (/^(?:hurt|injur)/i.test(w) || (field === 'fire' && /^(?:explo|kill|fight|pull|drag|set)/i.test(w)) || (field === 'medic' && /^(?:pull|drag)/i.test(w))) return false;
  const after = t.slice(at + w.length, at + w.length + 24);
  if (field === 'game' || field === 'race' || field === 'orient' || field === 'errand' || field === 'medic') return /\b(?:cops?|police|officers?|thie(?:f|ves)|suspects?|pedestrians?|bystanders?|guards?)\b/i.test(after) || /^\s*(?:a |the |his |her )?(?:car|bike|scooter|wallet)\b/i.test(after) && /steal/i.test(w);
  return PEOPLE.test(after);
}

export function friendly(text: string | null | undefined, field: Field = 'street') {
  if (!peaceful()) return true;
  const r = roughOf(text, field);
  return !r || allows(r);
}

const CAP = String.raw`(?:\[[^\]\n]{1,24}\]|\{(?:key|press|hold):\w+(?:@\w+)?\}|\{\w\}|\((?:F|E|H|Y|X)\)|(?:[Pp]ress|[Hh]old|[Tt]ap) (?:[A-Z]|Space|Shift|LB|RB|LT|RT|L3)\b|[Cc]lick\b)`;
const CAP_AT = new RegExp(CAP);
const SPLIT = new RegExp(String.raw`(\s*[·•|;]\s*|\s+/\s+|(?<=[.!?])\s+|,\s*(?:(?:and|or|then)\s+)?|\s+(?:and then|then|and|or)\s+(?=\S))`);
const CAPS = new RegExp(CAP, 'g');
const bare = (t: string) => !/[a-z]{2}/i.test(t.replace(CAPS, '').replace(/\b(?:or|and|press|hold|tap|space|shift)\b/gi, ''));
const BARE_CAP = /^\s*(?:\S{1,5})\s+to\b/;

function split(t: string) {
  const raw = t.split(SPLIT), out = [raw[0]];
  for (let i = 1; i < raw.length; i += 2) {
    const sep = raw[i], p = raw[i + 1] ?? '';
    if (/^\s*(?:or|and|\/)\s*$/.test(sep) && (bare(out[out.length - 1]) || bare(p) || BARE_CAP.test(p) && bare(out[out.length - 1]))) out[out.length - 1] += sep + p;
    else out.push(sep, p);
  }
  return out;
}

export function calm(text: string, field: Field = 'street'): string {
  if (!text || friendly(text, field)) return text;
  const parts = split(text), kept: string[] = [];
  let pending = '', dropped = false;
  for (let i = 0; i < parts.length; i += 2) {
    const p = parts[i] ?? '', sep = parts[i - 1] ?? '';
    if (!friendly(p, field)) { dropped = true; if (!pending) pending = sep; continue; }
    if (!p.trim()) continue;
    if (kept.length) {
      const j = dropped && /[.!?]/.test(sep) ? sep : dropped ? (pending && !/^\s*(?:and|or)\s*$/.test(pending) ? pending : sep) : sep;
      kept.push(j || ' ');
    }
    kept.push(dropped && !kept.length ? p.replace(/^./, (c) => c.toUpperCase()) : p);
    pending = ''; dropped = false;
  }
  let out = kept.join('').trim().replace(/[\s,;·•|/]+$/, '').replace(/^(?:and|or|then)\s+/i, '');
  if (!/[a-z]{2}/i.test(out.replace(TOKENS, '').replace(/\[[^\]]*\]/g, '')) || !friendly(out, field)) return '';
  if (dropped && /[.!?]$/.test(text.trim()) && !/[.!?]$/.test(out)) out += '.';
  return out;
}
