import type { StepRule, Table, Verdict } from './kinds.ts';

export const PEOPLE: Table = { 'sparring-club': 'fight', 'encounters-scuffle*': 'fight', 'encounters-chase': 'fight', 'encounters-bike': 'chase' };

export const PEOPLE_STEPS: StepRule[] = [
  { match: /^step into the ring for /i, verdict: 'fight' },
  { match: /^beat .+ \(round \d+\)/i, verdict: 'fight' },
  { match: /^get the .+ back$/i, verdict: 'fight', mission: /^encounters-(chase|bike)/ },
  { match: /\b(tackle (him|her|them|the (runner|thief|suspect))|shove (him|her|them)|knock (him|her|them) (over|down|off|out)|unseat)\b/i, verdict: 'fight' },
  { match: /\b(run (him|her|them) (over|down)|bowl (him|her|them) over)\b/i, verdict: 'harm' },
];

export const PEOPLE_ACTS = {
  seize: 'harm', offence: 'harm', retain: 'harm', 'actor-hit': 'harm', 'actor-lend': 'fight',
  bump: 'harm', topple: 'harm', shove: 'fight', jolt: 'harm', alarm: 'harm',
  'run-over': 'harm', 'car-shove': 'harm', 'rider-jolt': 'harm',
  engage: 'fight', offer: 'fight', lend: 'fight', scuffle: 'fight', 'spar-drill': 'fight', 'thief-panic': 'fight', spar: 'fight',
  unseat: 'harm', 'rider-catch': 'chase', grab: 'fight', tackle: 'fight',
  mascot: 'harm', 'cardboard-guard': 'fight', 'prop-knock': 'harm', 'prop-punch': 'fight',
  enrol: 'friendly', 'walk-round': 'friendly', 'say-sorry': 'friendly', leap: 'friendly', 'owner-lead': 'friendly',
  patient: 'friendly', 'ball-game': 'friendly', 'skate-bail': 'friendly', 'welcome-sign': 'friendly',
} satisfies Record<string, Verdict>;
