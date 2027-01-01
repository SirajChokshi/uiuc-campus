import { furnishHome } from './homes-furnish.ts';
import { arrange } from './homes-layout.ts';
import { divide } from './homes-plan.ts';
import type { Pass } from './pass.ts';

export const pass: Pass = { layout: arrange, plan: divide, room: furnishHome };
