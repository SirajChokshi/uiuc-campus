
import { BOARD } from '../pursuit/extra2/plan.ts';

const held = new WeakSet<object>();

export const staysAboard = (c: object) => held.has(c);

export class Aboard {
  private cars = new Set<object>();
  private afoot = new Set<object>();

  begin(cops: readonly object[]) { this.end(); for (const o of cops) this.afoot.add(o); }

  end() { for (const c of this.cars) held.delete(c); this.cars.clear(); this.afoot.clear(); }

  hold(c: object) { this.cars.add(c); held.add(c); }
  free(c: object) { this.cars.delete(c); held.delete(c); }

  later(o: object, speed: number, away: number) { return !this.afoot.has(o) && !(speed > BOARD.away && away > 2); }
}
