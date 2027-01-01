
import type { Lane } from './api.ts';
import { requireEngine } from './gatefail.ts';

export const lane: Lane = { start: (ctx) => requireEngine(ctx) };
