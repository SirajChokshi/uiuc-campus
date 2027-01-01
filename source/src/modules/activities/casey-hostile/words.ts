import type { StepRule, Verdict } from '../peaceful-missions/kinds.ts';

const word = (w: string) => new RegExp(`(^|[-_:])(${w})([-_:]|$)`);

export const HOSTILE_WORDS: [RegExp, Verdict][] = [
  [word('confront\\w*|grudges?|revenge|vendettas?|bull(y|ies)|gangs?|gangsters?|mobs?|attackers?|assailants?|aggressors?|hostiles?|foes?|enforcer|hooligans?|retaliat\\w*|brawls|brawlers|provok\\w*'), 'fight'],
  [word('stalk\\w*|creepers?|pursu\\w*|chasers?|chased|tail|tailed|tailing|cops?|roadrage|road[-_]rage'), 'chase'],
];

const THEM = '(?:tail|stalkers?|pursuers?|chasers?|cops|police|mob|gang|bull(?:y|ies)|goons|thugs|bouncers?|security(?: guards?)?|guards?|angry \\w+|attackers?|assailants?)';
const DET = '(?:(?:the|a|an|your|that|those|this|these|his|her|their) )?';

const HOSTILE_ASKED: [RegExp, Verdict][] = [
  [/\b(?:confront(?:s|ing|ation)?|defend yourself|beat (?:up|them up)|bull(?:y|ies)|attackers?|assailants?|stop the (?:mob|gang)|square up|pick a fight|road rage)\b/i, 'fight'],
  [/\b(?:stalk(?:s|ed|ing|ers?)?|pursuers?|pursued|chased by|(?:someone|somebody|he|she|they|it)(?:[’']s| is| are|[’']re) (?:following|after|coming for) you|being followed|on your tail|tail(?:ing)? (?:him|her|them|the))\b/i, 'chase'],
  [new RegExp(`\\b(?:lose|ditch|evade|outrun|escape(?: from)?|flee(?: from)?|hide from|get away from|run(?: away)? from|avoid|shake off) ${DET}${THEM}\\b`, 'i'), 'getaway'],
  [/\b(?:lose|shake|ditch) (?:him|her|them)\b|\bshake (?:him|her|them) off\b/i, 'getaway'],
];

export const HOSTILE_STEPS: StepRule[] = HOSTILE_ASKED.map(([match, verdict]) => ({ match, verdict }));
