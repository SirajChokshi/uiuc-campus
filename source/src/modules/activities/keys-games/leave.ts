import type { Input } from '../../../core/input.ts';
import { controlName } from '../../../core/keys/prompt.ts';
import { LeaveHint } from '../nplay/leave.ts';
import { guardBoard } from '../peaceful-offers/hints.ts';

interface Round { exit?: unknown }
const joined = new WeakSet<LeaveHint>();

export function claimGame(s: { ctx: { input: Input }; data: Record<string, unknown> }) {
  guardBoard((s.data?.game as { ui?: Parameters<typeof guardBoard>[0] } | undefined)?.ui);
  const input = s.ctx?.input;
  if (!input?.controls) return;
  const exit = (s.data.game as Round | undefined)?.exit;
  if (!(exit instanceof LeaveHint) || joined.has(exit)) return;
  joined.add(exit);
  const { cap } = exit as unknown as { cap: HTMLElement }, tick = exit.tick.bind(exit);
  exit.tick = (dt, on) => {
    if (on) input.controls?.claim('game');
    const left = tick(dt, on);
    if (on && !left) {
      const name = controlName('leave', 'game', input.usingPad);
      if (name && cap.textContent !== name) cap.textContent = name;
    }
    return left;
  };
}
