import type { Entrance, XZ } from '../../../core/data.ts';
import type { Way as Out } from '../../../core/seamless/leave-anchor.ts';
import { stepOf } from '../hero-site.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import type { Exit, Plan } from '../plan.ts';
import { doorY } from '../threshold.ts';

export interface Way extends Out { yaw: number }

export interface Stay {
  hero: { spec: HeroSpec } | null;
  entered: { exit: HeroExit; door: Entrance } | null;
  live: { plan: Plan; R: { ents: Entrance[] } } | null;
  came: { floor: unknown; at: XZ; door: Entrance } | null;
  from: Entrance | null;
}

const gap = (a: XZ, x: number, z: number) => Math.hypot(a[0] - x, a[1] - z);

function least<T>(list: readonly T[], cost: (t: T) => number): T | undefined {
  let best: T | undefined, low = Infinity;
  for (const t of list) { const c = cost(t); if (c < low) { low = c; best = t; } }
  return best;
}

function doorOf(s: Stay, x: number, y: number, z: number): Entrance | undefined {
  if (s.hero) {
    const e = least(s.hero.spec.exits, (q) => gap(q.at.at, x, z) + Math.abs(q.at.y - y) * 4);
    return e && s.entered?.exit === e ? s.entered.door : e?.door;
  }
  if (!s.live) return undefined;
  const { plan: P, R } = s.live, q = P.frame.toLocal(x, z);
  const e: Exit | undefined = least(P.exits, (n) => gap(n.door.at, q[0], q[1]));
  if (!e) return s.from ?? R.ents[0];
  return s.came?.floor === P.floor && gap(s.came.at, ...P.frame.toWorld(e.door.at[0], e.door.at[1])) < 0.5 ? s.came.door : e.out;
}

export function wayOut(s: Stay, p: { x: number; y: number; z: number }): Way | null {
  const d = doorOf(s, p.x, p.y, p.z);
  if (!d?.at || !Number.isFinite(d.at[0] + d.at[1])) return null;
  const at = stepOf(d) ?? d.at, yaw = Number.isFinite(d.yaw) ? d.yaw : 0;
  return { x: at[0] - Math.sin(yaw) * 1.8, z: at[1] - Math.cos(yaw) * 1.8, yaw, y: doorY(d) };
}
