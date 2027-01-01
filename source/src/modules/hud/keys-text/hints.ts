import type { ActivePrompt } from '../../../core/interactions.ts';
import { now } from '../../../core/keys/prompt.ts';
import { viaWheel } from './caps.ts';
import { here, padNow } from './words.ts';

const PART = /^(\{(?:key|press|hold):\w+(?:@\w+)?\}|[A-Z]|Space|Shift|Enter|Tab|Alt|Esc|WASD|[WASD]\/[WASD]|Click|Right click|Mouse): (.{1,24})$/i;

export function liveHints(t: string): [string, string][] | null {
  if (!t.includes('·')) return null;
  const parts = t.split(/\s*·\s*/).map((p) => PART.exec(p));
  if (parts.length < 2 || !parts.every((p) => p && (p[1].length > 1 || p[1] === p[1].toUpperCase()))) return null;
  return parts.map((p) => [p![1], p![2][0].toUpperCase() + p![2].slice(1)]);
}

export function wheelLast(list: ActivePrompt[]): ActivePrompt[] {
  if (!now.live || list.length < 2) return list;
  const c = here(), pad = padNow(), late = list.filter((p) => viaWheel(p.action, c, pad));
  return late.length && late.length < list.length ? [...list.filter((p) => !late.includes(p)), ...late] : list;
}
