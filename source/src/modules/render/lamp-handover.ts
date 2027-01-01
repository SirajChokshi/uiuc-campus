import type { Lamp } from './lamps.ts';

const SAME = 0.75;
const MOST = 2048;

export class LampHandover {
  private gone: Lamp[] = [];
  private fresh: Lamp[] = [];

  left(lamp: Lamp) { this.gone.push(lamp); }
  came(lamp: Lamp) { if (lamp.power > 0 && this.fresh.length < MOST) this.fresh.push(lamp); }

  settle(alive: (l: Lamp) => boolean, settle: (old: Lamp, heir: Lamp | null) => void) {
    if (this.gone.length) {
      const heirs = new Map<Lamp, Lamp>(), taken = new Set<Lamp>();
      for (const reach of [0.01, SAME]) for (const a of this.gone) {
        if (heirs.has(a)) continue;
        for (const b of this.fresh) {
          if (Math.abs(a.x - b.x) > reach || Math.abs(a.y - b.y) > reach || Math.abs(a.z - b.z) > reach) continue;
          if (a.indoors !== b.indoors || taken.has(b) || !alive(b)) continue;
          heirs.set(a, b); taken.add(b);
          break;
        }
      }
      for (const a of this.gone) settle(a, heirs.get(a) ?? null);
      this.gone.length = 0;
    }
    this.fresh.length = 0;
  }
}
