import type { LiveBus } from '../fleet.ts';
import type { Pattern } from '../network.ts';
import type { Junction } from '../path.ts';
import { rideTime } from '../sim.ts';

const TRAFFIC = 1.15;
const LIGHT = 11, SIGN = 7;
const SETTLE = 4;
const NOSE = 6;

interface Delays { js: Junction[]; at: Float64Array; sum: Float64Array; lost: Float64Array }
const cache = new WeakMap<Pattern, Delays>();

function delays(p: Pattern): Delays {
  let d = cache.get(p);
  if (!d) {
    const js = [...p.path.junctions].sort((a, b) => a.s - a.back - (b.s - b.back)), n = js.length;
    d = { js, at: new Float64Array(n), sum: new Float64Array(n + 1), lost: new Float64Array(n) };
    for (let k = 0; k < n; k++) {
      d.at[k] = js[k].s - js[k].back - NOSE;
      d.lost[k] = js[k].kind === 'stop' ? SIGN : LIGHT;
      d.sum[k + 1] = d.sum[k] + d.lost[k];
    }
    cache.set(p, d);
  }
  return d;
}

function first(d: Delays, s: number) {
  let lo = 0, hi = d.at.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (d.at[m] < s) lo = m + 1; else hi = m; }
  return lo;
}

export function rideEta(b: LiveBus, i: number) {
  const tr = b.trip, p = tr.pattern, d = delays(p), left = Math.max(0, b.toCall(i));
  const from = tr.s - 3, to = p.calls[i].s;
  const k = first(d, from), e = first(d, to);
  let wait = p.path.loop && to < tr.s - 1 ? d.sum[d.at.length] - d.sum[k] + d.sum[e] : d.sum[Math.max(k, e)] - d.sum[k];
  if (wait > 0 && k < d.at.length && d.at[k] - tr.s < 8) wait -= b.passed === d.js[k] ? d.lost[k] : Math.min(d.lost[k], b.waited);
  const settle = SETTLE * Math.min(1, left / 40) * (1 - 0.5 * Math.min(1, b.v / 8));
  return rideTime(tr, i) * TRAFFIC + Math.max(0, wait) + settle;
}
