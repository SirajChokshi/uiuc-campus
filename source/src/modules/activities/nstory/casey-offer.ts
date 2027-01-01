import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Escort } from '../packs/story/escort.ts';
import type { Person } from '../packs/story/person.ts';
import type { Sites } from '../sites.ts';
import { clearFor, openFor } from './casey-feet.ts';
import { JOG, caseyCap, walks } from './casey-pace.ts';

export const ARM = 1;
export const REACH = 1.25;
export const REACH_MOVING = 1.33;
const TURN = 1.5;
const SIDES = [0, 1.4, -1.4, Math.PI, 0.7, -0.7];
const RETRY = 2;

export class Offer {
  private c: Person;
  private sites: Sites;
  private me: () => XZ;
  private v: () => XZ;
  private come: () => boolean;
  private side: XZ;
  private to: XZ | null = null;
  private tries = 0;
  private turn = 0;
  private held: XZ | null = null;
  private y: () => number;
  private again = 0;
  private escort: Escort | null = null;
  private best = Infinity;
  private stalled = 0;
  private arm = ARM;
  private round = 0;

  constructor(c: Person, sites: Sites, me: () => XZ, v: () => XZ, come: () => boolean, y: () => number = () => c.y) {
    this.y = y;
    this.c = c; this.sites = sites; this.me = me; this.v = v; this.come = come;
    const p = me(), d = dist(c.at, p) || 1;
    this.side = [(c.at[0] - p[0]) / d, (c.at[1] - p[1]) / d];
  }

  get close() { const v = this.v(); return dist(this.c.at, this.me()) <= (Math.hypot(v[0], v[1]) > 0.8 ? REACH_MOVING : REACH) && Math.abs(this.c.y - this.y()) < 1; }
  get waiting() { return !!this.held; }

  step(dt: number) {
    const me = this.me(), gap = dist(this.c.at, me);
    if (this.close) { this.held = null; this.tries = 0; this.tend(dt); return true; }
    if (this.held) {
      if (dist(this.held, me) < RETRY) { this.stay(me); return false; }
      this.held = null; this.tries = 0; this.best = gap; this.stalled = 0;
    }
    if (gap < this.best - 0.2) { this.best = gap; this.stalled = 0; this.tries = 0; this.round = 0; }
    else if (this.round < 8 && this.c.speed > 0.5 && !openFor(this.c, this.c.at, me)) this.round += dt;
    else if ((this.stalled += gap < 2.5 && this.c.speed > 0.5 ? dt * 0.3 : dt) > TURN) {
      this.stalled = 0; this.best = gap;
      if (++this.tries >= 4) { this.held = [me[0], me[1]]; this.stay(me); return false; }
      this.turn = (this.turn + 1) % SIDES.length;
      this.to = null;
      if (this.c.escort) this.c.stand('idle', me);
    }
    this.tend(dt);
    return this.close;
  }

  tend(dt: number) {
    const c = this.c, me = this.me(), v = this.v(), pace = Math.hypot(v[0], v[1]), gap = dist(c.at, me);
    if (pace > 0.8 && !this.tries && (c.escort || (gap < 8 && this.come())) && c.escort) { this.to = null; this.along(c.escort, v, pace); return; }
    if (pace <= 0.8 && this.close) { this.stay(me); return; }
    if (pace <= 0.8 && this.to && c.mode === 'walk' && dist(this.to, me) <= REACH - 0.1) { c.setPace(this.pace(pace)); return; }
    this.again -= dt;
    if (pace <= 0.8 && this.to && c.mode !== 'walk') this.arm = Math.max(0.75, this.arm - 0.1);
    const to = this.spot(me, v, pace);
    if (this.to && c.mode === 'walk' && (this.again > 0 || dist(this.to, to) < 0.3)) { c.setPace(this.pace(pace)); return; }
    this.walk(to, pace);
  }

  private along(e: Escort, v: XZ, pace: number) {
    const o = (this.c.walker as unknown as { order?: { kind: string; rest?: boolean } } | null)?.order;
    if (o?.kind === 'follow' && o.rest && dist(this.c.at, this.me()) > REACH) o.rest = false;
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
      const lead = 0.5 + (sp > 0.8 && sp < 2.4 ? 0.15 : 0);
      const at = (k: number): XZ => [p[0] + hx * lead - hz * 0.87 * k, p[1] + hz * lead + hx * 0.87 * k];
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
    c.walk(to, this.pace(pace), () => { c.stand('idle', this.me()); this.to = null; if (!this.close) this.arm = Math.max(0.75, this.arm - 0.1); }, true);
  }

  private pace(pace: number) { return walks(pace) ? Math.min(JOG, Math.max(2.5, pace + 1.5)) : Math.min(9, Math.max(2.5, pace + 2), caseyCap(pace)); }

  private stay(me: XZ) {
    const c = this.c;
    if (c.mode !== 'stand') c.stand('idle', me);
    else c.face(me);
    this.to = null;
  }

  private free(me: XZ, q: XZ) { return clearFor(this.c, q) && openFor(this.c, me, q) && !this.sites.blocked(q, 0.3) && this.sites.clearLine(me, q) && !this.sites.fenced(me, q); }

  private spot(me: XZ, v: XZ, pace: number): XZ {
    const lead = pace > 0.8 ? (this.c.walker ? 0.4 : 0.8) : 0, at: XZ = [me[0] + v[0] * lead, me[1] + v[1] * lead];
    const d = dist(this.c.at, me);
    if (pace > 0.8) {
      const k = (this.side[0] * -v[1] + this.side[1] * v[0]) >= 0 ? 1 : -1;
      this.side = [(v[0] * 0.5 - v[1] * 0.87 * k) / pace, (v[1] * 0.5 + v[0] * 0.87 * k) / pace];
    } else if (d > 0.3) this.side = [(this.c.at[0] - me[0]) / d, (this.c.at[1] - me[1]) / d];
    const a = Math.atan2(this.side[1], this.side[0]) + SIDES[this.turn];
    const on = (k: number): XZ => [at[0] + Math.cos(a + k) * this.arm, at[1] + Math.sin(a + k) * this.arm];
    for (const k of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, Math.PI]) if (this.free(me, on(k))) return on(k);
    return on(0);
  }
}
