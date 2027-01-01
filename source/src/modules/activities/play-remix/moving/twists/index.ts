import type { KindDef } from '../api.ts';
import { bid } from './bid.ts';
import { finale } from './finale.ts';
import { whim } from './whim.ts';

export const KINDS: KindDef[] = [whim, bid, finale];
