import type { XZ } from '../../../core/data.ts';
import type { Cut, Door, Plan, Wall } from '../plan.ts';

const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
const cutOf = (d: Door) => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };
const inner = (d: Door) => d.b >= 0 && !d.gap && !d.wall.gap && d.kind !== 'exit' && d.kind !== 'window';
const JAMB = 0.12;

export interface Aligned { doors: [Door, Door]; undo: () => void }

export function staggered(P: Plan, at: XZ, reach: number): (() => Aligned)[] {
  const near = P.doors.filter((d) => inner(d) && Math.hypot(d.at[0] - at[0], d.at[1] - at[1]) < reach);
  const out: (() => Aligned)[] = [];
  near.forEach((d, i) => {
    for (const e of near.slice(i + 1)) {
      const w = d.wall, v = e.wall;
      if (w === v || Math.abs(w.dx * v.dx + w.dz * v.dz) < 0.98) continue;
      const shared = [d.a, d.b].filter((r) => r === e.a || r === e.b);
      if (shared.length !== 1) continue;
      const gap = Math.abs((e.at[0] - w.a[0]) * -w.dz + (e.at[1] - w.a[1]) * w.dx);
      if (gap > 1 || gap < 0.2) continue;
      const c = cutOf(d), k = cutOf(e);
      if (!c || !k) continue;
      const e0 = Math.min(along(w, on(v, k.t0)), along(w, on(v, k.t1))), e1 = Math.max(along(w, on(v, k.t0)), along(w, on(v, k.t1)));
      const v0 = Math.min(along(w, v.a), along(w, v.b)), v1 = Math.max(along(w, v.a), along(w, v.b));
      const lo = Math.max(0, v0) + JAMB, hi = Math.min(w.len, v1) - JAMB;
      if (Math.min(c.t1, e1) - Math.max(c.t0, e0) >= 1 || e0 > c.t1 + 1 || c.t0 > e1 + 1) continue;
      const width = Math.min(1.4, hi - lo);
      if (width < 1) continue;
      const mid = Math.min(hi - width / 2, Math.max(lo + width / 2, (c.t0 + c.t1 + e0 + e1) / 4));
      const t0 = mid - width / 2, t1 = mid + width / 2;
      const u0 = Math.min(along(v, on(w, t0)), along(v, on(w, t1))), u1 = Math.max(along(v, on(w, t0)), along(v, on(w, t1)));
      const clash = (q: Wall, own: Cut, a: number, b: number) => q.cuts.some((o) => o !== own && o.t0 < b + 0.1 && o.t1 > a - 0.1);
      if (clash(w, c, t0, t1) || clash(v, k, u0, u1)) continue;
      out.push(() => {
        const saved = [[d, c, { ...d }, { ...c }], [e, k, { ...e }, { ...k }]] as const;
        const set = (q: Door, o: Cut, a: number, b: number) => { o.t0 = a; o.t1 = b; q.at = on(q.wall, (a + b) / 2); q.w = b - a; };
        set(d, c, t0, t1); set(e, k, u0, u1);
        k.kind = e.kind = 'open';
        return { doors: [d, e], undo: () => { for (const [q, o, sq, so] of saved) { Object.assign(q, sq); Object.assign(o, so); } } };
      });
    }
  });
  return out;
}
