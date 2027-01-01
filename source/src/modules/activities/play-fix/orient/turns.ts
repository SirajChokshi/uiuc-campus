import type { XZ } from '../../../../core/data.ts';
import type { PackHost } from '../../packs.ts';
import type { Activity, Plan } from '../../plan.ts';

interface Try { a: Activity; n: number }
interface Loop { coming?: Try; plan(a: Activity, here: XZ, n: number, kitchen: unknown): { plan: Plan | null; t: Try } }

export function keepTurns(h: PackHost, ids: readonly string[]) {
  const f = (h.ctx.services?.activities as { flow?: Loop } | undefined)?.flow;
  if (!f?.plan) return;
  const plan = f.plan.bind(f);
  f.plan = (a, here, n, kitchen) => {
    if (!ids.includes(a.id)) return plan(a, here, n, kitchen);
    const again = f.coming?.a === a ? f.coming : undefined, key = `turn.${a.id}`;
    const turn = again ? again.n : Math.max(h.eco.num(key), h.completions(a.id));
    const own = a.plan;
    a.plan = (from, _n, rng) => own(from, turn, rng);
    try {
      const made = plan(a, here, turn, kitchen);
      if (!again && made.plan) h.eco.set(key, turn + 1);
      return made;
    } finally { a.plan = own; }
  };
}
