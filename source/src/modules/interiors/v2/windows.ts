import type { Pass } from './pass.ts';
import { shared } from './adopt-on.ts';
import { pass as cut4 } from './tpl-windows.ts';
import { layWindows } from './windows-lay.ts';

export const pass: Pass = shared('cut4-windows') ? cut4 : {
  plan: (s, plan) => layWindows(s, plan),
};
