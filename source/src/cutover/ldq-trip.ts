
import { cut, type Any } from './api.ts';

export const tripStats = { trips: 0, capped: 0, left: 0 };
const must = new WeakMap<object, number>();

export function needed(list: object, i: number) { must.set(list, i); }
export const isNeeded = (list: object, i: number) => must.get(list) === i;

function clock(x: number, z: number): Any {
  const L = (cut.engine?.app as Any)?.landing;
  return L?.armed && typeof L.trip === 'function' && L.takes?.(x, z) ? L : null;
}

export function beginTrip(x: number, z: number) {
  const L = clock(x, z);
  if (L) L.trip(x, z);
}

export function tripLeft(): number | null {
  const L = (cut.engine?.app as Any)?.landing;
  return L?.armed && typeof L.left === 'function' ? L.left() : null;
}

export function tripLimit(x: number, z: number): (job: Promise<unknown>) => Promise<void> {
  const L = clock(x, z);
  if (!L) return (job) => job.then(() => {});
  L.trip(x, z);
  const until = performance.now() + L.left();
  tripStats.trips++;
  return (job) => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<void>((ok) => {
      t = setTimeout(() => { tripStats.capped++; ok(); }, Math.max(0, until - performance.now()));
    });
    return Promise.race([job.then(() => {}), over]).finally(() => { clearTimeout(t); tripStats.left = Math.round(L.left()); });
  };
}
