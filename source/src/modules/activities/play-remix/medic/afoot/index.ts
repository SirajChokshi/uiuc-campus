import type { CallDef } from '../api.ts';
import { fetch } from './fetch.ts';
import { wander } from './wander.ts';

export const calls: CallDef[] = [wander, fetch];
