import type { StepRule, Table, Verdict } from './kinds.ts';

const rows = (id: string, verdict: Verdict, variants: string[], other: Record<string, Verdict> = {}): Table =>
  ({ [id]: verdict, ...Object.fromEntries(variants.map((v) => [`${id}:${v}`, verdict])), ...Object.fromEntries(Object.entries(other).map(([v, w]) => [`${id}:${v}`, w])) });

export const ENCOUNTERS: Table = {
  ...rows('encounters-chase', 'fight', ['sandwich', 'laptop', 'gym-bag', 'messenger-bag', 'scuffle', 'tough-scuffle', 'bluff', 'panic'],
    { tackle: 'chase', spill: 'chase', 'on-bike': 'chase' }),
  ...rows('encounters-bike', 'chase', ['on-foot', 'riding', 'unseat', 'throw', 'spill'],
    { scuffle: 'fight', 'tough-scuffle': 'fight', bluff: 'fight', panic: 'fight' }),
  ...rows('encounters-prankster', 'chase', ['jello', 'leaf', 'kazoo', 'showoff', 'outwit'], { takedown: 'harm' }),
  ...rows('encounters-getaway', 'getaway', ['thesis', 'cake', 'robot', 'trophy', 'chase', 'cutoff']),
  ...rows('encounters-joyride', 'chase', ['bessie', 'comet', 'dumpling', 'meatloaf', 'solo', 'together']),
  'encounters-roadside*': 'chase',
  'encounters-chase*': 'fight', 'encounters-bike*': 'chase', 'encounters-joyride*': 'chase', 'encounters-getaway*': 'getaway', 'encounters-prankster*': 'chase',

  ...rows('encounters-sprint', 'friendly', ['foot', 'bike', 'scooter']),
  ...rows('encounters-relay', 'friendly', ['lunch', 'tube', 'duffel', 'books', 'foot', 'bike']),
  ...rows('encounters-search', 'friendly', ['phone', 'case', 'keys']),
  ...rows('encounters-stranded', 'friendly', [
    'classic-kit', 'classic-jump',
    'overheat', 'overheat-coolant', 'overheat-tape', 'flat', 'flat-jack', 'flat-foam', 'nervous', 'nervous-coach', 'nervous-manual',
    'dead', 'dead-escort', 'dead-friend', 'lockout', 'lockout-hunt', 'lockout-spare',
    'battery', 'battery-jump', 'battery-lift', 'fuel', 'fuel-gas', 'fuel-lift',
  ]),
  ...rows('encounters-lift', 'friendly', ['exam', 'group', 'souffle', 'feet', 'cones'], { 'cheer-crash': 'harm' }),
  ...rows('encounters-challenge', 'friendly', ['stoplight']),
  ...rows('encounters-flair', 'friendly', ['shortcut', 'vault', 'hop', 'weave', 'drift', 'air', 'lawn', 'strike', 'blast'], { shave: 'harm' }),

  'sparring*': 'fight', 'sparring-club': 'fight', 'sparring-tryout': 'fight', 'sparring-gauntlet': 'fight', 'sparring-title': 'fight',
  'sparring-club:ring': 'fight',

  'entry-thief*': 'fight', 'entry-thief-scuffle': 'fight', 'entry-thief-tough': 'fight', 'entry-thief-bluff': 'fight', 'entry-thief-panic': 'fight',
  'entry-thief-beaten': 'fight', 'entry-thief-linger': 'chase', 'entry-thief-unseat': 'harm',
  'entry-thief-rejoin': 'friendly',
};

const KEPT = /^encounters-(sprint|relay|search|stranded|lift|challenge)$/;

export const ENCOUNTER_STEPS: StepRule[] = [
  { mission: /^encounters-(sprint|challenge)$/, match: /^Beat \w+ to /, verdict: 'friendly' },
  { mission: /^encounters-relay$/, match: /^(Catch \w+|Return \w+’s |Give \w+ the |Call out to \w+$)/, verdict: 'friendly' },
  { mission: /^encounters-search$/, match: /^(Find the (phone|earbuds|keys)( near |$)|Return the (phone|earbuds|keys)$|Pick up the (phone|earbuds|keys)$|Help find \w+’s |Give \w+ the )/, verdict: 'friendly' },
  { mission: /^encounters-(lift|stranded)$/, match: /^((Drive|Floor it) to |(Drive|Walk) \w+ to |Drive \w+ to |Drive to |Drive the gas back to |Wait for \w+$|Give \w+ a lift$)/, verdict: 'friendly' },
  { mission: /^encounters-/, match: /\b(get (the )?\w+( \w+)? back|catch the bike thief|ride the bike back|ride the recovered bike|grab the spare bike|bluff the thief)\b/i, verdict: 'chase' },
  { mission: /^encounters-/, match: /\b(run (them|him|her) down|cut (them|him|her) off|stop them|stop the (jell-o|leaf|kazoo|turbo)|beat or stop|box (them|him|her) in|pit|prankster|bandit|joyrid\w*)\b/i, verdict: 'chase' },
  { mission: /^encounters-/, match: /\b(off the road|brakes hacked|strike now|tackle|knock \w+ off)\b/i, verdict: 'harm' },
  { mission: /^encounters-/, match: /\b(break in|break into|hotwire|pick the lock|snatch|swipe|shoplift\w*)\b/i, verdict: 'theft' },
  { mission: /^sparring/, match: /./, verdict: 'fight' },
];
