import type { XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';

type At = { x: number; y: number; z: number };
const spot = (q: Interaction): At | null => (q.at && typeof q.at !== 'function' ? q.at : null);
const off = (a: At, p: XZ) => Math.hypot(a.x - p[0], a.z - p[1]);

export function once(add: (q: Interaction) => () => void, here: () => XZ, make: (to: { add: (q: Interaction) => () => void }) => (q: Interaction) => () => void) {
  return (q: Interaction) => {
    const list: Interaction[] = [];
    const end = make({ add: (c) => { list.push(c); return () => {}; } })(q);
    end();
    const first = list[0], a = first && spot(first);
    const kept = list.filter((c, i) => { const b = spot(c); return !i || !a || !b || Math.hypot(a.x - b.x, a.z - b.z) > 0.3; });
    if (kept.length < 2) return kept[0] ? add(kept[0]) : () => {};
    const live = kept.map((c) => c.enabled);
    const best = () => {
      const p = here();
      let k = -1, low = Infinity;
      kept.forEach((c, i) => {
        const b = spot(c);
        if (!b || !(live[i]?.() ?? true)) return;
        const d = off(b, p) - (c.radius ?? 2);
        if (d < low) { low = d; k = i; }
      });
      return k;
    };
    const offs = kept.map((c, i) => add({ ...c, enabled: () => best() === i }));
    return () => offs.forEach((o) => o());
  };
}

export function neighbours(here: () => XZ, within: number) {
  const all: { key: object; label: string; at: At; radius: number; on: () => boolean }[] = [];
  return (key: object, q: Interaction): Interaction => {
    const at = spot(q), label = q.label;
    if (!at || typeof label !== 'string') return q;
    const me = { key, label, at, radius: q.radius ?? 2, on: q.enabled ?? (() => true) };
    all.push(me);
    return {
      ...q,
      enabled: () => {
        if (!me.on()) return false;
        const p = here(), d = off(at, p) - me.radius;
        for (const o of all) {
          if (o.key === key || o.label !== label || Math.hypot(o.at.x - at.x, o.at.z - at.z) > within || !o.on()) continue;
          const e = off(o.at, p) - o.radius;
          if (e < d || (e === d && all.indexOf(o) < all.indexOf(me))) return false;
        }
        return true;
      },
    };
  };
}
