import type { GigDef } from '../contract.ts';
import { gentle } from './gentle.ts';
import { tagalong } from './tagalong.ts';

export const RIDE: GigDef[] = [tagalong, gentle];
