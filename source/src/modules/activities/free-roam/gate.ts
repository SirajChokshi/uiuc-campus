import { asksOpening } from './api.ts';

interface Timer { introAt?: number }
interface Gate { at: number; open: boolean }
const gates = new WeakMap<object, Gate>();

export const wished = (d: object) => !!gates.get(d)?.open;

export function holdOpening(d: object, q: URLSearchParams) {
  const had = gates.get(d);
  if (had) return;
  const t = d as Timer, g: Gate = { at: -1, open: asksOpening(q) };
  gates.set(d, g);
  if (typeof t.introAt === 'number' && t.introAt >= 0 && g.open) g.at = t.introAt;
  Object.defineProperty(d, 'introAt', {
    configurable: true, enumerable: true,
    get: () => g.at,
    set: (v: number) => {
      if (v < 0) { if (g.at >= 0) g.open = false; g.at = -1; return; }
      if (g.open) g.at = v;
    },
  });
}

export function spendWish(d: object) {
  const g = gates.get(d);
  if (!g) return;
  g.open = false; g.at = -1;
}

export function dropWish() {
  try {
    const u = new URL(location.href);
    if (!asksOpening(u.searchParams)) return;
    u.searchParams.delete('intro');
    history.replaceState(history.state, '', u.href);
  } catch {   }
}
