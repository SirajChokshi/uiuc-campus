

export const BEYOND = 300;
export const WHOLE = { most: 4000 };

export const beyondStats = { ms: 0, most: 0, wholeMs: 0, wholeLate: 0 };

const open: Promise<unknown>[][] = [];
const wholes = new Set<{ job: Promise<unknown>; there: () => boolean }>();
let spent = 0, wholeSpent = 0;
let free = () => {};

export function beyondSettle(job: Promise<unknown>) { open.at(-1)?.push(job.catch(() => {})); }

export function wholeSettle(job: Promise<unknown>, there: () => boolean) {
  const w = { job: job.catch(() => {}), there };
  wholes.add(w);
  void w.job.then(() => wholes.delete(w));
}

export function onWholeWait(f: () => void) { free = f; }

export function newScreen() { spent = wholeSpent = 0; }

async function within(jobs: Promise<unknown>[], ms: number) {
  const t0 = performance.now();
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(jobs), new Promise((ok) => { t = setTimeout(ok, ms); })]);
  clearTimeout(t);
  return performance.now() - t0;
}

async function afterSettle(jobs: Promise<unknown>[]) {
  const left = BEYOND - spent;
  if (jobs.length && left > 0) {
    const ms = await within(jobs, left);
    spent += ms;
    beyondStats.ms += Math.round(ms); beyondStats.most = Math.max(beyondStats.most, Math.round(ms));
  }
  const owed = [...wholes].filter((w) => !w.there());
  if (!owed.length) return;
  free();
  const more = WHOLE.most - wholeSpent;
  if (more > 0) {
    const ms = await within(owed.map((w) => w.job), more);
    wholeSpent += ms;
    beyondStats.wholeMs += Math.round(ms);
  }
  beyondStats.wholeLate += owed.filter((w) => !w.there()).length;
}

export function watchSettles<A extends unknown[]>(chunks: { settle(...a: A): Promise<void> }) {
  const settle = chunks.settle.bind(chunks);
  chunks.settle = (...a: A) => {
    const jobs: Promise<unknown>[] = [];
    open.push(jobs);
    const close = () => { const i = open.indexOf(jobs); if (i >= 0) open.splice(i, 1); };
    let job: Promise<void>;
    try { job = settle(...a); } catch (e) { close(); throw e; }
    return job.then(() => { close(); return afterSettle(jobs); }, (e) => { close(); throw e; });
  };
}
