import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Escort } from '../packs/story/escort.ts';
import type { Person } from '../packs/story/person.ts';
import type { Sites } from '../sites.ts';

export const ARM = 1;
export const REACH = 1.25;
const TRY = 5;

export class Offer {
  private c: Person;
  private sites: Sites;
  private me: () => XZ;
  private v: () => XZ;
  private come: () => boolean;
  private side: XZ;
  private to: XZ | null = null;
  private t = 0;
  private again = 0;
  private escort: Escort | null = null;

  constructor(c: Person, sites: Sites, me: () => XZ, v: () => XZ, come: () => boolean) {
    this.c = c; this.sites = sites; this.me = me; this.v = v; this.come = come;
    const p = me(), d = dist(c.at, p) || 1;
    this.side = [(c.at[0] - p[0]) / d, (c.at[1] - p[1]) / d];
  }

  get close() { return dist(this.c.at, this.me()) <= REACH; }
  get late() { return this.t > TRY; }

  step(dt: number) {
    this.t += dt;
    this.tend(dt);
    return this.close || this.late;
  }

  tend(dt: number) {
    const c = this.c, me = this.me(), v = this.v(), pace = Math.hypot(v[0], v[1]), gap = dist(c.at, me);
    if (pace > 0.8 && c.walker && (c.escort || (gap < 8 && this.come())) && c.escort) { this.to = null; this.along(c.escort, v, pace); return; }
    if (pace <= 0.8 && gap <= REACH) { this.stay(me); return; }
    if (pace <= 0.8 && this.to && c.mode === 'walk' && dist(this.to, me) <= REACH - 0.1) return;
    this.again -= dt;
    const to = this.spot(me, v, pace);
    if (this.to && c.mode === 'walk' && (this.again > 0 || dist(this.to, to) < 0.3)) return;
    this.walk(to, pace);
  }

  private along(e: Escort, v: XZ, pace: number) {
    if (this.escort === e) return;
    this.escort = e;
    const c = this.c, me = this.me();
    const right = (c.at[0] - me[0]) * -v[1] + (c.at[1] - me[1]) * v[0] >= 0 ? 1 : -1;
    let flip = right, hx = v[0] / pace, hz = v[1] / pace;
    if (dist(c.at, me) < 6) { e.glide[0] = c.at[0]; e.glide[1] = c.at[1]; }
    (c as unknown as { native: boolean }).native = false;
    c.accompany(e);
    e.update = (dt, p) => {
      const q = this.v();
      const sp = Math.hypot(q[0], q[1]);
      e.pace += (sp - e.pace) * Math.min(1, dt * 4);
      if (sp > 0.8) { hx = q[0] / sp; hz = q[1] / sp; }
      const at = (k: number): XZ => [p[0] + hx * 0.5 - hz * 0.87 * k, p[1] + hz * 0.5 + hx * 0.87 * k];
      if (!this.free(p, at(flip)) && this.free(p, at(-flip))) flip = -flip;
      const to = at(flip), d = dist(e.glide, to), k = Math.min(1, ((sp + 5) * dt) / (d || 1));
      e.aim[0] = to[0]; e.aim[1] = to[1];
      e.glide[0] += (to[0] - e.glide[0]) * k; e.glide[1] += (to[1] - e.glide[1]) * k;
      return e.aim;
    };
  }

  private walk(to: XZ, pace: number) {
    const c = this.c;
    this.to = to; this.again = 0.25;
    c.walk(to, Math.min(9, Math.max(2.5, pace + 2)), () => { c.stand('idle', this.me()); this.to = null; }, true);
  }

  private stay(me: XZ) {
    const c = this.c;
    if (c.mode !== 'stand') c.stand('idle', me);
    else c.face(me);
    this.to = null;
  }

  private free(me: XZ, q: XZ) { return !this.sites.blocked(q, 0.3) && this.sites.clearLine(me, q) && !this.sites.fenced(me, q); }

  private spot(me: XZ, v: XZ, pace: number): XZ {
    const lead = pace > 0.8 ? 0.4 : 0, at: XZ = [me[0] + v[0] * lead, me[1] + v[1] * lead];
    const d = dist(this.c.at, me);
    if (pace > 0.8) {
      const k = (this.side[0] * -v[1] + this.side[1] * v[0]) >= 0 ? 1 : -1;
      this.side = [(v[0] * 0.5 - v[1] * 0.87 * k) / pace, (v[1] * 0.5 + v[0] * 0.87 * k) / pace];
    } else if (d > 0.3) this.side = [(this.c.at[0] - me[0]) / d, (this.c.at[1] - me[1]) / d];
    const a = Math.atan2(this.side[1], this.side[0]);
    const on = (k: number): XZ => [at[0] + Math.cos(a + k) * ARM, at[1] + Math.sin(a + k) * ARM];
    for (const k of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) if (this.free(me, on(k))) return on(k);
    return on(0);
  }
}
