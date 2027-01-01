
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FootCops } from '../footcops/index.ts';
import { covered } from '../footcops/porch.ts';
import type { Runner } from '../footcops/steps.ts';
import { dist, type Path } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { course, DISTANT, meeting, posting, RELIEF, topSpeed, type Eyes } from './pace.ts';
import { onMission } from '../people-soak/mission.ts';

export interface Chase {
  readonly feet: FootCops;
  readonly footwork: { off: number };
  readonly breath: { on: boolean };
  readonly tackle: { now: { c: Officer } | null };
  readonly squad: { role(c: Officer): string };
  lazy: boolean;
  carry(c: Officer, dt: number): boolean;
}

interface Errand { at: XZ; posted: boolean; t: number }

export class Cordon {
  posted = 0;
  readonly lent = new Set<Officer>();
  private ctx: Ctx;
  private h: Host;
  private T: Chase;
  private tackler: () => Officer | null;
  private call: () => void;
  private rnd: () => number;
  private errands = new Map<Officer, Errand>();
  private way: Path | null = null;
  private fx = 0; private fz = -1; private v = 0;
  private t = 0; private think = 0; private next = 0;
  private on = false;

  constructor(T: Chase, ctx: Ctx, h: Host, tackler: () => Officer | null, call: () => void) {
    this.T = T; this.ctx = ctx; this.h = h; this.tackler = tackler; this.call = call; this.rnd = ctx.rng('police-cordon');
    this.reset();
    const carry = T.carry.bind(T);
    T.carry = (c, dt) => { const moved = carry(c, dt); if (moved && c.speed > this.top) c.speed = this.top; return moved; };
  }

  reset() { this.lent.clear(); this.errands.clear(); this.way = null; this.v = this.t = this.think = 0; this.next = 4; this.on = false; this.posted = 0; }

  get top() { return topSpeed(this.h.sprint); }

  private get P() { return this.ctx.services.player; }
  private sent(c: Officer) { return c === this.tackler() || c === this.T.tackle.now?.c; }
  private eyes(): Eyes { const p = this.P.position, c = this.ctx.camera.position; return { x: p.x, z: p.z, cx: c.x, cz: c.z }; }

  update(dt: number) {
    const h = this.h, w = h.wanted, p = this.P, T = this.T;
    if (p.mode !== 'foot' || !h.everSeen || h.indoors) { this.stop(); return; }
    this.t += dt;
    const live = !w.searching && !w.gaveUp && !h.lostTrail && !h.bust && T.footwork.off < 0 && !T.breath.on && !T.feet.scuffle.busy && !onMission(this.ctx.services.activities);
    if (!live) { this.stop(); this.next = Math.max(this.next, this.t + 2); return; }
    const sp = Math.hypot(p.velocity.x, p.velocity.z);
    if (sp > 2.5) {
      const ux = p.velocity.x / sp, uz = p.velocity.z / sp;
      if (!this.on) { this.fx = ux; this.fz = uz; this.v = sp; }
      const k = Math.min(1, dt * 2.5), nx = this.fx + (ux - this.fx) * k, nz = this.fz + (uz - this.fz) * k, l = Math.hypot(nx, nz) || 1;
      this.fx = nx / l; this.fz = nz / l; this.v += (sp - this.v) * Math.min(1, dt * 2);
    } else this.v -= this.v * Math.min(1, dt * 2);
    if (this.v < 2.5) { this.stop(); return; }
    this.on = true;
    for (const e of this.errands.values()) e.t += dt;
    if ((this.think -= dt) > 0) return;
    this.think = 0.5;
    const { x, y, z } = p.position;
    if (Math.abs(y - h.groundY(x, z, y)) > 1.5 || covered(h.obs, x, z)) { this.errands.clear(); return; }
    this.way = course(h.walks, h.obs, x, z, this.fx, this.fz, 96);
    this.steer();
    if (this.t >= this.next && h.seen) this.relieve();
  }

  private stop() { if (this.on) { this.errands.clear(); this.on = false; this.think = 0; this.way = null; } }

  private steer() {
    const way = this.way!, { x, z } = this.P.position, o = this.h.obs, top = this.top;
    for (const c of this.errands.keys()) if (!this.h.cops.includes(c)) this.errands.delete(c);
    let cuts = 0;
    for (const c of this.h.cops) {
      const e = this.errands.get(c), q = c.position, d = dist(q.x, q.z, x, z), role = this.T.squad.role(c);
      const drop = () => { if (e) { this.errands.delete(c); c.repath = 0; } };
      if (c.state !== 'chase' || d < 7 || d > 110 || c.wait > 0 || c.stuck > 1.5 || this.sent(c) || this.T.feet.busy(c) || this.lent.has(c)) { drop(); continue; }
      const along = ((q.x - x) * this.fx + (q.z - z) * this.fz) / d;
      if (e?.posted) {
        const m = along > 0.2 && e.t < 14 ? meeting(way, 0, this.v, q.x, q.z, top, 10) : null;
        if (m) e.at = m; else if (along <= 0.2 || e.t >= 14 || d < 20) drop();
        continue;
      }
      if (role !== 'chase' || cuts >= 2 || d > 60 || c.timer > 0) { drop(); continue; }
      const bent = !o.clear(q.x, q.z, x, z, 0.4);
      const m = (along > -0.5 || bent) && d > 10 ? meeting(way, 0, this.v, q.x, q.z, top * (bent ? 0.8 : 1), 6) : null;
      if (!m || dist(m[0], m[1], x, z) < 6) { drop(); continue; }
      cuts++;
      if (e) e.at = m; else { this.errands.set(c, { at: m, posted: false, t: 0 }); c.repath = 0; }
    }
  }

  aim(c: Officer): XZ | null { return this.errands.size && !this.sent(c) ? this.errands.get(c)?.at ?? null : null; }

  hurries(c: Officer) { return (this.errands.size > 0 && this.errands.has(c)) || (this.lent.size > 0 && this.lent.has(c)); }

  holdOff(s: number) { this.next = Math.max(this.next, this.t + s); }

  private relieve() {
    const h = this.h, w = h.wanted, L = w.level, way = this.way!, { x, z } = this.P.position;
    this.next = this.t + 1.5;
    if (!RELIEF.every[L] || this.t > RELIEF.until[L] || w.spent || w.fatigue > (L <= 2 ? 0.5 : 0.7) || way.len < 30) return;
    const e = this.eyes();
    let n = 0, fore = 0, lag: Officer | null = null, worst = 22, near = Infinity;
    for (const c of h.cops) {
      if (c.state !== 'chase') continue;
      const d = dist(c.position.x, c.position.z, x, z), along = ((c.position.x - x) * this.fx + (c.position.z - z) * this.fz) / (d || 1);
      near = Math.min(near, d);
      if (this.errands.get(c)?.posted || this.lent.has(c) || (along > 0.5 && d > 8 && d < 60)) fore++;
      if (d < 60) n++;
      if (along < -0.3 && d > worst && c.age > 6 && !this.sent(c) && !this.lent.has(c) && !h.inView(c.position.x, c.position.z)) { worst = d; lag = c; }
    }
    if (fore || near < 6) return;
    const full = n >= RELIEF.most[L] || h.cops.length >= h.q.cops;
    if (full && !lag) return;
    const S = this.ctx.services;
    const ok = (a: number, b: number) => !S.vehicles.near(a, b, 3).length && S.world?.surfaceAt?.(a, b) !== 'water' && !this.ctx.physics.raycast({ x: a, y: h.groundY(a, b) + 3, z: b }, { x: 0, y: -1, z: 0 }, 2.6, GROUP.prop);
    const spot = posting(h.obs, way, e, this.v, this.top, this.rnd, ok);
    if (!spot) return;
    if (lag && (full || worst > 35)) {
      if (worst > DISTANT) h.dropCop(lag);
      else if (h.cops.length >= h.q.cops) return;
      else { lag.state = (lag as Runner).car ? 'return' : 'leave'; lag.path = null; lag.repath = 0; lag.age = 0; lag.stuck = 0; lag.sees = false; }
    }
    const [ax, az] = spot.at, c = h.makeCop(ax, az, yawFromDir(spot.meet[0] - ax, spot.meet[1] - az), 'chase', null);
    c.speed = 5;
    this.errands.set(c, { at: spot.meet, posted: true, t: 0 });
    this.posted++;
    this.next = this.t + RELIEF.every[L];
    this.call();
  }
}
