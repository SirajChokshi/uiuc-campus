import type { Services } from '../../../core/types.ts';
import { restart } from '../gameplay.ts';
import { timer } from '../util.ts';

export interface RunChoice {
  label: string;
  ask: string; warn: string; yes: string;
  blocked?: string;
  run(): void;
}
export interface PausedRun { company?: string; title: string; text: string; facts: string; choices: RunChoice[] }

export function pausedRun(S: Partial<Services>, away = '', failed: (why: string) => void = () => {}): PausedRun | null {
  const A = S.activities, o = A?.objective;
  if (!A || !o) return null;
  const title = o.title || A.active?.name || 'Activity', id = A.active?.id;
  const only = (f: () => void) => () => { if (A.objective && A.active?.id === id) f(); };
  const choices: RunChoice[] = [];
  const again = restart(S), chased = (S.police?.level ?? 0) > 0 && !!restart({ ...S, police: undefined });
  if (again || chased) {
    const aboard = S.transit?.riding ? 'Get off the bus first' : S.player?.mode === 'ride' && S.player.vehicle?.kind === 'taxi' ? 'Get out of the cab first' : undefined;
    choices.push({
      label: 'Restart activity', ask: 'Restart activity?', warn: `${title} starts over from the beginning.`, yes: 'Restart',
      blocked: chased ? 'Lose the police first' : aboard,
      run: only(() => { if (!again?.()) failed('Cannot restart right now'); }),
    });
  }
  choices.push({ label: 'Quit activity', ask: 'Quit activity?', warn: `Your progress in ${title} will be lost.`, yes: 'Quit', run: only(() => A.abandon()) });
  const left = typeof o.timeLeft === 'number' && Number.isFinite(o.timeLeft) ? `${timer(o.timeLeft)} left` : '';
  return { ...(o.company ? { company: o.company } : {}), title, text: o.text ?? '', facts: [o.progress, away, left].filter(Boolean).join(' · '), choices };
}
