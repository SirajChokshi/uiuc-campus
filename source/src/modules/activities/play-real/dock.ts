const docked = new WeakMap<object, number>();
export const dock = (run: object, share: number) => { if (share > 0) docked.set(run, Math.min(1, (docked.get(run) ?? 0) + share)); };
export const kept = (run: object | null) => 1 - ((run && docked.get(run)) || 0);
