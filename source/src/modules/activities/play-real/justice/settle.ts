
interface Paid { paid: number }
interface Wallet { pay(a: number, reason: string): boolean }

export function settle(r: Paid, base: number, keep: number, eco: Wallet, cash: number) {
  if (keep >= 1 || !(r.paid > 0)) return base;
  const due = Math.round(r.paid * (1 - Math.max(0, keep)));
  if (due <= 0) return base;
  const off = Math.min(due, Math.max(0, base));
  const back = Math.min(due - off, Math.max(0, Math.floor(cash)));
  const taken = back > 0 && eco.pay(back, 'Docked pay') ? back : 0;
  r.paid -= taken;
  return base - off;
}

let ending = false;
const spared = new WeakSet<object>();

export function failing<T>(fail: () => T): T {
  const was = ending; ending = true;
  try { return fail(); } finally { ending = was; }
}

export function keepRetry(attempt: object | undefined) {
  if (!attempt) return false;
  if (ending) spared.add(attempt);
  return spared.has(attempt);
}

export interface RunView { approach: boolean; countdown: number; bonus: number; paid: number; plan: { reward: number; steps: { pay?: number }[] }; session?: { data: Record<string, unknown> } }
const runs = new WeakMap<object, () => RunView | null>();
export const watchRun = (key: object, run: () => RunView | null) => { runs.set(key, run); };
export const runOf = (key: object) => runs.get(key)?.() ?? null;
