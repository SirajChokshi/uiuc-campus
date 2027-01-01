
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { clamp, dist } from '../nav.ts';
import { Footwork, type Jink } from '../tactics/footwork.ts';
import type { Host, Officer } from '../tactics/host.ts';

export const WIND = [0, 32, 50];
export const GAIN: Record<Jink, number> = { cut: 0.1, duck: 0.2, vault: 0.22, dodge: 0.15 };
export const PLAIN = 25;
const PANT = 2.5, RADIO = 3;

const OUT = ['I am done... legs are gone.', 'Nope. That is all the running I have.', 'Dispatch... I need a minute.'];
const CALL = ['Dispatch, I am calling it. Too fast for me.', 'Suspect outran me. Letting this one go.', 'Breaking off. My knees filed a complaint.'];

export class Meter {
  share = 0;
  private moves = new Footwork();
  private vaultAgo = 99;
  reset(share = 0) { this.share = share; this.moves.reset(); this.vaultAgo = 99; }
  private level = 1;
  gain(m: Jink) {
    if (m === 'vault') { if (this.vaultAgo < 3) return null; this.vaultAgo = 0; }
    this.share = Math.min(1, this.share + GAIN[m] * (this.level > 1 ? 0.8 : 1));
    return m;
  }
  tick(dt: number, level: number, vx: number, vz: number, seen: boolean, trying: boolean) {
    this.level = level; this.vaultAgo += dt;
    if (!trying) { this.share = Math.max(0, this.share - dt * 0.03); return null; }
    if (Math.hypot(vx, vz) > 2.5) this.share = Math.min(1, this.share + dt / WIND[level]);
    const m = this.moves.tick(dt, 3, vx, vz, seen);
    this.moves.score = 0; this.moves.off = -1;
    return m && this.gain(m);
  }
}

export interface GiveUpHooks {
  say(text: string): void;
  toast(text: string, s?: number): void;
  teach(key: string, text: string): void;
  cue(k: number): void;
  release(): void;
  again(): void;
  busy(c: Officer): boolean;
  fighting(): boolean;
}

export class GiveUp {
  readonly meter = new Meter();
  t = -1;
  private ctx: Ctx;
  private h: Host;
  private k: GiveUpHooks;
  private rng: () => number;
  private spent = new Set<Officer>();
  private radioed = false;
  private after = 0;
  private level = 0;
  private live = false;
  private watched = false;
  private check = 0;
  private stall = 0;
  private hid = 0;
  screened: (c: Officer) => boolean = () => false;

  constructor(ctx: Ctx, h: Host, k: GiveUpHooks) { this.ctx = ctx; this.h = h; this.k = k; this.rng = ctx.rng('police-giveup'); }

  get on() { return this.t >= 0; }
  get share() { return this.live ? this.meter.share : 0; }
  offence() { if (this.on) this.resume(0.3); else this.meter.share *= 0.5; }

  get applies() { const L = this.h.wanted.level; return L > 0 && L <= 2 && this.ctx.services.player.mode === 'foot' && !this.h.indoors; }
  resting(c: Officer) { return this.spent.has(c); }
  get exposed() { return this.watched; }
  get help() { return this.on ? (this.h.wanted.searching ? 'They ran out of breath' : 'They gave up! Keep going') : this.live && this.meter.share > 0.7 ? 'They are tiring! Keep running' : undefined; }

  reset() { this.meter.reset(); this.t = -1; this.spent.clear(); this.radioed = false; this.live = this.watched = false; this.level = this.stall = 0; }
  over() { this.after = this.on ? 3 : 0; if (!this.on) this.spent.clear(); this.t = -1; this.meter.reset(); this.live = this.watched = false; this.level = 0; }

  vault() { if (this.live && !this.on) this.moved(this.meter.gain('vault')); }
  private moved(m: Jink | null) {
    if (!m) return;
    this.k.cue(this.meter.share);
    this.k.teach('wear', 'Wear them out: keep sprinting, cut round corners and vault');
  }
  private pick(a: string[]) { return a[Math.floor(this.rng() * a.length)]; }

  update(dt: number, lazy: boolean, allowed: boolean) {
    const h = this.h, w = h.wanted, p = this.ctx.services.player, { x, z } = p.position;
    if (!this.applies || w.gaveUp) { if (this.on) this.resume(0.5); this.live = this.watched = false; return; }
    if (w.level > this.level && this.level) { if (this.on) this.resume(0.3); else this.meter.share *= 0.5; }
    this.level = w.level;
    let gap = Infinity, near: Officer | null = null;
    for (const c of h.cops) {
      if (c.state !== 'chase' && c.state !== 'search') continue;
      const d = dist(c.position.x, c.position.z, x, z);
      if (d < gap) { gap = d; near = c; }
    }
    if ((this.check -= dt) <= 0) {
      this.check = 0.2; this.watched = false;
      if (w.searching && !this.on) for (const c of h.cops) if (c.state === 'search' && dist(c.position.x, c.position.z, x, z) < PLAIN && h.obs.sees(c.position.x, c.position.z, x, z) && !this.screened(c)) { this.watched = true; break; }
    }
    if (this.watched && w.escape > 0.9 && (this.stall += dt) > 3) this.begin(near);
    if (this.on) {
      this.t += dt;
      const sp = Math.hypot(p.velocity.x, p.velocity.z);
      if (this.k.fighting() || (this.t > 1.5 && gap < 4) || (this.t > 6 && gap < 12 && sp < 2)) { this.resume(0.6); return; }
      for (const c of h.cops) if (c.state === 'chase' || c.state === 'search') { this.spent.add(c); c.sees = false; }
      if (!this.radioed && this.t > PANT) { this.radioed = true; this.ctx.services.audio?.play('police_radio', { at: near?.position, volume: 0.6 }); this.k.say(this.pick(CALL)); }
      return;
    }
    this.live = h.everSeen && !w.searching;
    if (!this.live) return;
    if (this.k.fighting()) return;
    this.moved(this.meter.tick(dt, w.level, p.velocity.x, p.velocity.z, h.seen, !lazy));
    if (!allowed || h.arrest > 0.2 || (near && gap < 4)) return;
    this.hid = !h.seen && !lazy && this.meter.share >= 0.6 && near && gap > 8 && !h.obs.sees(near.position.x, near.position.z, x, z) ? this.hid + dt : 0;
    if (this.meter.share < 1 && this.hid < 1) return;
    this.begin(near);
    this.k.cue(1);
  }

  private begin(near: Officer | null) {
    this.t = 0; this.radioed = false; this.watched = false; this.stall = this.hid = 0; this.meter.share = 1;
    for (const c of this.h.cops) if (c.state === 'chase' || c.state === 'search') { this.spent.add(c); c.sees = false; }
    this.k.release();
    if (near) { this.k.say(this.pick(OUT)); this.k.toast('They are worn out and giving up!', 3); }
  }

  private resume(share: number) {
    for (const c of this.spent) { c.repath = 0; c.path = null; }
    this.spent.clear(); this.t = -1; this.meter.reset(share); this.k.again();
  }

  hold(c: Officer, dt: number) {
    if (!this.spent.has(c)) return false;
    const h = this.h;
    if (c.state === 'down' || c.state === 'hold' || c.state === 'patrol' || this.k.busy(c)) { this.spent.delete(c); return false; }
    if (!this.on) {
      if (h.wanted.level || (this.after -= dt / Math.max(1, this.spent.size)) <= 0) { this.spent.clear(); return false; }
    }
    const p = this.ctx.services.player.position, o = c.position;
    if (c.speed > 0.4) {
      c.speed = Math.max(0, c.speed - 14 * dt);
      const [fx, fz] = yawForward(c.yaw), nx = o.x + fx * c.speed * dt, nz = o.z + fz * c.speed * dt;
      if (h.obs.free(nx, nz, 0.35)) { o.x = nx; o.z = nz; o.y = h.groundY(nx, nz, o.y); } else c.speed = 0;
      h.anim(c, c.speed > 2.6 ? 'run' : 'walk', c.speed);
    } else {
      c.speed = 0;
      c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(yawFromDir(p.x - o.x, p.z - o.z) - c.yaw), -3 * dt, 3 * dt));
      const t = this.on ? this.t - (c.id % 3) * 0.3 : PANT + 1;
      h.anim(c, t > PANT && t < PANT + RADIO ? 'phone_call' : 'catch_breath');
    }
    c.path = null; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0; c.sees = false;
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw;
    if (dist(o.x, o.z, p.x, p.z) < 160) c.ch.update(dt);
    return true;
  }
}
