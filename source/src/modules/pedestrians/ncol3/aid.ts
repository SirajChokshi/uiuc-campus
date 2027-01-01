import type { Ctx } from '../../../core/types.ts';
import type { Agent } from '../agent.ts';
import { brawling } from '../melee/brawls.ts';
import { far, type Crowd } from '../reactions/crowd.ts';
import { type Act, type Moving } from '../reactions/mind.ts';
import { pick } from '../util.ts';

const LINES = {
  vehicle: ['Oh no! Are you okay?', 'Did that car just hit you?!', 'Hey! Can you hear me?', 'Somebody stop that car!'],
  fall: ['Whoa! Are you hurt?', 'That was a long way down. You okay?', 'Easy, easy. Don\'t get up yet.'],
  bailout: ['Did you just jump out?! Are you okay?', 'Are you all right? That was wild.'],
  out: ['Hey! Can you hear me?', 'Somebody call for help!', 'Stay with me. Help is coming.'],
  up: ['You sure you\'re okay?', 'Take it easy, all right?', 'Glad you\'re up.'],
};

const OPEN = new Set(['gawk', 'gape', 'watch', 'glance', 'startle']);

interface Helper { a: Agent; act: Act; role: 'tend' | 'call' | 'watch' }

export class Aid {
  private c: Crowd;
  private cast: Helper[] = [];
  private at: Moving = { x: 0, y: 0, z: 0 };
  private out = false;
  private until = 0;
  private since = 0;
  private up = false;
  yaw = 0;
  private goal = { x: 0, z: 0 };

  constructor(c: Crowd) { this.c = c; }
  get tending() { return this.cast.length; }

  fall(x: number, y: number, z: number, cause: string, out: boolean) {
    const c = this.c;
    if (c.f.inside || c.sim.wanted >= 2 || cause === 'fight') return;
    if (this.cast.length) {
      if (!out || this.out) return;
      this.out = true; this.until = c.now + 8;
      for (const h of this.cast) if (h.a.mind?.act === h.act) h.act.len = h.act.t + 8;
      return;
    }
    if (!out && !c.every('aid', 12)) return;
    this.out = out; this.up = false; this.since = c.now; this.until = c.now + (out ? 8 : 6);
    this.aim(x, y, z);
    this.goal.x = x; this.goal.z = z;
    const list = c.people(x, z, out ? 24 : 18, y).filter((a) => this.willing(a)).sort((a, b) => far(a.position, x, z) - far(b.position, x, z));
    const seen = list.filter((a) => !c.sim.obs.crossesWall(a.position.x, a.position.z, x, z));
    for (const a of seen) c.gaze(a, this.at, 4);
    const most = Math.max(2, Math.round((out ? 5 : 3) * c.budget));
    let tender = false, caller = false;
    for (const a of seen) {
      if (this.cast.length >= most) break;
      if (a.state === 'sit' || a.state === 'wait') continue;
      const d = far(a.position, x, z);
      if (!tender && d < 16 && this.tend(a, d)) { tender = true; continue; }
      if (!caller && out && d < 20) {
        const act = c.start(a, 'glance', 8, 'phone_call', { show: 'phone', look: this.at });
        if (act) { caller = true; this.cast.push({ a, act, role: 'call' }); continue; }
      }
      const act = c.start(a, 'glance', out ? 8 : c.r(3, 4.5), 'idle', { look: this.at });
      if (!act) continue;
      c.flash(act, d < 5 ? 'startle' : pick(c.rng, ['gasp', 'gasp', 'point'] as const), 1.4);
      if (d < 2.5) c.retreat(a, act, x, z, 3 - d + 0.5, 2);
      this.cast.push({ a, act, role: 'watch' });
    }
    const first = this.cast[0]?.a;
    if (!first) return;
    const lines = out && cause !== 'vehicle' ? LINES.out : LINES[cause as 'vehicle'] ?? LINES.fall;
    c.say(first, pick(c.rng, lines), 'greet', true);
  }

  private willing(a: Agent) {
    const c = this.c, k = a.mind?.act?.kind;
    if (brawling(a) || (a.mind && c.now - a.mind.grudge < 60)) return false;
    return c.free(a) || (!!k && OPEN.has(k) && !!a.reaction);
  }

  private tend(a: Agent, d: number) {
    const c = this.c, { x, z } = this.at;
    if (!c.mobile(a) && !a.mind?.act?.loose) return false;
    const to = this.beside(a, x, z) ?? (d > 1.8 ? c.standOff(a, x, z, 1.4) ?? c.standOff(a, x, z, 2.4) : null);
    if (!to && d > 3) return false;
    const act = c.start(a, 'glance', 9, this.out ? 'kneel' : 'talk', { look: this.at, loose: true });
    if (!act) return false;
    if (to) c.walk(a, act, to, this.out ? 5 : d > 5 ? 4.2 : 2.8);
    this.cast.unshift({ a, act, role: 'tend' });
    return true;
  }

  private beside(a: Agent, x: number, z: number) {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), bx = x - fx * 0.6, bz = z - fz * 0.6;
    const dx = a.position.x - bx, dz = a.position.z - bz, across = dx * -fz + dz * fx, along = dx * fx + dz * fz;
    const s = across >= 0 ? 1 : -1;
    const end = Math.abs(across) < Math.abs(along) * 0.6;
    const px = end ? bx + fx * (along > 0 ? 1.9 : -1.2) - fz * s * 0.5 : bx - fz * s * 1.1;
    const pz = end ? bz + fz * (along > 0 ? 1.9 : -1.2) + fx * s * 0.5 : bz + fx * s * 1.1;
    return this.c.clear(a, px, pz) ? { x: px, z: pz } : null;
  }

  private aim(x: number, y: number, z: number) { this.at.x = x; this.at.y = y - (this.up ? 0 : 1.1); this.at.z = z; }

  follow() {
    const c = this.c, f = c.f;
    if (!this.cast.length) return;
    if (c.now >= this.until || far(f, this.at.x, this.at.z) > 25) return this.release();
    this.cast = this.cast.filter((h) => h.a.alive && h.a.mind?.act === h.act);
    const h = this.cast[0];
    if (!this.out && !this.up && c.now - this.since > 2.5 && Math.hypot(f.vx, f.vz) > 1) {
      this.up = true; this.until = Math.min(this.until, c.now + 1.5);
      if (h?.role === 'tend') {
        h.act.go = null; c.flash(h.act, 'nod', 1);
        if (far(h.a.position, f.x, f.z) < 6) c.say(h.a, pick(c.rng, LINES.up), 'greet');
      }
    }
    if (h?.role === 'tend' && !this.up) {
      if (this.out && h.act.pose !== 'kneel') h.act.pose = 'kneel';
      if (far(f, this.goal.x, this.goal.z) > 1 && far(h.a.position, f.x, f.z) > 2.2) {
        this.goal.x = f.x; this.goal.z = f.z;
        const to = this.beside(h.a, f.x, f.z) ?? c.standOff(h.a, f.x, f.z, 1.4);
        if (to) c.walk(h.a, h.act, to, 3.6);
      }
    }
    this.aim(f.x, f.y, f.z);
  }

  release() {
    for (const h of this.cast) if (h.a.alive && h.a.mind?.act === h.act) this.c.end(h.a);
    this.cast = [];
  }
}

export function watchFalls(ctx: Ctx, c: Crowd) {
  const aid = new Aid(c), ev = ctx.events;
  let cause = '', causeAt = -9, chaseAt = -9, level = 0;
  const tick = () => { aid.follow(); if (aid.tending) c.after(0.25, null, tick); };
  const fall = (why: string, out: boolean) => {
    const P = ctx.services.player;
    if (!P || c.out.busy?.() || ctx.time - chaseAt < 3) return;
    const was = aid.tending, { x, y, z } = P.position;
    aid.yaw = P.yaw ?? 0;
    aid.fall(x, y, z, why, out);
    if (!was && aid.tending) c.after(0.25, null, tick);
  };
  ev.on('police:level', (e) => { if (level >= 2 || e.level >= 2) chaseAt = ctx.time; level = e.level; });
  ev.on('player:knocked', (e) => { if (e.kind === 'knockdown') fall('vehicle', false); });
  ev.on('player:damaged', (e) => {
    cause = e.source ?? ''; causeAt = ctx.time;
    if ((cause === 'fall' || cause === 'bailout') && e.amount >= 15 && ctx.state.health > 0) fall(cause, false);
  });
  ev.on('player:died', () => {
    if (level >= 2) return;
    if (c.out.busy?.()) return;
    const why = ctx.time - causeAt < 1 ? cause : '';
    c.after(0.05, null, () => { if (ctx.services.player?.dead) fall(why, true); });
  });
  ev.on('player:respawn', () => aid.release());
  return aid;
}
