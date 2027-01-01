import type { Part } from '../fray/api.ts';
import { ordersOf } from './orders.ts';

const TIRED = 0.8;

export function stakes(): Part {
  return {
    hit(f, m, o, next) {
      const hot = f.body.officer ? ordersOf(f.body)?.heat ?? 0 : 0;
      if (hot <= 0 || o.paid) return next(m, o);
      const k = 1 + TIRED * hot;
      return next({ ...m, damage: m.damage * k }, o);
    },
  };
}
