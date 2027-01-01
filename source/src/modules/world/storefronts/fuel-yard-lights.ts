import type { Station } from '../fuel/plan.ts';
import type { Light } from '../infra/types.ts';
import { groundOn, onSide, shellOf } from './fuel-store.ts';

export function yardLamps(s: Station): Light[] {
  const st = shellOf(s), out: Light[] = [];
  if (!st) return out;
  (st.yard.poles ?? []).forEach((r, i) => {
    const l = Math.hypot(...r.facing) || 1;
    out.push({ x: r.at[0] + (r.facing[0] / l) * 1.5, y: st.base + st.poleGround[i] + r.h - 0.8, z: r.at[1] + (r.facing[1] / l) * 1.5, color: 0xfff0d8, power: 6, range: 18 });
  });
  for (const q of st.sides) for (const p of q.pieces) if (p.kind === 'door') {
    const [x, z] = onSide(q, p.s, 1);
    out.push({ x, y: st.base + groundOn(q, p.s) + 2.3, z, color: 0xfff0d8, power: 1.5, range: 8 });
  }
  return out;
}
