import type { Behaviour } from './api.ts';

export function safely<T>(what: string, fn: () => T, or: T): T {
  try { return fn(); } catch (e) { console.error(`[activities] jobs-fire ${what}`, e); return or; }
}

export function guard(what: string, b: Behaviour): Behaviour {
  let ok = true, over = false;
  const run = <T>(fn: () => T, or: T): T => {
    if (!ok) return or;
    try { return fn(); } catch (e) { ok = false; console.error(`[activities] jobs-fire ${what}`, e); return or; }
  };
  return {
    arrive: () => run(() => b.arrive?.(), undefined),
    tick: (dt) => run(() => b.tick?.(dt), undefined),
    on: (e) => run(() => b.on?.(e), false),
    goal: () => run(() => b.goal?.(), undefined),
    hint: () => run(() => b.hint?.(), undefined),
    bars: (bars) => run(() => b.bars?.(bars), bars) ?? bars,
    busy: () => !!run(() => b.busy?.(), false),
    paint: (fx) => run(() => b.paint?.(fx), undefined),
    end: () => { if (over) return; over = true; ok = false; safely(what, () => b.end?.(), undefined); },
  };
}
