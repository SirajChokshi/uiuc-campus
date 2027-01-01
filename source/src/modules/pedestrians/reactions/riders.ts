import type { Vehicle } from '../../vehicles/api.ts';
import { keptLook } from '../people-pdata9/persona.ts';
import type { Agent } from '../agent.ts';
import { BusDoors } from '../ncrowd/busdoor.ts';
import type { Slot, Spot } from '../spots.ts';
import { far, type Crowd } from './crowd.ts';
import { mindOf } from './mind.ts';

interface Ride { bus: Vehicle; x: number; z: number; s: Spot; q: Slot }

export class Riders {
  private c: Crowd;
  private boarding = new Map<Agent, Ride>();
  private t = 4;
  readonly doors: BusDoors;

  constructor(c: Crowd) { this.c = c; this.doors = new BusDoors(c); }
  reset() { this.boarding.clear(); this.doors.reset(); }
  coming(bus: Vehicle) { for (const b of this.boarding.values()) if (b.bus === bus) return true; return false; }

  room() {
    const c = this.c, sim = c.sim;
    if (sim.count < c.host.max) return true;
    let old: Agent | undefined;
    for (const a of sim.agents) {
      if (a.dist > 40 && a.dist > (old?.dist ?? 0) && !a.group && !a.mind?.act && (a.state === 'walk' || a.state === 'sit' || a.state === 'idle' || a.state === 'phone') && !c.host.visible(a.position.x, a.position.z)) old = a;
    }
    if (sim.far.n && sim.far.retire()) return true;
    if (old) sim.remove(old);
    return !!old;
  }

  board(a: Agent, bus: Vehicle | undefined, x: number, z: number) {
    const c = this.c, s = a.spot, q = a.slot;
    if (!s || !q || a.mind?.act) return false;
    const d = far(a.position, x, z), door = !bus || Math.hypot(x - s.x, z - s.z) > 0.1;
    if (bus && (!door || d > 11)) return false;
    c.host.release(a);
    keptLook(a);
    a.state = 'walk'; a.goal = { ...this.doors.aim(x, z), then: 'door' };
    mindOf(a).rider = 'on';
    if (bus) this.boarding.set(a, { bus, x: bus.position.x, z: bus.position.z, s, q });
    return true;
  }

  alighted(a: Agent) { keptLook(a); mindOf(a).rider = 'off'; }

  private waiting(b: Ride) { return far(b.bus.position, b.x, b.z) < 1.5 && Math.abs(b.bus.speed || 0) < 1; }

  depart(bus: Vehicle) { this.doors.close(bus); for (const [a, b] of this.boarding) if (b.bus === bus) this.missed(a, b); }

  private missed(a: Agent, b: Ride) {
    const c = this.c;
    this.boarding.delete(a);
    a.mind!.rider = undefined;
    if (!a.alive || a.goal?.then !== 'door') return;
    if (c.every('missed', 8)) c.say(a, 'missed');
    if (!b.q.taken) { a.spot = b.s; a.slot = b.q; b.q.taken = true; a.goal = { x: b.q.x, z: b.q.z, then: 'spot' }; }
    else { a.goal = null; a.edge = null; c.host.rejoin(a); }
  }

  extra(x: number, z: number, level: number) { return far(this.c.f, x, z) < 90 ? 3 * Math.min(1, Math.max(0, (level - 3) / 9)) : 0; }

  space(x: number, z: number) {
    const c = this.c;
    return c.sim.count < c.host.max || (c.sim.density > 0 && far(c.f, x, z) < 90 && this.room());
  }

  update(dt: number) {
    this.doors.update(dt);
    if (this.boarding.size) for (const [a, b] of this.boarding) {
      if (!a.alive || a.goal?.then !== 'door') { this.boarding.delete(a); a.mind!.rider = undefined; }
      else if (!this.waiting(b)) this.missed(a, b);
    }
    if ((this.t -= dt) > 0) return;
    this.t = 4;
    this.seek();
  }

  private seek() {
    const c = this.c, sim = c.sim;
    if (sim.demand.weather < 0.8 || sim.wanted) return;
    for (const s of c.host.spots) {
      if (s.kind !== 'bus' || Math.abs(s.x - c.f.x) > 70 || Math.abs(s.z - c.f.z) > 70) continue;
      let n = 0;
      for (const q of s.slots) if (q.taken) n++;
      if (n > 1 || c.rng() > 0.4 * sim.spots.appeal(s)) continue;
      const q = s.slots.find((o) => !o.taken);
      if (!q || c.host.inDanger(s.x, s.z)) continue;
      sim.far.wake(q.x, q.z, 16, 1);
      for (const a of sim.agents) {
        if (Math.abs(a.position.x - q.x) > 14 || Math.abs(a.position.z - q.z) > 14) continue;
        if (a.state !== 'walk' || a.group || a.goal || a.jogger || a.mind?.errand || a.mind?.rider || !c.mobile(a) || !c.clear(a, q.x, q.z) || !sim.footing.sameSide(a, q.x, q.z)) continue;
        a.spot = s; a.slot = q; q.taken = true; a.goal = { x: q.x, z: q.z, then: 'spot' };
        return;
      }
    }
  }
}
