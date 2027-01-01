import { ordersOf } from '../entry-after/orders.ts';
import { peek } from '../entry-recoil/cramped.ts';
import { formationOf } from '../entry-tactics/formation.ts';
import type { Field } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { CHAINS, MOVES, VARIANTS, clamp, type Move } from '../melee/rules.ts';

export function stood(F: Field, f: Foe) {
  const o = f.body.officer ? ordersOf(f.body) : undefined;
  return !!o && (o.won || o.fleeing || (F.ctx.time ?? 0) < o.lull);
}

export function grouped(F: Field) {
  let n = 0;
  for (const f of F.foes) if (!f.timid && f.dist < 9 && ++n > 1) return true;
  return false;
}

export const outer = (F: Field, f: Foe) => !f.body.officer && !!formationOf(F)?.waits(f);

export const bumped = (f: Foe) => !!f.doll.pose && !!peek(f.doll.pose)?.bump;

const PLAIN = new Set<Move>([...Object.values(MOVES), ...VARIANTS, ...CHAINS.flat()]);

export function drives(F: Field, f: Foe, m: Move, counter: boolean) {
  if (!(m.heavy || counter) || F.foes.length < 2) return false;
  const me = F.player.position, p = f.position, d = f.dist || 1, dx = (p.x - me.x) / d, dz = (p.z - me.z) / d;
  for (const o of F.foes) {
    if (o === f || !o.up || o.timid) continue;
    const ox = o.position.x - p.x, oz = o.position.z - p.z, gap = Math.hypot(ox, oz);
    if (gap < 0.05 || gap > (m.heavy ? 2.6 : 2.2)) continue;
    const off = Math.acos(clamp((ox * dx + oz * dz) / gap, -1, 1));
    if (off > 0.7 && off < 1.8 && (!PLAIN.has(m) || Math.sign(m.across) === Math.sign(oz * dx - ox * dz))) return true;
  }
  return false;
}
