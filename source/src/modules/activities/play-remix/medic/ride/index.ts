import type { CallDef } from '../api.ts';
import { fussy } from './fussy.ts';
import { supply } from './supply.ts';

export const calls: CallDef[] = [fussy, supply];
