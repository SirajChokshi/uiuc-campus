
import { ahead, type AheadHost } from '../../../core/hillclimb/walkin-ahead-host.ts';
import type { Motion } from '../../../core/preload-approach.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Fill } from './walkin-ahead-budget.ts';
import { SPRINT, type Seen } from './walkin-ahead-choose.ts';
import { Gate } from './walkin-ahead-draw.ts';
import type { Allowance } from './walkin-ahead-files.ts';
import type { WalkIn } from './walkin-api.ts';
import { budgetFor } from './walkin-budget.ts';

const SHARE = 0.5;
export const SPRINT_FROM = 14;

export const hostNow = (): AheadHost | null => ahead.host;

export interface Cut {
  host: AheadHost;
  gate: Gate;
  allowance: Allowance;
  fill(): Fill;
  busy(): boolean;
  mayGuess(s: Seen<unknown>, m: Motion): boolean;
  mayWant(d: number, m: Motion | null): boolean;
  mayFetch(m: Motion): boolean;
  owed(): number;
}

const sprinting = (m: Motion) => m.speed > SPRINT;

export function cutFor(w: WalkIn, H: AheadHost | null = hostNow()): Cut | null {
  if (!H) return null;
  const ctx: Ctx = w.ctx, N = H.net;
  budgetFor(ctx).follow({ pressure: () => H.memory.pressure() });
  return {
    host: H, gate: new Gate(w, H),
    allowance: { own: N.own, all: N.all, share: SHARE, requests: () => N.requests() },
    fill() {
      const m = H.memory.read();
      return { heap: 0, stream: 0, gpu: Math.max(m.cpu / m.cpuSoft, m.gpu / m.gpuSoft) };
    },
    busy: () => N.busy(),

    mayGuess: (s, m) => !sprinting(m) || s.d < SPRINT_FROM,
    mayWant: (d, m) => !m || !sprinting(m) || d < SPRINT_FROM,
    mayFetch: (m) => !sprinting(m),
    owed: () => H.memory.owed(),
  };
}
