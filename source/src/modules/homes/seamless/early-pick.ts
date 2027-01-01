
export const RANGE = 800, KEEP = 100;
export const FOCUS = 150;
export const SWITCH = 150;

export interface Candidate<T> {
  home: T;
  d: number;
  busy: boolean;
  open: boolean;
}

export function focusOf<T>(all: Candidate<T>[], riding: boolean): T | null {
  let best: Candidate<T> | null = null;
  for (const c of all) if ((c.busy || (!riding && c.d < FOCUS)) && (!best || (c.busy && !best.busy) || (c.busy === best.busy && c.d < best.d))) best = c;
  return best?.home ?? null;
}

export function pickNext<T>(all: Candidate<T>[], riding: boolean): T | null {
  const f = focusOf(all, riding);
  let best: Candidate<T> | null = null;
  for (const c of all) if (c.open && c.d < RANGE && (f === null || c.home === f) && (!best || c.d < best.d)) best = c;
  return best?.home ?? null;
}

export function judge<T>(all: Candidate<T>[], home: T, riding: boolean): 'go' | 'hold' | 'switch' {
  const f = focusOf(all, riding), me = all.find((c) => c.home === home);
  if (f === home) return 'go';
  if (f !== null) return all.find((c) => c.home === f)!.open ? 'switch' : 'hold';
  if (!me || me.d > RANGE + KEEP) return 'switch';
  return all.some((c) => c.open && c.home !== home && c.d < RANGE && c.d + SWITCH < me.d) ? 'switch' : 'go';
}
