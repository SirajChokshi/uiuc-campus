
export interface Marked {
  theft?: boolean | (() => boolean);
  rough?: string | boolean | (() => string | boolean | undefined);
  play?: boolean;
  mission?: string | { id?: string; kind?: string; name?: string } | (() => string | { id?: string; kind?: string; name?: string } | null | undefined);
  label?: string | (() => string);
  action?: string;
  at?: unknown;
}
interface Prompts { blocked?(d: object): boolean }
interface Missions { stepAllowed?(id: string, text: string): boolean }

function first<T>(f: () => Record<string, T>): T {
  try { return Object.values(f())[0] ?? ({} as T); } catch { return {} as T; }
}

const prompts = { ...first<Prompts>(() => (import.meta.glob<Prompts>('../../../core/peaceful-keys/block.ts', { eager: true }))) };
const missions = { ...first<Missions>(() => (import.meta.glob<Missions>('../../activities/peaceful-missions/index.ts', { eager: true }))) };

export const askLawful = (p: Prompts, m: Missions = {}) => {
  delete prompts.blocked; delete missions.stepAllowed;
  Object.assign(prompts, p); Object.assign(missions, m);
};

export function readMark<T>(m: T | (() => T | undefined) | undefined, unread: T): T | undefined {
  if (typeof m !== 'function') return m;
  try { return (m as () => T | undefined)(); } catch { return unread; }
}

const ROOMS = /\b(?:boxing|wrestling|sparring|combatives?|fighting|grappling|takedowns?)(?: (?:and|&) \w+)? (?:rooms?|gyms?|gymnasium|halls?|studio|club|lounge|arena|practice room|training room|locker rooms?)\b/gi;
const STREET = /\b(?:\d{1,5}[a-z]? (?:[nsew]\.? )?)?(?:bash|chase|dodge|smash|wreck|burn) (?:court|ct|street|st|avenue|ave|road|rd|drive|dr|lane|ln|hall|lounge|boulevard|blvd|place|pl)\b/gi;
const SPORT = /^(?:(?:(?:floor|level|basement|b?\d{1,2}|g|l) ?\w{0,3} ?[·:-] ?)?|(?:(?:take|ride|use|climb|descend|ascend|walk|go|head|continue|follow|cross|open|through|up|down|upstairs|downstairs|to|into|stairs?|stairwell|staircase|elevator|lift|ramp|door|doorway|hallway)\b.*\b(?:to|into|toward|towards) )(?:the )?)(?:boxing|wrestling|combatives?)$/i;

const CHASED = 'rover|book rover|robot|biscuit|arlo|records?|times?|clock|ghost|pace|leaders?|lead|gold|medal|score|high score|combo|best|personal best|tips?|bonus(?:es)?|prize|flags?|flyers?|papers?|notes|sheet music|leaf|leaves|balloons?|bubbles?|kites?|disc|frisbees?|firefl(?:y|ies)|embers|sunset|sunrise|light|rainbow|lost things|lost items|oranges|books|cue cards|hat|scarf|umbrella|wind|ball|signal|customers?|recipients?|joggers?|tag|lap|pack|ledger|strays|acorns|luggage';
const DET = '(?:(?:the|a|an|your|our|his|her|their|that|those|some|my|more|another|runaway|loose|lost|stray|new|next|old|faster|cleaner|scattered|spilled|moving|\\$[\\d.]+|[\\w.]+[’\']s)\\s+){0,4}';

const HARMLESS: RegExp[] = [
  new RegExp(`\\b(?:chase|chasing|chased|pursue)\\s+(?:down\\s+)?${DET}(?:${CHASED})\\b`, 'gi'),
  /\b(?:ghost|record|rover|tag|friendly) chase\b/gi,
  /\b(?:[Aa]t|[Ff]rom|[Pp]ast|[Vv]isit|[Oo]utside|[Ii]nside|[Bb]ehind|[Pp]hotograph|[Rr]each|(?:[Dd]rive|[Ww]alk|[Gg]o|[Hh]ead|[Rr]ide|[Dd]eliver \w+) to) Chase\b(?=\s*(?:$|[,.:!)(]|for\b|and\b|on\b))/,
  /\bpunch(?:ing|ed)? (?:the |a |an |every |each |all |more |another |that |this |your |some |next )*(?:[\w$-]+-point |rich |safe |next |fake |real |orange |bonus )?(?:flags?|controls?|cards?|tickets?|checkpoints?|decoys?|posts?)\b/gi,
  /\b(?:clean|fruit) punch\b|\bpunch log\b|\bpunch! bar\b|\bbefore you punch\b|\bwhen you punch\b|\bpunch (?:first|before)\b/gi,
  /\bfight(?:ing)? (?:the |a |this )?(?:big |small )?(?:fires?|flames?|blazes?|inferno|traffic|wind|clock)\b|\b(?:snowball|food|pillow|water|snow) ?fights?\b(?! siege)|\bfire attack\b/gi,
  /\b(?:fryer|stove|grill|oven|kitchen|fire|kettle|toaster) (?:picked|picks|is picking) a fight\b|\b(?:fryer|stove|grill|oven|fire) (?:is )?fighting back\b/gi,
  /\bkill(?:ing)? (?:the |that |this )?(?:fires?|flames?|blaze|embers|engine|lights|power|gas|switch)\b|\bkill ?switch\b/gi,
  /\btackle (?:the |a |your )?(?:grill|fires?|flames?|pile|job|task|dishes)\b/gi,
  /\bknock(?:ing)? down (?:the |some )?(?:cardboard|cutouts?|decoys?|bottles)\b|\bknock out (?:a |the |some )?(?:homework|errands?|reps|set|record|lap|combo)s?\b/gi,
  /(?:\bpop )?\bsh(?:o|u)ve?[- ]?its?\b|\bboxing (?:and|&) fitness\b|\bmove-in mayhem\b|\bsecret weapon\b|\bbeat (?:him|her|them) (?:to|by)\b/gi,
  /\bsteal(?:ing)? (?:a |the )?(?:glance|look|peek|lead|ball|second|third|home|win)\b|\bbreak(?:ing)? into (?:a |an )?(?:song|dance|smile|run|sprint|sweat)\b/gi,
  /\bweekend getaway\b|\bescape the (?:maze|puzzle|crowd|noise|library)\b|\b(?:i|we|you) suspect\b|\bsuspects? (?:nothing|a thing)\b/gi,
];

const IN_PLAY = /\b(?:search area|ask a witness|knock(?:ing)? down (?:the )?(?:pins|cans|cones|blocks|cardboard|cutouts?|decoys?|bottles|stacks?|tower))\b/gi;
const LAWFUL = /\b(?:recover|return|find|rescue|report|clean up) (?:the |a |your )?stolen\b|\b(?:pick (?:the |a )?lock|break into)\b(?= (?:of |on )?(?:your|my|our)\b)|\bsteal (?:the )?\w+ back\b/gi;

export function withoutLawful(text: string, play = false, lawful = false): string {
  let t = SPORT.test(text.trim()) ? text.replace(/\S+\s*$/, 'room') : text.replace(ROOMS, 'room').replace(STREET, 'street');
  for (const r of HARMLESS) t = t.replace(r, ' ');
  if (play) t = t.replace(IN_PLAY, ' ');
  return lawful ? t.replace(LAWFUL, ' ') : t;
}

const PLAY = /\b(?:hose|spray|soak|douse|water|extinguish|put out|confetti|cannon|balloon|bubbles?|snowball|throw|toss|shoot|hoops?|basket|ball|kick|swing|catch|pass|disc|frisbee|darts?|bowl|play|drum|beat|note|photo|snap|camera|picture|trick|ollie|shove-it|spike|serve|volley|kickflip|flip|manual|grind|skate|paint|clean|wash|ring|kazoo|horn|cheer|wave|launch|aim|fire|tap|press|collect|feed|sweep|hammer|fix|repair|pump|cook|pour|scoop)\b/i;
const AT_SOMEONE = /\b(?:at|hit|kick|strike|grab|push|throw|swing|slap|shove)\s+(?:him|her|them|someone|somebody|people|the (?:driver|rider|rival))\b/i;

export const playHint = (label: string) => PLAY.test(label) && !AT_SOMEONE.test(label);

export function playAttack(label: string, item: Marked | undefined, friendly: boolean): boolean {
  if (!label.trim()) return false;
  if (prompts.blocked) {
    try { return !prompts.blocked({ ...item, label, action: 'attack' }); } catch { return false; }
  }
  return !AT_SOMEONE.test(label) && (friendly || !!item?.play || PLAY.test(label));
}

export function stepKept(id: string | undefined, label: string): boolean {
  if (!id || !missions.stepAllowed) return true;
  try { return missions.stepAllowed(id, label) !== false; } catch { return false; }
}

export const START = /^(?:Start|Replay|Retry|Continue|Resume|Join|Play|Accept|Begin|Next|Again)(?: now)?: ?(.+?)(?: · .*)?$/;
