import { TIE, TOP } from '../infra/rail/dims.ts';
import { nets } from '../infra/rail/index.ts';
import type { InfraPlan } from '../infra/plan.ts';
import { clamp, lerp } from '../util.ts';

export interface LevelTrack {
  reach?: number;
  span?: { half: number; wide: number };
}
export interface Levelled {
  base(x: number, z: number): number;
  ties(x: number, z: number): number;
  top(x: number, z: number): number;
  lift(x: number, z: number): number;
}

const CLEAR = 20;

export function levelTrack(p: InfraPlan, x: number, z: number, o: LevelTrack = {}) {
  const net = nets.get(p), hit = net?.near(x, z, 10)[0];
  if (!net || !hit) return undefined;
  const [t, s] = hit, reach = clamp(o.reach ?? 25, 4, 80);
  if (t.bridge || t.st.prof || s - reach < CLEAR || s + reach > t.len - CLEAR) return undefined;
  const meets = (a: number, b: number) => a < s + reach + CLEAR && b > s - reach - CLEAR;
  if (t.spans.some((q) => meets(q.s0, q.s1)) || t.laps.some((q) => meets(q.s0, q.s1)) || t.diamonds.some((q) => meets(q.s - q.d.reach, q.s + q.d.reach))) return undefined;
  if (net.near(x, z, 10, t).length) return undefined;
  const i0 = Math.floor((s - reach) / t.ds), i1 = Math.ceil((s + reach) / t.ds), old = t.base.slice(), y = t.base.slice();
  const hull: number[] = [];
  for (let i = i0; i <= i1; i++) {
    while (hull.length > 1) {
      const a = hull[hull.length - 2], b = hull[hull.length - 1];
      if ((old[b] - old[a]) * (i - a) > (old[i] - old[a]) * (b - a)) break;
      hull.pop();
    }
    hull.push(i);
  }
  for (let k = 1; k < hull.length; k++) for (let i = hull[k - 1] + 1; i < hull[k]; i++) y[i] = Math.max(old[i], lerp(old[hull[k - 1]], old[hull[k]], (i - hull[k - 1]) / (hull[k] - hull[k - 1])));
  const read = (a: Float32Array, q: number) => { const f = clamp(q / t.ds, 0, t.n - 1.001), j = Math.floor(f); return lerp(a[j], a[j + 1], f - j); };
  const at = (u: number, v: number) => t.line.project(u, v)[0], up = TIE + t.lift;
  const span = o.span && { s0: s - o.span.half, s1: s + o.span.half, wide: o.span.wide };
  const apply = () => {
    for (let i = i0; i <= i1; i++) t.base[i] = Math.max(t.base[i], y[i]);
    if (span) (t.carried ??= []).push(span);
  };
  const pos: number[] = [], idx: number[] = [], offs = [-4, -1.6, 1.6, 4];
  let n = 0;
  for (let i = i0; i <= i1; i++) {
    const q = i * t.ds, on = span && q > span.s0 && q < span.s1, w = on ? Math.max(1.7, span.wide) : 4;
    offs.forEach((u, k) => { const [a, b] = t.pt(q, k === 0 ? -w : k === 3 ? w : u); pos.push(a, k === 0 || k === 3 ? (on ? y[i] : Math.min(y[i], p.M.t.at(a, b))) : y[i] + up, b); });
    if (n) for (let k = 0; k < 3; k++) { const a = (n - 1) * 4 + k; idx.push(a, a + 4, a + 5, a, a + 5, a + 1); }
    n++;
  }
  const out: Levelled = {
    base: (u, v) => read(y, at(u, v)), ties: (u, v) => read(y, at(u, v)) + up, top: (u, v) => read(y, at(u, v)) + TOP + t.lift,
    lift: (u, v) => { const q = at(u, v); return read(y, q) - read(old, q); },
  };
  return { out, apply, pos, idx };
}
