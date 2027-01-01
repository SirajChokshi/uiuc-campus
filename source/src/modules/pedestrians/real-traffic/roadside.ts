import type { ActorBody } from '../actors/cast.ts';
import { guardWatchers } from '../peaceful-push/guard.ts';
import { refuse } from '../../../core/peaceful-vehicles.ts';
import type { Agent } from '../agent.ts';
import type { Actor } from '../api.ts';
import { line } from '../chatter.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { led, posted } from '../play-real/post.ts';
import type { Sim } from '../sim.ts';
import { clamp, range, type Rng } from '../util.ts';
import { charged, mark } from './charge.ts';
import type { Bystander, Errand, Exposure, Meeting, Mover, Roadside } from './api.ts';

type Car = Mover & { fx: number; fz: number };
const R = 0.3;
const TOO_FAST = 9;

export class Street implements Roadside {
  readonly sim: Sim; readonly rng: Rng;
  private cried = -10;
  constructor(sim: Sim, rng: Rng) { this.sim = sim; this.rng = rng; }
  get movers() { return this.sim.crowd.host.cars as readonly Car[]; }
  watch(actor: Actor): Bystander | null {
    const ctl = actor as ActorBody, a = ctl?.body;
    return a?.alive && typeof ctl.roadside === 'function' ? new One(this, a, ctl) : null;
  }
  cry(a: Agent) {
    if (a.dist > 18 || this.sim.time - a.lastSaid < 3 || this.sim.time < this.cried) return;
    this.cried = this.sim.time + 1.2;
    this.sim.say(a, line(this.rng, 'dodge'), 'panic');
  }
}

class One implements Bystander {
  private S: Street; private a: Agent; private ctl: ActorBody;
  private lens: ReturnType<ActorBody['roadside']>;
  private info: Errand = { kind: 'idle', to: null, open: false, lent: false, reeling: false, crime: true, pose: 'idle', vx: 0, vz: 0 };

  constructor(S: Street, a: Agent, ctl: ActorBody) {
    this.S = S; this.a = a; this.ctl = ctl; this.lens = ctl.roadside();
    ctl.watched = true;
  }
  own(on: boolean) { this.ctl.watched = !on; }
  exposed(on: boolean) { mark(this.a, on); }

  errand() {
    const L = this.lens, e = this.info, o = L.order, v = this.a.velocity;
    e.kind = o.kind; e.to = o.kind === 'walk' ? o.asked : o.kind === 'lead' ? o.to : null;
    e.open = L.open; e.lent = L.lent; e.reeling = !!L.hurt && L.hurt !== 'dodge';
    if (led(this.ctl)) e.kind = 'follow';
    e.crime = L.crime; e.pose = L.pose; e.vx = v.x; e.vz = v.z;
    if (posted(this.ctl)?.awake === false) { const n = this.a.npc!; e.pose = n.anim; if (n.indoor) e.open = false; }
    return e;
  }

  sense(dt: number, how: Exposure): Meeting | null {
    const S = this.S, sim = S.sim, a = this.a, p = a.position, still = this.lens.lent || this.lens.hurt === 'dodge';
    let brush: Meeting | null = null;
    for (const c of S.movers) {
      const ox = p.x - c.x, oz = p.z - c.z, sp = Math.abs(c.speed), reach = c.hl + sp * 1.2 + 2;
      if (sp < 2.2 || Math.abs(ox) > reach || Math.abs(oz) > reach || Math.abs(p.y - c.y) > 2.5) continue;
      const { mx, mz } = c, lf = ox * mx + oz * mz, lr = oz * mx - ox * mz;
      const back = clamp(-lf, 0, sp * dt), bx = ox + mx * back, bz = oz + mz * back;
      if (Math.abs(bz * c.fx - bx * c.fz) < c.hw + R * 0.8 && Math.abs(bx * c.fx + bz * c.fz) < c.hl + R * 0.8) {
        if (sim.time - a.lastHit >= 0.4 && how.hurts(c, sp, lr)) {
          const s = Math.sign(lr) || 1, fw = sp * range(S.rng, 0.6, 0.9), sd = sp * (0.15 + 0.35 * Math.min(1, Math.abs(lr) / c.hw)) * range(S.rng, 0.7, 1.3);
          return { kind: 'hit', car: c, speed: sp, x: mx * fw - mz * s * sd, z: mz * fw + mx * s * sd };
        }
        brush ??= { kind: 'brush', car: c, speed: sp, x: 0, z: 0 };
        continue;
      }
      if (still || calmly() || lf < 0 || sp < 4 || Math.abs(lr) > c.hw + (c.small ? 0.5 : 1) || (c.small && !c.player)) continue;
      const ttc = (lf - c.hl) / sp;
      if (ttc > 1.1 || !how.leaps(c)) continue;
      if (c.player && how.hurts(c, sp, lr)) {
        if (charged(a) || ttc > 0.7 || sp > TOO_FAST || Math.abs(lr) < c.hw * 0.6) continue;
      } else if (!c.player && !sim.net.roadAt(p.x, p.z, 0, false)) continue;
      const s = sim.obs.rails.dodgeSide(p, mx, mz, lr, Math.sign(lr) || 1, c.hw + 0.5);
      return { kind: 'leap', car: c, speed: sp, x: -mz * s, z: mx * s };
    }
    return brush;
  }

  strike(m: Meeting) {
    if (refuse('roadside')) return false;
    this.a.hits++;
    this.ctl.hit(m.x, m.z, m.car.player, 'vehicle', m.speed, m.car.v);
    return this.lens.hurt === 'air';
  }

  leap(m: Meeting) {
    posted(this.ctl)?.wake();
    this.S.cry(this.a);
    this.lens.leap(m.x, m.z, m.car.small ? 0.45 : 0.7);
  }

  shove(car: Mover) {
    if (this.lens.lent || posted(this.ctl)?.awake === false) return;
    const c = car as Car, p = this.a.position, ox = p.x - c.x, oz = p.z - c.z;
    const lf = ox * c.fx + oz * c.fz, lr = oz * c.fx - ox * c.fz, pf = c.hl + R - Math.abs(lf), pr = c.hw + R - Math.abs(lr);
    if (pf <= 0 || pr <= 0) return;
    if (pr < pf) { const s = Math.sign(lr) || 1; p.x -= c.fz * pr * s; p.z += c.fx * pr * s; }
    else { const s = Math.sign(lf) || 1; p.x += c.fx * pf * s; p.z += c.fz * pf * s; }
  }

  release() { this.ctl.watched = false; mark(this.a, false); }
}
guardWatchers(Street.prototype, (a) => posted(a)?.awake === false, led);
