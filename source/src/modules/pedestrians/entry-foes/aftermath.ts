import type { Character } from '../../characters/api.ts';
import { bear, bearing, unbear, type Bearing } from '../../characters/entry-foes/bearing.ts';
import type { Agent } from '../agent.ts';
import type { Outcome } from '../ntrap/verdict.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { headOff, keepOff } from './leave.ts';

export const REMEMBER = 240, AVOID = 45, SORE = 60;
const AGAIN = 14;

export interface Memory {
  a: Agent; out: Outcome; since: number; until: number;
  apart: number;
  next: number; met: number;
  body: Bearing;
  glance: number;
}

export const lost = (o: Outcome) => o === 'conceded' || o === 'floored';
const drawn = (a: Agent) => (a.view as { full?: Character | null } | null)?.full ?? null;

export class Aftermath {
  private c: Crowd;
  readonly all: Memory[] = [];
  constructor(c: Crowd) { this.c = c; }

  of(a: Agent) { return this.all.find((m) => m.a === a); }

  note(a: Agent, out: Outcome) {
    const c = this.c, old = this.of(a);
    if (old) this.forget(old);
    const m: Memory = { a, out, since: c.now, until: c.now + REMEMBER, apart: 0, next: c.now + 4, met: 0, body: old?.body ?? bearing(a.id % 2 ? 1 : 0), glance: c.now + 3 };
    m.body.t = 0;
    this.all.push(m);
    if (this.all.length > 8) this.forget(this.all[0]);
    return m;
  }
  forget(m: Memory) {
    unbear(m.body);
    const i = this.all.indexOf(m);
    if (i >= 0) this.all.splice(i, 1);
  }

  yield(a: Agent, on: boolean) { const m = this.of(a); if (m) { if (on && !m.body.yield) m.body.t = 0; m.body.yield = on ? 1 : 0; } }

  update(free: (a: Agent) => boolean) {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const m = this.all[i], { a, body } = m, age = this.c.now - m.since;
      if (!a.alive || this.c.now > m.until) { this.forget(m); continue; }
      if (!lost(m.out)) continue;
      const k = m.out === 'floored' ? 1 : 0.8;
      body.sore = free(a) ? k * Math.min(1, Math.max(0, (SORE - age) / 15)) : 0;
      if (!free(a)) body.yield = 0;
      if (body.sore > 0 || body.yield > 0 || body.s > 0.01 || body.y > 0.01) bear(drawn(a), body);
      else if (body.on) unbear(body);
    }
  }

  leave(a: Agent) {
    const m = this.of(a);
    if (m) { m.body.yield = 0; m.apart = far(a.position, this.c.f.x, this.c.f.z); m.next = Math.max(m.next, this.c.now + 3); }
    headOff(this.c, a);
  }

  watch(m: Memory) {
    const c = this.c, me = c.f, { a } = m, d = far(a.position, me.x, me.z);
    m.apart = Math.max(m.apart, d);
    if (c.now - m.since < AVOID && d < 30) keepOff(c, a);
    if (lost(m.out) && d < 16 && c.now > m.glance) { m.glance = c.now + c.r(3, 6); c.gaze(a, me, 1.2); }
    if (d > 5.5 || c.now < m.next) return false;
    const sp = Math.hypot(me.vx, me.vz), toward = sp > 0.8 ? ((a.position.x - me.x) * me.vx + (a.position.z - me.z) * me.vz) / ((d || 1) * sp) : 0;
    return m.apart > 9 || (m.apart - d > 2.5 && toward > 0.5);
  }
  met(m: Memory) { m.met++; m.apart = 0; m.next = this.c.now + AGAIN; }
}

export const SAYS = {
  dare: ['Last chance. Walk away.', 'You really want to do this?', 'I\'m warning you. Back off.', 'Go on. Try me.'],
  rematch: ['I thought we were done!', 'So much for walking away!', 'You again? Fine!'],
  pressed: ['I said I\'m done! Leave me alone!', 'Get away from me!', 'Haven\'t you done enough?'],
};
