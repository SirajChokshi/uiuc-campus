import type { V3 } from '../../../core/physics.ts';
import { wrap, yawOf, type Mark } from '../melee/rules.ts';

interface Aimed extends Mark { foe?: { body: { officer?: boolean } }; officer?: { readonly state: string } }

const REACH = 2.2;
const CONE = 0.55;
const MARGIN = 0.4;
const FRESH = 0.6;

export class TurnOn {
  private rel = 0;
  private since = -Infinity;
  private held = false;

  watch([wx, wz, ws]: readonly [number, number, number], view: number, now: number) {
    if (ws <= 0) { this.held = false; return; }
    const rel = wrap(yawOf(wx, wz) - view);
    if (!this.held || Math.abs(wrap(rel - this.rel)) > 0.5) { this.rel = rel; this.since = now; }
    this.held = true;
  }

  pick<T extends Aimed>(me: V3, aim: number, raw: number, now: number, marks: readonly T[], seen: (t: T) => boolean): T | null {
    if (!this.held || now - this.since > FRESH) return null;
    const off = (t: T, to: number) => Math.abs(wrap(yawOf(t.x - me.x, t.z - me.z) - to));
    let other = Infinity;
    for (const t of marks) if (t.foe) {
      if (t.foe.body.officer) return null;
      if (Math.hypot(t.x - me.x, t.z - me.z) < 3.4) other = Math.min(other, off(t, aim), off(t, raw));
    }
    let best: T | null = null, least = Math.min(CONE, other - MARGIN);
    for (const t of marks) {
      if (t.officer?.state !== 'chase' || Math.abs(t.y - me.y) > 1.2 || Math.hypot(t.x - me.x, t.z - me.z) > REACH) continue;
      const o = Math.min(off(t, aim), off(t, raw));
      if (o < least && seen(t)) { least = o; best = t; }
    }
    return best;
  }
}
