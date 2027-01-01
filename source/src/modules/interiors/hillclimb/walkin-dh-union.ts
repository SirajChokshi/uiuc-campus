

import { RISER, SILL, TREAD } from './walkin-dh.ts';
import type { Fix } from './walkin-dh-fix.ts';
import type { Flight } from './walkin-dh-view-hook.ts';

export const fixes: Record<string, Fix> = {
  int_illini_union: {
    shift: 0,
    exits: {
      e0: { side: 'in', outY: 1.74, inY: 2.26, landing: 0.6, note: 'Real vestibule steps up inside the step-free Green Street doors; built by walkin-dh-union.' },
      e1: { side: 'in', outY: 2.65, inY: 2.26, landing: 0.65, note: 'Quad terrace fixed by lidar; steps down inside, built by walkin-dh-union.' },
      e2: { side: 'in', outY: 2.65, inY: 2.26, landing: 0.65, note: 'Quad terrace fixed by lidar; steps down inside, built by walkin-dh-union.' },
    },
  },
};

export const MOST = 1, GOING = Math.max(TREAD, 0.32);
export const CLEAR = 0.45;

export interface Layout {
  dy: number;
  landing: number; going: number; rise: number; n: number;
  risers: { t: number; y: number }[];
  end: number;
}

export function layout(dy: number, landing: number, room = Infinity): Layout | null {
  const h = Math.abs(dy);
  if (!(h > SILL) || h > MOST) return null;
  const n = Math.ceil(h / RISER - 1e-6), rise = h / n;
  let going = GOING, l = landing;
  const need = (g: number, k: number) => k + (n - 1) * g;
  if (need(going, l) > room) { going = TREAD; l = Math.max(Math.min(landing, 0.35), Math.min(landing, room - (n - 1) * going)); }
  if (need(going, l) > room + 1e-6) return null;
  const risers = Array.from({ length: n }, (_, i) => ({ t: -(l + i * going), y: i === n - 1 ? 0 : dy * (1 - (i + 1) / n) }));
  return { dy, landing: l, going, rise, n, risers, end: risers[n - 1].t };
}

export function treadAt(L: Layout, t: number) {
  let y = L.dy;
  for (const r of L.risers) if (t < r.t) y = r.y;
  return y;
}

export function walkAt(L: Layout, t: number) {
  const a = -L.landing + L.going / 2, len = L.n * L.going;
  const k = Math.min(1, Math.max(0, (a - t) / len));
  return L.dy * (1 - k);
}

export function profile(L: Layout, base: number, off: number, from: number, to: number, outY: number, out: number) {
  const step = 0.1, y: number[] = [];
  for (let t = from; t <= to + step; t += step) {
    const w = base + walkAt(L, t + off);
    y.push(t > 0 ? w + (outY - (base + L.dy)) * Math.min(1, t / Math.max(out, 0.1)) : w);
  }
  return { from, step, y };
}

export type Own = Flight & { look: false; head: number };

export const ownFlight = (base: Omit<Flight, 'risers'>, L: Layout, head: number): Own =>
  ({ ...base, risers: L.risers.map((q) => ({ t: q.t, y: base.inY + q.y })), look: false, head });
