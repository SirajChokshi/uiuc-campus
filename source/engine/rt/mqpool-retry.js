

const LIVE = 2;
const FIRST = 2000, LONGEST = 30000, FLYING = 8;

export function retries(again, stats = () => null, packs = false) {
  const waiting = new Map();
  const tries = new WeakMap();
  let timer = 0;

  function arm(ms) {
    if (timer) return;
    timer = setTimeout(run, ms);
    timer.unref?.();
  }
  function run() {
    timer = 0;
    const now = performance.now();
    let sent = 0, next = Infinity;
    for (const [t, { at, gen }] of waiting) {
      if (t.state !== LIVE || t.gen !== gen || t.mp.busy) { waiting.delete(t); continue; }
      if (at > now) { next = Math.min(next, at - now); continue; }
      if (sent >= FLYING) { next = Math.min(next, 250); continue; }
      waiting.delete(t); sent++;
      again(t);
    }
    if (waiting.size) arm(Math.max(50, next));
  }

  return {
    lost(t) {
      if (!t?.mp || t.state !== LIVE) return;
      const st = stats();
      if (st) st.lost = (st.lost ?? 0) + 1;
      t.had = -1;
      if (packs && t.raw) { t.want = 'bc7'; t.raw = false; }
      if (t.parked) { again(t); return; }
      const now = performance.now(), was = tries.get(t), n = was && now - was.at < LONGEST * 2 ? was.n + 1 : 1;
      tries.set(t, { n, at: now });
      const ms = Math.min(LONGEST, FIRST * 2 ** (n - 1));
      waiting.set(t, { at: now + ms, gen: t.gen });
      if (timer) { clearTimeout(timer); timer = 0; }
      arm(Math.min(ms, FIRST));
    },
  };
}
