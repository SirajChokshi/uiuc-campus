export type Steps<T = void> = Generator<void, T, void>;

let end = Infinity;
let stride = 1;

export function finish<T>(job: Steps<T>): T {
  end = Infinity;
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}

export function advance(job: Steps<unknown>, ms: number) {
  let now = performance.now(), most = 0;
  end = now + ms;
  for (;;) {
    const r = job.next();
    if (r.done) { end = Infinity; return true; }
    const then = now; now = performance.now();
    if (now - then > ms / 2) stride = Math.max(0.2, stride * 0.7); else if (now - then < ms / 8) stride = Math.min(1, stride * 1.02);
    most = Math.max(most * 0.8, now - then);
    if (now + most > end) { end = Infinity; return false; }
  }
}

export const pace = (n: number) => (end === Infinity ? Infinity : Math.ceil(n * stride));
