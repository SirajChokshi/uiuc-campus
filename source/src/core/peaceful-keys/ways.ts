const ROOMS = /\b(?:boxing|wrestling|sparring|combatives?|fighting|grappling|takedowns?)(?: (?:and|&) \w+)? (?:rooms?|gyms?|gymnasium|halls?|studio|lounge|arena|practice room|training room|locker rooms?)\b/gi;
const STREET = /\b(?:\d{1,5}[a-z]? (?:[nsew]\.? )?)?(?:bash|chase|dodge|smash|wreck|burn) (?:court|ct|street|st|avenue|ave|road|rd|drive|dr|lane|ln|hall|lounge|boulevard|blvd|place|pl)\b/gi;
const SPORT = /^(?:(?:(?:floor|level|basement|b?\d{1,2}|g|l) ?\w{0,3} ?[·:-] ?)?|(?:(?:take|ride|use|climb|descend|ascend|walk|go|head|continue|follow|cross|open|through|up|down|upstairs|downstairs|to|into|stairs?|stairwell|staircase|elevator|lift|ramp|door|doorway|hallway)\b.*\b(?:to|into|toward|towards) )(?:the )?)(?:boxing|wrestling|combatives?)$/i;
export const withoutRooms = (label: string) => (SPORT.test(label.trim()) ? label.replace(/\S+\s*$/, 'room') : label.replace(ROOMS, 'room').replace(STREET, 'street'));

const CHASED = 'rover|book rover|robot|biscuit|arlo|records?|times?|clock|ghost|pace|leaders?|lead|gold|medal|score|high score|combo|best|personal best|tips?|bonus(?:es)?|prize|flags?|flyers?|papers?|notes|sheet music|leaf|leaves|balloons?|bubbles?|kites?|disc|frisbees?|firefl(?:y|ies)|embers|sunset|sunrise|light|rainbow|lost things|lost items|oranges|books|cue cards|hat|scarf|umbrella|wind|ball|signal|customers?|recipients?|joggers?|tag|lap|pack|ledger|strays|acorns|luggage';
const DET = '(?:(?:the|a|an|your|our|his|her|their|that|those|some|my|more|another|runaway|loose|lost|stray|new|next|old|faster|cleaner|scattered|spilled|moving|\\$[\\d.]+|[\\w.]+[’\']s)\\s+){0,4}';
const FRIENDLY_CHASE = new RegExp(`\\b(?:chase|chasing|chased|pursue)\\s+(?:down\\s+)?${DET}(?:${CHASED})\\b|\\b(?:scavenger|treasure|ghost|record|rover|paper|tag|friendly) chase\\b`, 'gi');
const OWN_CHASE: [RegExp, RegExp][] = [
  [/^errands-rover/, /\b(?:chase|chasing) (?:down )?(?:him|it|after him)(?: down)?\b|\b(?:the |a |average |this )chase\b|^chase$/gi],
  [/^errands-mail/, /\b(?:chase|chasing) (?:down )?(?:me|them|him|her|wren|tomasz|imani|felix|sunita|callum|bao|rosa)(?: down)?\b/gi],
  [/^pastimes-/, /\b(?:chase|chasing) (?:down )?(?:it|them)(?: down)?\b/gi],
  [/^jobs-(?:medic|care|fire|moving)/, /\b(?:chase|chasing) (?:down )?(?:the )?(?:it|them|what bounces|wandering)(?: down)?\b/gi],
];

export function withoutChase(id: string, label: string): string {
  let rest = label.replace(FRIENDLY_CHASE, ' ');
  for (const [ids, words] of OWN_CHASE) if (ids.test(id)) rest = rest.replace(words, ' ');
  return rest;
}

export const roughLeft = (rest: string) => /\b(?:thie(?:f|ves)|theft|steal\w*|stole|stolen|joyrid\w*|getaway|suspects?|police|cops?|pursuit|sparring|spar|boxing club|fight club|punch\w*|brawl\w*|rob\w*|heist|repo|arrest\w*|takedowns?|backup|boss|speeder|lookout|pranksters?|chase|chasing|chased)\b/i.test(rest);

interface Row { label: string | (() => string); rough?: unknown; theft?: unknown; mission?: unknown }
const LIFT = /^(?:elevator|lift)$/i;
function read(m: unknown): unknown {
  if (typeof m !== 'function') return m;
  try { return (m as () => unknown)(); } catch { return true; }
}

export function keepLift(title: string, rows: readonly Row[]) {
  if (!LIFT.test(title.trim())) return;
  for (const r of rows) {
    if (!Object.isExtensible(r) || read(r.mission) || read(r.rough) !== undefined) continue;
    if (/^(?:Start|Replay|Retry|Continue|Resume|Join|Accept|Begin)\b[^:]{0,6}:/.test(typeof r.label === 'function' ? r.label() : r.label)) continue;
    if (read(r.theft) === true) continue;
    r.rough = false;
    r.theft = false;
  }
}
