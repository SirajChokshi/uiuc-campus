import { GangTurns } from '../entry-defend/turns.ts';
import type { MakePart } from './api.ts';

export const gangTurns: MakePart = (field) => new GangTurns(field);
