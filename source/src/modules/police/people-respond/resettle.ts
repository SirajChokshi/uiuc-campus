
import type { XZ } from '../../../core/data.ts';
import { dist } from '../nav.ts';
import { REJOIN } from '../people-police/outrun.ts';
import type { Chase } from '../pursuit/api.ts';
import type { Officer } from '../tactics/host.ts';

export const PULL_UP = 1.5;
export const AGAIN = 2;
export const RECALL = 160;

type Cop = Officer & { car?: { mode: string } | null };

export class Resettle {
  private c: Chase;
  due = false;
  private armed = false;
  private still = 0;
  private used = 0;
  private back = new Set<Officer>();

  constructor(c: Chase) { this.c = c; }

  reset() { this.due = this.armed = false; this.still = this.used = 0; this.back.clear(); }

  left() { this.due = this.armed = this.used < AGAIN; this.still = 0; }

  stopped(dt: number) {
    if (!this.armed || this.used >= AGAIN) return false;
    const c = this.c, h = c.h, w = h.wanted, p = c.ctx.services.player.position, pace = Math.hypot(h.knownVel[0], h.knownVel[1]);
    if (!this.due) { if (pace > 5 && c.car) this.left(); return false; }
    const known = h.seen || (!h.everSeen && w.grace > 0);
    if (!c.car || !known || c.idle || c.scripted || c.shaken || w.searching || w.fatigue > 0.5 || pace > 1.5 || dist(p.x, p.z, h.known[0], h.known[1]) > 15) { this.still = 0; return false; }
    if ((this.still += dt) < PULL_UP) return false;
    this.due = false; this.still = 0;
    return true;
  }

  took() {
    this.used++;
    const h = this.c.h;
    this.back.clear();
    h.wanted.press(0, h.known[0], h.known[1], 0, Infinity, false, true);
  }

  recall(at: XZ, way: (x: number, z: number) => number) {
    let n = 0;
    for (const o of this.c.h.cops as Cop[]) {
      if (o.state !== 'chase' && o.state !== 'patrol') continue;
      if (o.car?.mode === 'block' || this.c.busy(o) || this.c.holder(o)) continue;
      if (dist(o.position.x, o.position.z, at[0], at[1]) > RECALL || way(o.position.x, o.position.z) > RECALL) continue;
      if (o.state !== 'chase') { o.state = 'chase'; o.path = null; o.repath = 0; o.wait = 0; o.stuck = 0; }
      o.timer = 0; o.stamina = 1;
      this.back.add(o);
      n++;
    }
    return n;
  }

  keeps(o: Officer) {
    if (!this.back.size || !this.back.has(o)) return false;
    const h = this.c.h, d = dist(o.position.x, o.position.z, h.known[0], h.known[1]);
    if (d < REJOIN - 2) { this.back.delete(o); return false; }
    return o.state === 'chase' && !!this.c.car && Math.hypot(h.knownVel[0], h.knownVel[1]) <= 2 && !this.c.tac.feet?.busy(o);
  }
}
