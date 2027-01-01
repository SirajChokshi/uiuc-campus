import type { Interaction } from '../../../core/interactions.ts';
import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Session } from '../packs.ts';
import { TALK, WAIT, WALK } from './firstday-lines.ts';

export type CaseyAsk = 'talk' | 'wait' | 'walk';
const LOW = -0.9;
const LABELS: Record<CaseyAsk, string> = { talk: TALK, wait: WAIT, walk: WALK };
const OURS = new Set(Object.values(LABELS));

export function caseyPrompts(s: Session, at: () => XZ | null, ask: () => CaseyAsk | null, run: (a: CaseyAsk) => void) {
  const spot = () => { const p = at() ?? s.here; return s.ground(p, 0); };
  for (const a of ['talk', 'wait', 'walk'] as const) {
    s.prompt({ label: LABELS[a], at: spot, radius: 4.5, priority: LOW, enabled: () => !looking && ask() === a && !taken(s), run: () => run(a) });
  }
}

let looking = false;

function taken(s: Session) {
  const I = s.ctx.interactions, me = s.here;
  if (typeof I.near !== 'function' || looking) return false;
  const { withhold: held } = I;
  looking = true;
  try {
    return I.near(me[0], me[1], 8).some((i: Interaction) => {
      if ((i.action ?? 'interact') !== 'interact' || (i.priority ?? 0) < LOW) return false;
      const label = typeof i.label === 'function' ? i.label() : i.label;
      if (OURS.has(label) || held?.call(I, i)) return false;
      const p = typeof i.at === 'function' ? i.at() : i.at;
      return !!p && dist([p.x, p.z], me) <= (i.radius ?? 2.5) + 0.5;
    });
  } finally { looking = false; }
}
