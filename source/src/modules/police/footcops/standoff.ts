
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { approach } from '../driver.ts';
import { clamp, dist } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import { covered, through } from './porch.ts';
import { answerTo, cordonFor, drag, SIEGE, WARN } from './rules.ts';
import type { Post, Runner, Stride } from './steps.ts';

interface Wade { c: Runner; wet: number; stroke: number; bank: XZ; still: number; out: boolean }

const DEPTH = 0.5;

const WADES = ['Fine. I am going in. Somebody hold my radio.', 'Alright, I took the lifeguard course for a reason.', 'Dispatch, I am going in after {him}. Send towels.'];
const CORDONS = ['Hold the perimeter. Nobody leaves, nobody gets past.', 'Surround the place. We have all afternoon.'];
const SIEGES = ['We can wait. Well, we can wait about forty seconds.', 'Surround {him}. {She} comes out one way or another.'];
const WARNS = ['Last warning! Come out with your hands where we can see them.', 'This is your final notice. Walk out now.'];
const GIVES = ['Alright. That is enough. You are coming with us.', 'Standoff over. Thanks for cooperating. Eventually.'];

export class Standoff {
  wade: Wade | null = null;
  siege = false;
  cordon = false;
  private ctx: Ctx;
  private h: Post;
  private say: (who: string, text: string) => void;
  private rnd: () => number;
  private think = 0;
  private warned = false;
  private rest = 0;
  private slipped = 0;
  private kept = 0;

  constructor(ctx: Ctx, h: Host, steps: Stride, say: (who: string, text: string) => void) {
    this.ctx = ctx; this.h = h as Post; this.say = say; this.rnd = ctx.rng('police-standoff');
    steps.wades = (far) => this.willing(far);
  }

  private get P() { return this.ctx.services.player; }
  private pick(a: string[]) { return a[Math.floor(this.rnd() * a.length)]; }
  private toast(t: string, s = 3.5) { this.ctx.services.hud?.toast(t, s); }

  reset() {
    if (this.wade && this.wade.wet > 0 && this.h.cops.includes(this.wade.c)) this.wade.out = true; else this.wade = null;
    this.siege = this.cordon = this.warned = false; this.rest = 0; this.slipped = 0;
  }

  private water(x: number, y: number, z: number) { return this.ctx.services.world?.surfaceAt?.(x, z, y) === 'water'; }
  private depth() {
    const p = this.P;
    if (p.mode !== 'foot' || this.h.indoors) return 0;
    const { x, y, z } = p.position;
    return this.water(x, y, z) && y - this.h.groundY(x, z, y) < 0.4 ? DEPTH : 0;
  }

  private willing(far: number) {
    const L = this.h.wanted.level, d = this.depth();
    return L >= 3 && d > 0 && far < (L >= 4 ? 60 : 35);
  }

  get linger() { return this.cordon ? cordonFor(this.h.wanted.level) : 0; }

  get holding() { return this.siege && !this.h.wanted.searching; }

  track(dt: number) {
    const h = this.h, w = h.wanted, p = this.P, { x, z } = p.position;
    if (this.wade && (!h.cops.includes(this.wade.c) || this.wade.c.state === 'down')) { this.wade = null; this.rest = 2; }
    this.rest -= dt;
    if (!this.wade && this.rest <= 0 && (this.think -= dt) <= 0 && w.level >= 3) { this.think = 0.5; this.choose(); }
    if (this.wade && !this.wade.out) {
      this.siege = this.warned = false; this.slipped = 0;
      w.standoff = Math.min(w.standoff, 5);
      return;
    }
    const how = answerTo(w.level);
    if (this.cordon && (!w.gaveUp || w.level < 3 || h.indoors)) this.cordon = false;
    if (this.cordon && w.searching) drag(w, dt, (this.kept += dt), this.linger);
    if (how === 'give up' || w.gaveUp || h.indoors) { this.siege = false; return; }
    const due = 10 + w.level * 3;
    if (this.siege && w.standoff < due - 1.5) { this.siege = this.warned = false; this.slipped = 0; return; }
    if (!this.siege) {
      if (w.standoff < due - 0.5) return;
      if (!h.everSeen || Math.hypot(p.velocity.x, p.velocity.z) > 3 || p.mode === 'ride') return;
      if (!h.cops.some((c) => c.state === 'chase') && !h.cars.length) return;
      this.ctx.input.rumble?.(0.3, 200);
      if (how === 'cordon') {
        if (w.press(1, x, z, p.vehicle ? 40 : 20, Infinity, false, false)) {
          this.cordon = true; this.kept = w.escape * this.linger; h.seen = false;
          for (const c of h.cops) c.sees = false;
          for (const c of h.cars) c.sees = false;
          this.say('Dispatch', this.pick(CORDONS));
          this.toast('Police cannot reach you and are holding a cordon', 3.5);
        }
        return;
      }
      this.siege = true;
      this.say('Dispatch', this.pick(SIEGES));
      this.toast(`Police have you surrounded. Get out within ${Math.round(SIEGE - due)} seconds`, 4);
    }
    w.standoff = due - 0.5;
    const total = due + (this.slipped += dt);
    if (!this.warned && total > Math.max(WARN, due + 5)) {
      this.warned = true; this.say('Officer', this.pick(WARNS));
      this.ctx.services.audio?.play('whistle', { volume: 0.6 }); this.ctx.input.rumble?.(0.35, 220);
      this.toast(`Last warning. ${Math.round(SIEGE - total)} seconds to move`, 3);
    }
    if (total >= SIEGE) { this.say('Officer', this.pick(GIVES)); h.startBust(); }
  }

  private choose() {
    const h = this.h, p = this.P.position, d = this.depth();
    if (!d || !(h.seen || h.wanted.unseen < 3) || h.wanted.searching || !h.everSeen) return;
    let best: Runner | null = null, bd = 10;
    for (const c of h.cops) {
      if (c.state !== 'chase' || c.wait > 0) continue;
      const o = c.position, l = dist(o.x, o.z, p.x, p.z);
      if (l > 70 || l < 2) continue;
      const far = through(h.obs, o.x, o.z, p.x, p.z, 1), dry = l - far;
      if (far < 1.5 || dry > bd || !this.willing(far)) continue;
      if (Math.abs(o.y - p.y) > 6 || !this.clear(o.x, o.y, o.z, p.x, p.y, p.z)) continue;
      bd = dry; best = c;
    }
    if (!best) return;
    this.wade = { c: best, wet: 0, stroke: 0.6, bank: [best.position.x, best.position.z], still: 0, out: false };
    best.path = null; best.barred = false; best.stuck = 0;
    this.say('Officer', this.pick(WADES));
    this.toast('An officer is wading in after you!', 3);
  }

  private clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    if (this.h.obs.crosses(ax, az, bx, bz, true)) return false;
    const l = dist(ax, az, bx, bz);
    for (let s = 1; s < l; s += 1.5) if (this.h.obs.inBuilding(ax + ((bx - ax) * s) / l, az + ((bz - az) * s) / l)) return false;
    const dy = by - ay, n = Math.hypot(l, dy);
    const hit = this.ctx.physics.raycast({ x: ax, y: ay + 1, z: az }, { x: (bx - ax) / n, y: dy / n, z: (bz - az) / n }, n, GROUP.static | GROUP.prop);
    return !hit || Math.abs(hit.normal.y) > 0.6;
  }

  wading(c: object) { return !!this.wade && this.wade.c === c && this.wade.wet > 0; }

  move(c: Runner, dt: number) {
    const W = this.wade;
    if (W && W.c !== c && W.out && !this.h.cops.includes(W.c)) this.wade = null;
    if (!W || W.c !== c) return false;
    if (c.state === 'down') { this.wade = null; return false; }
    const o = c.position, p = this.P, wet = this.water(o.x, o.y, o.z), d = this.depth();
    const jailing = c.state === 'hold' && dist(o.x, o.z, p.position.x, p.position.z) < 5;
    if (jailing) W.out = false;
    if (!jailing && (c.state !== 'chase' || (!d && dist(o.x, o.z, p.position.x, p.position.z) > 3))) {
      if (!wet && !covered(this.h.obs, o.x, o.z)) { this.leave(c, 0); return false; }
      if (!d || c.state !== 'chase') W.out ||= c.state !== 'chase' || dist(o.x, o.z, W.bank[0], W.bank[1]) > 30;
    }
    const tx = W.out ? W.bank[0] : p.position.x, tz = W.out ? W.bank[1] : p.position.z;
    const dx = tx - o.x, dz = tz - o.z, l = Math.hypot(dx, dz) || 1e-3;
    const first = wet && W.wet === 0;
    W.wet = wet ? (W.wet || 0.01) + c.speed * dt : 0;
    const stop = W.out ? 0.5 : 1.15, go = l > stop && c.wait <= 0 && !jailing;
    const pace = wet ? 3.4 - DEPTH * 1.2 : 5.5;
    c.speed = approach(c.speed, go ? pace : 0, dt * 6);
    if (go) {
      const s = Math.min(l, c.speed * dt), nx = o.x + (dx / l) * s, nz = o.z + (dz / l) * s;
      const hit = this.ctx.physics.raycast({ x: o.x, y: Math.max(o.y, this.h.groundY(nx, nz, o.y)) + 0.8, z: o.z }, { x: dx / l, y: 0, z: dz / l }, 0.6, GROUP.static | GROUP.prop);
      if ((hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) || this.h.obs.inBuilding(nx, nz)) {
        if ((W.still += dt) > 1.5) { if (W.out) { this.leave(c, 12); return false; } W.out = true; W.still = 0; }
        c.speed = 0;
      } else { W.still = 0; o.x = nx; o.z = nz; }
      const y = this.h.groundY(o.x, o.z, o.y);
      o.y = Math.abs(y - o.y) < 1 ? y : approach(o.y, y, dt * 4);
    }
    if (first) this.splash(c, 12, 0.8);
    if (c.speed > 0.8 && wet && (W.stroke += dt) > 0.9) { W.stroke = 0; this.splash(c, 5, 0.35); }
    const face = W.out || go ? Math.atan2(-dx, -dz) : Math.atan2(-(p.position.x - o.x), -(p.position.z - o.z)), turn = Math.atan2(Math.sin(face - c.yaw), Math.cos(face - c.yaw));
    c.yaw += clamp(turn, -6 * dt, 6 * dt);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.barred = false; c.anchor = [o.x, o.z]; c.anchorT = 0;
    const moving = c.speed > 0.4;
    if (wet && moving) this.h.anim(c, 'walk', c.speed);
    else this.h.anim(c, moving ? (c.speed > 2.8 ? 'run' : 'walk') : 'interact', moving ? c.speed : 0);
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw;
    c.ch.update(dt);
    if (W.out && !wet) this.leave(c, 10);
    return true;
  }

  private leave(c: Runner, rest: number) { this.wade = null; this.rest = rest; c.path = null; c.repath = 0; c.anim = ''; }

  private splash(c: Runner, n: number, k: number) {
    const S = this.ctx.services, at = { x: c.position.x, y: c.position.y + 0.1, z: c.position.z };
    S.fx?.burst('splash', at, { count: n, scale: 0.4 + k * 0.6 });
    S.audio?.play(k > 0.6 ? 'splash_big' : this.rnd() < 0.5 ? 'step_water' : 'splash', { at, volume: 0.4 + k * 0.4, pitch: 0.9 + this.rnd() * 0.2 });
  }
}
