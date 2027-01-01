import type { Case, Way } from '../play-remix/stranded/cases.ts';
import { stepAllowed } from '../peaceful-missions/index.ts';
import { encountersPeaceful, variantAllowed } from './rules.ts';

function asks(w: Way): string[] {
  const out = [w.title];
  for (const k of ['grab', 'give', 'walk', 'ask', 'back'] as const) if (k in w) { const t = (w as unknown as Record<string, unknown>)[k]; if (typeof t === 'string') out.push(t); }
  if ('job' in w && w.job) out.push(w.job.text, ...w.job.tasks);
  if ('calm' in w) out.push(w.calm.text, ...w.calm.tasks);
  return out;
}

export const wayAllowed = (c: Case, w: Way) => !encountersPeaceful()
  || (variantAllowed('stranded', `${c.id}-${w.id}`, w.title) && asks(w).every((t) => stepAllowed('encounters-stranded', t)));

export const breakdownAllowed = (c: Case) => !encountersPeaceful()
  || (variantAllowed('stranded', c.id, c.name) && c.ways.every((w) => wayAllowed(c, w)));
