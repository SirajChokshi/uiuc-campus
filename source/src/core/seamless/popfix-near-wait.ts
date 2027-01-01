
export const BEYOND = 300;

export const beyondStats = { ms: 0, most: 0 };

const open: Promise<unknown>[][] = [];
let spent = 0;

export function beyondSettle(job: Promise<unknown>) { open.at(-1)?.push(job.catch(() => {})); }

export function newScreen() { spent = 0; }

async function afterSettle(jobs: Promise<unknown>[]) {
  const left = BEYOND - spent;
  if (!jobs.length || left <= 0) return;
  const t0 = performance.now();
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.all(jobs), new Promise((ok) => { t = setTimeout(ok, left); })]);
  clearTimeout(t);
  const ms = performance.now() - t0;
  spent += ms;
  beyondStats.ms += Math.round(ms); beyondStats.most = Math.max(beyondStats.most, Math.round(spent));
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
