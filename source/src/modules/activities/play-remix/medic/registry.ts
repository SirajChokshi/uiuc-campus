import { calls as afoot } from './afoot/index.ts';
import type { CallDef } from './api.ts';
import { classic } from './classic.ts';
import { calls as crowd } from './crowd/index.ts';
import { calls as ride } from './ride/index.ts';

export const DEFS: Record<string, CallDef> = Object.fromEntries([classic, ...afoot, ...crowd, ...ride].map((d) => [d.kind, d]));
