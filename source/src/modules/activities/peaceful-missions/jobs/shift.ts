import { missionAllowed, stepAllowed } from '../index.ts';
import { keepPlanned, peacefulJobs } from './variants.ts';

interface Live { activity?: { id: string; kind?: string; name?: string }; step?: { text: string } }

export const shiftMood = <T extends string | undefined>(mood: T): T => (mood === 'chase' && peacefulJobs() ? 'drive' as T : mood);
export const shiftSound = (name: string) => (name === 'explosion' && peacefulJobs() ? 'wreck_ignite' : name);

export function shiftAllowed(s: Live) {
  const a = s.activity;
  if (!a || !peacefulJobs()) return true;
  return missionAllowed(a) && stepAllowed(a.id, s.step?.text ?? '');
}

export const promptAllowed = (s: Live, label: string) => !s.activity || !peacefulJobs() || (missionAllowed(s.activity) && stepAllowed(s.activity.id, label));

export const keepsStreak = (s: Live) => !shiftAllowed(s);

export function keepCalls(s: Live, plan: unknown) {
  const id = s.activity?.id, p = plan as { calls?: unknown; rounds?: unknown; scenes?: unknown } | null;
  if (!id || !p || !peacefulJobs()) return true;
  const list = id === 'jobs-medic' ? p.calls : id === 'jobs-moving' ? p.rounds : id === 'jobs-fire' ? p.scenes : undefined;
  return !Array.isArray(list) || !list.length || keepPlanned(id, list);
}
