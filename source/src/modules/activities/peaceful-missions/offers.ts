import type { StepRule, Table } from './kinds.ts';

export const OFFERS: Table = {
  journal: 'friendly', 'settle-in': 'friendly',
  'delivery-*': 'friendly', 'taxi-*': 'friendly', 'dash-*': 'friendly', 'tour-*': 'friendly', 'photo-*': 'friendly',
  'collectibles*': 'friendly', 'street_race*': 'friendly', 'bike_race*': 'friendly',
};
export const OFFER_STEPS: StepRule[] = [
  { match: /^(play tag with|catch up with your customer|tag them)/i, verdict: 'friendly' },
];
const CHASED = 'rover|book rover|robot|records?|times?|clock|ghost|pace|leaders?|lead|gold|medal|score|high score|combo|best|personal best|tips?|bonus(?:es)?|prize|flags?|flyers?|papers?|notes|sheet music|leaf|leaves|balloons?|bubbles?|kites?|disc|frisbees?|firefl(?:y|ies)|embers|sunset|sunrise|light|rainbow|lost things|lost items|oranges|books|cue cards|hat|scarf|umbrella|wind|ball|signal|customers?|recipients?|joggers?|ledger|strays|acorns|luggage';
const CHASE_DOWN = `\\bchase down the (?:(?:runaway|loose|lost|stray|new|next|old|faster|cleaner|scattered|spilled|moving) )*(?:${CHASED})\\b`;
const ROUGH_BESIDE = '\\b(?:thie(?:f|ves)|theft|steal\\w*|stole|stolen|joyrid\\w*|getaway|suspects?|police|cops?|pursuit|pursu\\w*|sparring|spar|fight\\w*|punch\\w*|brawl\\w*|rob\\w*|heist|repo|arrest\\w*|takedowns?|backup|boss|speeder|lookout|pranksters?|raid\\w*|chase|chasing|chased|ram|ramming)\\b';
const restOf = (t: string) => t.replace(new RegExp(CHASE_DOWN, 'gi'), ' ');
const roughBeside = (t: string) => { const rest = restOf(t); return new RegExp(ROUGH_BESIDE, 'i').test(rest) || OFFER_WORDS.some((w) => w.verdict !== 'friendly' && w.match.test(rest)); };
const beside = (t: string) => restOf(t) !== t && roughBeside(t);
const FRIENDLY_CHASE = { test: (t: string) => restOf(t) !== t && !roughBeside(t) } as unknown as RegExp;
const OTHER_FRIENDLY = /\b(punch cards?|punch in|fight song|chase (down )?the lead(er)?|chase five-star|weekend getaway|getaway weekend)\b/i;
const OTHER = { test: (t: string) => OTHER_FRIENDLY.test(t) && !beside(t) } as unknown as RegExp;

export const OFFER_WORDS: StepRule[] = [
  { match: FRIENDLY_CHASE, verdict: 'friendly' },
  { match: /\b(patrol pursuit|police patrol|boxing club|sparring|spar with|fight club)\b/i, verdict: 'fight' },
  { match: /\b(stop that thief|chase down the|stolen wheels|catch the (thief|joyrider)|getaway)\b/i, verdict: 'chase' },
  { match: OTHER, verdict: 'friendly' },
];
