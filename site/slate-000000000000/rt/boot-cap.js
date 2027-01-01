// The one allowance of extra time that every wait of the loading screen shares. Time counts once while any of them
// holds the screen. What is still missing when it runs out arrives in play.

/** Longest extra wait in ms, all waits together. */
export const CAP = 15000;

export function bootCap(most = CAP, now = () => performance.now()) {
  let used = 0, since = 0, timer = 0;
  const open = new Set(), kept = new Map();
  const spent = () => used + (open.size ? now() - since : 0);
  const left = () => Math.max(0, most - spent());
  /** What `name` may wait. Time kept for others is out of its reach. */
  const leftFor = (name) => {
    let l = left();
    for (const [k, ms] of kept) if (k !== name) l -= ms;
    return Math.max(0, l);
  };
  const check = () => {
    clearTimeout(timer); timer = 0;
    if (!open.size) return;
    for (const w of [...open]) if (leftFor(w.name) <= 0) { open.delete(w); w.end(); }
    if (open.size) timer = setTimeout(check, Math.min(...[...open].map((w) => leftFor(w.name))));
    else used += now() - since;
  };
  return {
    get left() { return left(); },
    get spent() { return Math.min(most, spent()); },
    leftFor,
    /** Keeps `ms` of the allowance for waits called `name`. 0 gives it back. */
    keep(name, ms) { if (ms > 0) kept.set(name, ms); else kept.delete(name); check(); },
    /** Resolves with `job`, or undefined once the allowance is spent. */
    async wait(job, name = '') {
      if (leftFor(name) <= 0) { Promise.resolve(job).catch(() => {}); return undefined; }
      if (!open.size) since = now();
      const w = { name, end: null }, out = new Promise((ok) => { w.end = () => ok(undefined); });
      open.add(w); check();
      try { return await Promise.race([job, out]); } finally {
        if (open.delete(w)) {
          if (!open.size) { used += now() - since; clearTimeout(timer); timer = 0; } else check();
        }
      }
    },
  };
}

/** The allowance of `app`. */
export const capOf = (app) => (app.bootCap ??= bootCap());
