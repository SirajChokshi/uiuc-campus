import { riseAt, surface } from '../modules/interiors/hillclimb/walkin-dh-open.ts';
import { reworked } from '../modules/interiors/hillclimb/walkin-dh-union-hook.ts';
import type { Any } from './api.ts';
import type { Plan } from './dxleaf-swing.ts';

const TURN = (88 * Math.PI) / 180, SQUARE = Math.PI / 2;
const CATCH = 0.04;

export function passes(leaves: readonly Plan[], free: readonly number[]) {
  const pair = leaves.length > 1;
  return leaves.every((L, i) => {
    const w = L.s1 - L.s0, need = pair ? 0.45 : Math.min(w - 0.05, 0.75);
    return (free[i] ?? TURN) >= Math.min(1.35, Math.max(Math.acos(Math.max(0, 1 - need / w)), pair ? 1.05 : 1.2));
  });
}

export function level(now: Any, side: number) {
  const F = now.rig.F, R = riseAt(now.c.door, F.f);
  if (!R) return Infinity;
  const foot = Math.min(F.y0, 0) + (now.rig.seat?.dy ?? 0);
  for (let d = 0.08; d < 2; d += 0.04) if (surface(R, F.a + side * d, F.a) > foot + CATCH) return d;
  return Infinity;
}

export function roomOf(now: Any) {
  const { rig, m } = now, F = rig.F, inn: number[] = [...rig.turnIn], out: number[] = [...rig.turnOut];
  const res = { inn, out, foldIn: false, foldOut: false };
  if (F.kind !== 'swing') return res;
  const wide = Math.max(...F.leaves.map((L: Plan) => L.s1 - L.s0));
  const own = reworked.has(now.c.door, now.c.load);
  for (const side of [-1, 1]) {
    const free: number[] = side < 0 ? m.free.inn : m.free.out, turn = side < 0 ? inn : out;
    const flat = level(now, side);
    const fits = own && side < 0 ? flat > wide + 0.05 : passes(F.leaves, free) && m.only !== -side;
    if (fits) {
      for (let i = 0; i < turn.length; i++) if (own || free[i] >= TURN - 0.01) turn[i] = SQUARE;
    } else if (side < 0) res.foldIn = true; else res.foldOut = true;
  }
  return res;
}
