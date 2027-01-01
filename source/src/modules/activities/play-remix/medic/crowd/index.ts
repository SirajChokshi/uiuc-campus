import type { CallDef } from '../api.ts';
import { finale } from './finale.ts';
import { pileup } from './pileup.ts';

export const calls: CallDef[] = [pileup, finale];
