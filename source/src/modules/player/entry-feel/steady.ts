import type { Field } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { near, offBy } from './steer.ts';

const DWELL = 1.2, PATIENCE = 0.4;
const MARGIN = 1.6;
const LINGER = 0.3;
const BEAT = 0.3;

export function threat(F: Field): Foe | null {
  let best: Foe | null = null;
  for (const f of F.foes) if (f.incoming >= 0 && (!best || f.incoming < best.incoming) && near(F, f)) best = f;
  return best;
}

export class Steady {
  private F: Field;
  held: Foe | null = null;
  private age = 0;
  private rival: Foe | null = null;
  private waited = 0;
  constructor(F: Field) { this.F = F; }

  take(f: Foe | null) {
    if (f !== this.held) { this.held = f; this.age = 0; this.rival = null; this.waited = 0; }
    return f;
  }

  private cost(f: Foe) { return f.dist + offBy(this.F.player.position, f.position, this.F.player.yaw) * 0.5; }

  pick(best: Foe, was: Foe | null, dt: number, owed: Foe | null, since: number, earned = 9): Foe {
    const F = this.F, act = F.melee.action, coming = threat(F);
    this.age += dt;
    const ok = (f: Foe | null): f is Foe => !!f && near(F, f);
    if (was !== this.held && ok(was)) {
      if (coming && coming !== was && was.incoming > coming.incoming) return this.take(coming)!;
      return this.take(was)!;
    }
    const h = this.held;
    if (ok(h) && coming && owed === h && earned < BEAT && coming.incoming > 0.3) return h;
    if (ok(h) && (act === 'attack' || (act === 'dodge' && !(owed && coming && h.incoming < 0)))) return h;
    if (coming) return coming !== h && ok(h) && h.up && !owed && since < LINGER && coming.incoming > 0.35 ? h : this.take(coming)!;
    if (ok(owed) && owed.up) return this.take(owed)!;
    if (ok(h) && h.up && since < 0.6) return h;
    if (!ok(h) || !h.up) {
      let pick: Foe | null = null, least = Infinity;
      for (const f of F.foes) if (f.up && near(F, f)) { const c = this.cost(f) - (f.attacking ? 1 : 0); if (c < least) { least = c; pick = f; } }
      return this.take(pick ?? (ok(h) ? h : best))!;
    }
    if (h.attacking || this.age < DWELL) { this.waited = 0; return h; }
    let rival: Foe | null = null, least = this.cost(h) - MARGIN;
    for (const f of F.foes) if (f !== h && f.up && near(F, f)) { const c = this.cost(f); if (c < least) { least = c; rival = f; } }
    if (rival !== this.rival) { this.rival = rival; this.waited = 0; }
    if (rival && (this.waited += dt) > PATIENCE) return this.take(rival)!;
    return h;
  }
}
