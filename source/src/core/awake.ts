

const LONGEST = 2 ** 31 - 1;

interface Timer { fn: () => void; due: number; id?: ReturnType<typeof setTimeout> }

let doc: Document | undefined;
let frozen = false;
let since: number | null = null;
let slept = 0;
const timers = new Set<Timer>();

function arm(t: Timer) {
  t.id = setTimeout(() => {
    t.id = undefined;
    sync();
    if (since !== null) return;
    timers.delete(t);
    t.fn();
  }, Math.min(LONGEST, Math.max(0, t.due - awakeNow())));
}

function sync() {
  const d = typeof document === 'undefined' ? undefined : document;
  if (d !== doc) {
    listen(doc, 'removeEventListener');
    doc = d; frozen = false;
    listen(doc, 'addEventListener');
  }
  const asleep = frozen || !!doc?.hidden, now = performance.now();
  if (asleep && since === null) {
    since = now;
    for (const t of timers) { clearTimeout(t.id); t.id = undefined; }
  } else if (!asleep && since !== null) {
    slept += Math.max(0, now - since); since = null;
    for (const t of timers) arm(t);
  }
}

const freeze = () => { frozen = true; sync(); };
const resume = () => { frozen = false; sync(); };
const changed = () => { if (!doc?.hidden) frozen = false; sync(); };

function listen(d: Document | undefined, how: 'addEventListener' | 'removeEventListener') {
  if (typeof d?.[how] !== 'function') return;
  d[how]('visibilitychange', changed);
  d[how]('freeze', freeze);
  d[how]('resume', resume);
}

export function awakeNow(): number {
  sync();
  return (since ?? performance.now()) - slept;
}

export function awakeTimeout(fn: () => void, ms: number): () => void {
  const t: Timer = { fn, due: awakeNow() + Math.max(0, ms || 0) };
  timers.add(t);
  if (since === null) arm(t);
  return () => { clearTimeout(t.id); t.id = undefined; timers.delete(t); };
}

sync();
