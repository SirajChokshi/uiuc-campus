import { CASEY_STEPS } from '../nstory/casey-allow.ts';
import type { Listed } from '../peaceful-missions/intro.ts';
import { RESUME_OPENING, START_OPENING } from './api.ts';
import { ROAM_LIST } from './waits/allow.ts';

const exactly = (t: string) => new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

export const OPENING_STEPS: Listed[] = [
  { id: 'opening-start', what: 'Start the opening beside Casey', match: exactly(START_OPENING), mission: /^intro$/, verdict: 'friendly' },
  { id: 'opening-resume', what: 'Resume the opening beside Casey', match: exactly(RESUME_OPENING), mission: /^intro$/, verdict: 'friendly' },
];

export const OPENING_LIST: Listed[] = [...OPENING_STEPS, ...CASEY_STEPS, ...ROAM_LIST];
