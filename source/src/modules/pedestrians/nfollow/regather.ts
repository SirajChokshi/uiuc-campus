import type { Agent } from '../agent.ts';
import { fitsSpot } from '../people-pdata9/members.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import type { Slot, Spot } from '../spots.ts';

const NEAR = 35;
const ASIDE = 16;

const social = (s: Spot) => !s.anchor && !s.custom && !s.mode && (s.kind === 'chat' || s.kind === 'party' || s.kind === 'lawn' || s.kind === 'phone' || s.kind === 'seat');
const circle = (s: Spot) => s.slots.length > 1 && s.kind !== 'seat';

export class Regather {
  private c: Crowd;
  private t = 0;
  private until = new WeakMap<Spot, number>();
  private settled = new WeakMap<Agent, Spot>();
  private rested = new WeakMap<Agent, number>();
  private empty = new WeakMap<Spot, number>();

  constructor(c: Crowd) { this.c = c; }
  reset() { this.until = new WeakMap(); this.settled = new WeakMap(); this.empty = new WeakMap(); this.t = 0; }

  update(dt: number) {
    if ((this.t -= dt) > 0) return;
    this.t = 1;
    const c = this.c, sim = c.sim, f = c.f;
    if (sim.wanted || sim.demand.customs.shelter || Math.hypot(f.vx, f.vz) > 8) return;
    const spots: Spot[] = [];
    let expect = 0;
    for (const s of c.host.spots) {
      if (!social(s) || Math.abs(s.x - f.x) > NEAR || Math.abs(s.z - f.z) > NEAR || far(f, s.x, s.z) >= NEAR) continue;
      const k = sim.spots.appeal(s);
      if (k <= 0.02) continue;
      expect += k * (s.kind === 'seat' ? 1 + (s.slots.length - 1) * 0.4 : s.slots.length);
      spots.push(s);
    }
    if (expect < 1) return;
    const want = Math.min(expect, sim.target * 0.27) * Math.min(1, sim.density);
    const people = sim.far.look(f.x, f.z, NEAR + ASIDE, f.y);
    let have = 0;
    const here: Agent[] = [];
    for (const a of people) {
      const s = a.spot;
      if (!s || !social(s) || far(f, s.x, s.z) >= NEAR) continue;
      have++;
      if (!a.goal && !a.mind?.act && (a.state === 'chat' || a.state === 'sit' || a.state === 'idle' || a.state === 'phone')) here.push(a);
    }
    const short = want - have;
    for (const a of here) this.keep(a, a.spot!, short);
    if (short < 0.5) return;
    const walkers = people.filter((a) => this.strolling(a));
    if (!walkers.length) return;
    for (let i = 0, sent = 0; i < 4 && sent < Math.min(short, 3); i++) sent += this.recruit(spots, walkers);
  }

  private keep(a: Agent, s: Spot, short: number) {
    const c = this.c;
    let end = this.until.get(s);
    if (this.settled.get(a) !== s) {
      this.settled.set(a, s);
      if (end === undefined || end < c.now) this.until.set(s, (end = c.now + c.r(50, 220)));
      a.timer = Math.max(1, end - c.now) + c.r(0, 3);
    }
    this.rested.set(a, c.now + 90);
    this.empty.set(s, c.now + 15);
    if (a.timer < 4 && end !== undefined && c.now - end < 90 && short > -2) a.timer += 20;
  }

  private strolling(a: Agent) {
    const c = this.c, m = a.mind;
    return a.state === 'walk' && !!a.edge && !a.goal && !a.jogger && a.pace < 2.2 && !a.sheltered && !m?.errand && !m?.rider && c.free(a)
      && (!a.group || a.group.leader === a) && (this.rested.get(a) ?? 0) < c.now && c.mobile(a);
  }

  private recruit(spots: Spot[], walkers: Agent[]): number {
    const c = this.c, sim = c.sim, f = c.f;
    let best: { s: Spot; who: Agent[]; score: number } | null = null;
    for (const s of spots) {
      if (far(f, s.x, s.z) < 4 || (this.empty.get(s) ?? 0) > c.now && !s.slots.some((q) => q.taken)) continue;
      const taken = s.slots.filter((q) => q.taken).length, room = s.slots.length - taken;
      if (!room || (taken && c.now > (this.until.get(s) ?? 0) - 30)) continue;
      const appeal = sim.spots.appeal(s);
      for (const a of walkers) {
        if (Math.abs(a.position.x - s.x) > ASIDE || Math.abs(a.position.z - s.z) > ASIDE) continue;
        const d = far(a.position, s.x, s.z);
        if (d > ASIDE || a.state !== 'walk' || a.goal) continue;
        let who: Agent[] = a.group ? a.group.members : [a];
        if (s.role && !who.every((b) => fitsSpot(b, s))) continue;
        if (who.length > room) { if (taken || who.length > room + 1) continue; }
        if (circle(s) && !taken && who.length < 2) {
          const b = walkers.find((q) => q !== a && !q.group && !q.goal && fitsSpot(q, s) && far(q.position, s.x, s.z) < ASIDE && far(q.position, a.position.x, a.position.z) < 14);
          if (!b) continue;
          who = [a, b];
        }
        const score = d - appeal * 8 - (a.group ? 6 : 0) - (taken ? 3 : 0) + c.r(0, 6);
        if (!best || score < best.score) best = { s, who: who.slice(0, room), score };
      }
    }
    if (!best) return 0;
    const { s, who } = best;
    const drop = () => { for (const a of who) { const i = walkers.indexOf(a); if (i >= 0) walkers.splice(i, 1); } return 0; };
    if (sim.zones.any && sim.zones.avoids(who[0], s.x, s.z)) return drop();
    if (c.host.inDanger(s.x, s.z) || c.host.stacked(s.x, s.z)) { this.empty.set(s, c.now + 60); return drop(); }
    const free = s.slots.filter((q) => !q.taken && (s.kind === 'seat' || (sim.footing.fits(s, q.x, q.z) && sim.obs.free(q.x, q.z, 0.3))));
    const fresh = !s.slots.some((q) => q.taken);
    if (free.length < (circle(s) && fresh ? 2 : 1)) { if (fresh) this.empty.set(s, c.now + 60); return drop(); }
    const plan: [Agent, Slot][] = [];
    for (const a of who) {
      if (!free.length) break;
      const p = a.position;
      let i = 0;
      for (let k = 1; k < free.length; k++) if (far(p, free[k].x, free[k].z) < far(p, free[i].x, free[i].z)) i = k;
      const q = free[i];
      if (!c.free(a) || a.state !== 'walk' || !sim.footing.sameSide(a, q.x, q.z) || !sim.obs.clearLine(p.x, p.z, q.x, q.z, 0.25, s.prop)) continue;
      free.splice(i, 1); plan.push([a, q]);
    }
    if (plan.length < (circle(s) && fresh ? 2 : 1) || (who[0].group && plan.length < Math.min(who.length, 3))) return drop();
    if (fresh) this.until.set(s, c.now + c.r(100, 210));
    for (const [a] of plan) sim.far.promote(a, 3);
    for (const [a, q] of plan) {
      c.host.release(a);
      a.state = 'walk'; a.spot = s; a.slot = q; q.taken = true;
      a.goal = { x: q.x, z: q.z, then: 'spot' };
    }
    return plan.length;
  }
}
