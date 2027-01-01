import type { Vehicle } from '../../vehicles/api.ts';
import { personaOn, spoken } from '../actors/persona.ts';
import type { Agent } from '../agent.ts';
import type { HitCause } from '../api.ts';
import { rising } from '../nreact/rise.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { mindOf } from '../reactions/mind.ts';
import { clamp, pick } from '../util.ts';

const CRAWL = 5.6, RUSH = 10;
const FULL = 28;
const SPREE = 3, SPELL = 20;

const SCOLD = {
  bike: ['Hey! Watch where you ride!', 'Get off the bike if you can\'t steer!', 'You just ran right into {her}!', 'Slow down, this is a sidewalk!'],
  car: ['Hey! You just hit someone!', 'Watch where you\'re driving!', 'Are you serious? Stop the car!', 'Eyes on the road!'],
};
const SORE = {
  bike: ['Ow! Look where you\'re riding!', 'Ring your bell next time!', 'I\'m fine. Watch it, though.'],
  car: ['Ow! Did you even look?', 'I\'m okay... drive more carefully.', 'You could have really hurt me!'],
};
const CARE = ['Whoa, are you okay?', 'Oh no! Are you all right?', 'Yikes. You good?'];

interface Bump { at: number; bike: boolean; by: Vehicle | undefined }

export class Nudges {
  private c: Crowd;
  private friends: ReadonlySet<Agent> = new Set();
  private recent: number[] = [];
  private sore = new WeakMap<Agent, Bump>();
  private reach = FULL;

  constructor(c: Crowd) { this.c = c; }

  note(friends: ReadonlySet<Agent>) { this.friends = friends; }

  private alarmOf(speed: number, bike: boolean) {
    const c = this.c, now = c.now;
    this.recent = this.recent.filter((t) => t <= now && now - t < SPELL);
    if (!this.recent.length || now - this.recent[this.recent.length - 1] > 1.5) this.recent.push(now);
    const base = bike ? 0 : clamp((speed - CRAWL) / (RUSH - CRAWL), 0, 1);
    if (this.recent.length >= SPREE || c.sim.wanted >= 2) return Math.max(base, bike ? 0.5 : 1);
    return base;
  }

  struck(a: Agent, cause: HitCause, speed: number, v: Vehicle | undefined, alarm: (r: number) => void): number {
    this.sore.delete(a);
    if (cause !== 'vehicle') return -1;
    const c = this.c, bike = v?.kind === 'bike' || v?.kind === 'scooter';
    const k = this.alarmOf(speed, bike);
    if (k >= 1) return -1;
    if (k > 0) {
      const r = (this.reach = 10 + (FULL - 10) * k);
      c.trouble.scene(a.position.x, a.position.z, a.position.y, Math.max(8, speed), 'struck', a);
      alarm(r);
      this.reach = FULL;
      return r;
    }
    this.sore.set(a, { at: c.now, bike, by: v });
    c.after(0.4, a, () => { if (a.state === 'down' && this.sore.has(a)) a.timer = Math.min(a.timer, c.r(3, 4.5)); });
    this.gather(a, bike, v);
    return 0;
  }

  panic(full: number) { return this.reach < FULL ? full * 0.6 * ((this.reach - 10) / (FULL - 10)) : full; }

  private gather(a: Agent, bike: boolean, v: Vehicle | undefined) {
    const c = this.c, { x, y, z } = a.position, driver = v?.position ?? c.f;
    const near = c.people(x, z, 12, y).filter((b) => b !== a && c.free(b) && !c.sim.obs.crossesWall(b.position.x, b.position.z, x, z))
      .map((b) => ({ b, d: far(b.position, x, z), friend: this.friends.has(b) }))
      .sort((p, q) => p.d - (p.friend ? 6 : 0) - (q.d - (q.friend ? 6 : 0)));
    let helped = false, scolded = false, n = 0;
    for (const { b, d, friend } of near) {
      if (n >= 4) break;
      const m = mindOf(b);
      if (b.state === 'sit' || b.state === 'wait') { c.gaze(b, a.position, 4); continue; }
      if (!friend && n >= 2 && c.rng() > 0.3 + m.nosy * 0.5) continue;
      const role = !helped && c.mobile(b) && (friend || m.social > 0.25) ? 'help' : !scolded && (friend || m.temper > 0.4) ? 'scold' : 'watch';
      if (role === 'help') helped = true;
      if (role === 'scold') scolded = true;
      n++;
      c.gaze(b, a.position, 1.5);
      c.after(0.15 + d * 0.03 + c.r(0, 0.3), b, () => {
        if (!c.free(b)) return;
        if (role === 'help' && this.tend(a, b)) return;
        const cross = role === 'scold';
        const act = c.start(b, 'startle', c.r(3, 5), cross ? 'angry' : 'idle', { look: cross ? driver : a.position });
        if (!act) return;
        c.flash(act, cross ? 'point' : d < 5 ? 'gasp' : 'shake_head');
        if (cross) c.after(1.4, b, () => { if (b.mind?.act === act) c.say(b, spoken(pick(c.rng, bike ? SCOLD.bike : SCOLD.car), personaOn(a)), 'annoyed', true); });
        else if (!scolded) c.after(1.6, b, () => { if (b.mind?.act === act && c.every('nudgeCare', 6)) c.say(b, pick(c.rng, CARE), 'greet'); });
      });
    }
  }

  private tend(a: Agent, b: Agent) {
    const c = this.c;
    if (a.state !== 'down' && a.state !== 'hit') return false;
    const act = c.start(b, 'help', 12, 'kneel', { look: a.position, other: a, loose: true });
    if (!act) return false;
    const to = c.standOff(b, a.position.x, a.position.z, 1.2, true) ?? c.standOff(b, a.position.x, a.position.z, 2, true);
    if (!to || !c.walk(b, act, to, 2.8)) { c.end(b); return false; }
    act.flag = true;
    return true;
  }

  tending(b: Agent) {
    const act = b.mind?.act;
    if (!act?.flag || act.phase === 0) return false;
    const a = act.other;
    if (act.t >= act.len || (act.t > 1.5 && (!a?.alive || (a.state !== 'down' && a.state !== 'hit')))) this.c.end(b);
    return true;
  }

  risen(a: Agent) {
    const bump = this.sore.get(a), c = this.c;
    if (!bump) return false;
    if (c.now - bump.at > 20 || c.sim.wanted >= 2) { this.sore.delete(a); return false; }
    if (rising(a)) return true;
    this.sore.delete(a);
    a.state = 'walk';
    const driver = bump.by?.position ?? c.f, m = mindOf(a);
    const there = far(a.position, driver.x, driver.z) < 15;
    const road = !!c.sim.net.roadAt(a.position.x, a.position.z, 0.3, false);
    const act = c.start(a, 'startle', road ? 1 : c.r(2.2, 3), m.temper > 0.45 ? 'angry' : 'catch_breath', { look: there ? driver : null, x: a.position.x - Math.sin(a.yaw), z: a.position.z - Math.cos(a.yaw) });
    if (!act) return false;
    act.loose = act.moved = true;
    if (!a.edge?.deck) a.edge = null;
    if (m.temper <= 0.45) c.flash(act, 'shake_head');
    c.say(a, pick(c.rng, bump.bike ? SORE.bike : SORE.car), 'annoyed', true);
    return true;
  }
}
