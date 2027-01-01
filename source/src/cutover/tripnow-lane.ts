import { aheadStats } from '../core/seamless/tripnow-ahead.ts';
import { cut, type Lane } from './api.ts';

export const lane: Lane = {
  start() { cut.notes.tripnow = aheadStats; },
};
