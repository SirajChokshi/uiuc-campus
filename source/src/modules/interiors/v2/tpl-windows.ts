import type { Pass } from './pass.ts';
import { layWindows } from './tpl-windows-lay.ts';
import { noteStairs } from './tpl-windows-dress.ts';
import { closeBacks } from './tpl-windows-privacy.ts';

export const pass: Pass = {
  plan: (s, plan) => layWindows(s, plan),
  choose: (f) => noteStairs(f.plan, f.stairs),
  draw: (f, stage) => closeBacks(f.b, stage),
};
