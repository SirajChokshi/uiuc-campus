import type { V3 } from '../../../core/physics.ts';
import { aimBase } from '../ncam/climb.ts';
import { CloseView, tiltFor, turnFor } from '../move-foot/closeview.ts';
import type { Clear } from './boom.ts';
import { Corner, heldLag, Tuck, trailedRoom } from '../move-cam/corner.ts';
import { clamp, damp, lerp, ramp, Spring } from './math.ts';

export interface OrbitLimits {
  need: number;
  tight: number;
  lean: number;
}

export const OUTDOORS: OrbitLimits = { need: 2.4, tight: 1.25, lean: 0.26 };

const PACE = 11, STEP = 0.3;
const AHEAD = 0.6, EARLY = 5;
const LAG = 0.3, RUSH = 14;
const DEEP = 1.5;
const GAP = 0.8;
const WIDEN = 22;
const SPOTS: readonly (readonly [number, number])[] = [[0.42, 0.48], [0.52, 0.6], [0.34, 0.56], [0.32, 0.74], [0.18, 0.86], [0.68, 0.42], [0.68, 0.15], [0, 0.85], [0.3, 0.3]];

export function boomDir<T extends V3>(o: T, yaw: number, pitch: number): T {
  const c = Math.cos(pitch);
  o.x = Math.sin(yaw) * c; o.y = Math.sin(pitch); o.z = Math.cos(yaw) * c;
  return o;
}

const vec = (): V3 => ({ x: 0, y: 0, z: 0 });
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function place(o: V3, yaw: number, side: number, up: number, back: number) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  o.x = c * side + s * back; o.y = up; o.z = c * back - s * side;
  return o;
}

const wantSide = (b: number) => 0.42 + 0.1 * (1 - ramp(0.1, 0.9, b));
const wantUp = (b: number) => 0.46 + 0.15 * (1 - ramp(0.1, 0.9, b));

export class Orbit {
  radius = 3;
  reach = 3;
  open = true;
  mix = 0;
  take = 0;
  readonly at = vec();
  lean = 0;
  soon = false;
  down = 0;
  widen = 0;

  vx = 0; vz = 0;
  fov = 56; aspect = 16 / 9;
  bs = 0; bu = 0; bb = 0;
  climb = 0;

  private close = new CloseView();

  readonly tuck = new Tuck();
  readonly corner = new Corner();
  private side = new Spring();
  private lift = new Spring();
  private back = new Spring();
  private rise = new Spring();
  private nod = new Spring();
  private turnTo = new Spring();
  private wide = new Spring();
  private spotS = 0.45; private spotU = 0.5;
  private gs = 0.45; private gu = 0.5; private gb = 0; private best = -Infinity;
  private found = 3;
  private shown = 1;
  private hand = 1;
  private since = 1;
  private boxed = 0;
  private clearRun = true;
  private chosen = false;
  private d = vec();
  private o = vec();
  private p = vec();

  private lastYaw = 0;
  private rate = 0;
  private pull = 0;
  private wait = 0;
  private lag = 0;
  private lagV = 0;
  private forecast = Infinity;
  private coming = Infinity;
  private comingYaw = 0;
  private scouted = 1;
  private scoutRate = 0;
  private s = 0; private u = 0; private b = 0;
  private settling = false;
  private swapFor = 0;
  private fresh = false;
  private looked = { x: 0, y: 0, z: 0, yaw: 0 };

  reset() {
    this.mix = this.down = this.lean = this.boxed = this.widen = 0;
    this.open = this.clearRun = true; this.chosen = this.settling = false; this.take = 0; this.fresh = false; this.since = this.shown = this.scouted = 1; this.hand = 1; this.found = 3;
    this.rate = this.pull = this.wait = this.lag = this.lagV = this.swapFor = this.scoutRate = 0;
    this.forecast = this.coming = Infinity; this.corner.reset(); this.tuck.reset();
    this.rise.set(0); this.nod.set(0); this.turnTo.set(0); this.wide.set(0);
  }

  get bent() { return this.mix > 0; }

  adopt(radius: number, yaw = 0) {
    this.reset(); this.radius = this.reach = radius; this.lastYaw = yaw; this.clearRun = false; this.fresh = true;
  }

  private share(from: V3, off: V3, clear: Clear) {
    const l = Math.hypot(off.x, off.y, off.z);
    if (l < 1e-4) return 1;
    this.d.x = off.x / l; this.d.y = off.y / l; this.d.z = off.z / l;
    return Math.min(1, clear(from, this.d, l) / l);
  }

  private gap(s: number, u: number, b: number) { return Math.hypot(s - this.bs, u - this.bu - 0.07, b - this.bb); }

  private leanFor(s: number, u: number, b: number, most: number) {
    const a = s - this.bs, f = Math.max(0, b - this.bb), press = 1 - ramp(0.12, 0.85, f);
    const lean = clamp(Math.atan2(a, f + 4) * 0.6 + Math.sign(a) * Math.min(most, Math.abs(a) * (u < 0.4 ? 0.4 : 0.34)) * press, -most, most);
    return turnFor(lean, a, u - this.bu, f, most, Math.tan(((this.fov + this.widen) * Math.PI) / 360), this.aspect);
  }

  private downFor(s: number, u: number, b: number, lean: number, widen: number, pitch: number) {
    const a = s - this.bs, f0 = b - this.bb, half = Math.tan(((this.fov + widen) * Math.PI) / 360);
    const f = Math.max(0.06, f0 * Math.cos(lean) + a * Math.sin(lean)), up = u - this.bu;
    const at = (y: number, k: number) => Math.atan2(up - y, f) - Math.atan(k * half);
    const look = clamp((pitch - 0.13) * 0.5, -0.2, 0.3);
    let want = Math.min(Math.min(at(-0.2, 0.6), at(0.12, 0.1)) + look, 0.62 + Math.max(0, look));
    want = Math.max(want, Math.min(0.85, at(-0.41, 0.92)));
    return tiltFor(want, this.gs - this.bs, up, f, half, pitch);
  }

  private widenFor(b: number) { return WIDEN * (1 - ramp(0.2, 1.6, b - this.bb)); }

  private score(s: number, u: number, b: number) {
    const l = this.gap(s, u, b);
    const deep = Math.max(0.05, b - this.bb + Math.abs(s) * 0.2), down = Math.max(0.13, Math.atan2(u + 0.3, deep) - 0.55);
    let sc = Math.min(l, 1.0) * 1.3 + b * 1.6 + 3 * ramp(0.6, GAP + 0.05, l) - 1
      - Math.abs(Math.abs(s) - wantSide(b)) * 2.2 - Math.abs(u - wantUp(b)) * 2.4 - down * 1.0 - (s === 0 ? 0.4 : 0) - Math.max(0, 0.42 - u) * 3;
    if (this.chosen) sc -= this.spotS === s && this.spotU === u ? 0 : 0.35 + Math.hypot(s - this.spotS, u - this.spotU) * 0.5 + (s * this.spotS < 0 ? 1.1 : 0);
    else if (s * this.hand < 0) sc -= 0.35;
    return sc;
  }

  private most(s: number, u: number, b: number) {
    if (this.bb > 0.02) return Infinity;
    return this.score(s, u, b) + (b > 0.1 ? 0.6 : 0);
  }

  private try(root: V3, yaw: number, s: number, u: number, seek: Clear, sees: Clear) {
    if (this.most(s, u, DEEP) <= this.best) return;
    const o = place(this.o, yaw, s, u, 0), p = this.p;
    if (this.share(root, o, seek) < 0.99) return;
    p.x = root.x + o.x; p.y = root.y + o.y; p.z = root.z + o.z;
    let b = seek(p, boomDir(this.d, yaw, 0), DEEP);
    if (this.most(s, u, b) <= this.best) return;
    if (b > 0.02) {
      b = Math.max(0, b - 0.01);
      if (this.share(root, place(o, yaw, s, u, b), seek) < 0.995) {
        let lo = 0, hi = b;
        for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (this.share(root, place(o, yaw, s, u, m), seek) >= 0.995) lo = m; else hi = m; }
        b = lo;
      }
      place(o, yaw, s, u, b);
    }
    const l = this.gap(s, u, b);
    let sc = this.score(s, u, b);
    if (sc <= this.best) return;
    p.x = root.x + o.x; p.y = root.y + o.y; p.z = root.z + o.z;
    let cramped = 0;
    for (let i = -1; i <= 1; i += 2) {
      cramped += 1 - ramp(0.1, 0.45, seek(p, boomDir(this.d, yaw + (i * Math.PI) / 2, 0), 0.45));
      if (sc - cramped * 0.9 <= this.best) return;
    }
    cramped += 1 - ramp(0.2, 0.8, seek(p, boomDir(this.d, yaw + Math.PI, 0), 0.8));
    sc -= cramped * 0.9;
    if (sc <= this.best) return;
    p.x = root.x; p.y = root.y - 0.45; p.z = root.z;
    o.y += 0.45;
    if (this.share(p, o, sees) < 0.97) sc -= 1;
    if (sc <= this.best) return;
    this.best = sc; this.gs = s; this.gu = u; this.gb = b; this.found = l;
  }

  private choose(root: V3, yaw: number, seek: Clear, sees: Clear, gap: number) {
    this.best = -Infinity; this.found = 0;
    const held = this.chosen && this.mix > 0.2 && this.spotS !== 0 && Math.abs(this.rate) < 4;
    if (this.chosen) this.try(root, yaw, this.spotS, this.spotU, seek, sees);
    const kept = this.best > -Infinity && this.found > 0.64, ks = this.gs, ku = this.gu, kb = this.gb, kl = this.found;
    const first = this.chosen && this.spotS ? Math.sign(this.spotS) : this.hand;
    for (const [s, u] of SPOTS) if (s * first !== this.spotS || u !== this.spotU || !this.chosen) this.try(root, yaw, s * first, u, seek, sees);
    for (const [s, u] of SPOTS) if (s) this.try(root, yaw, -s * first, u, seek, sees);
    this.close.on = false;
    if (this.best === -Infinity) { this.chosen = false; return; }
    if (held && kept && this.gs * ks < 0) {
      this.swapFor += gap;
      if (this.swapFor < 0.25) { this.gs = ks; this.gu = ku; this.gb = kb; this.found = kl; this.spread(root, yaw, seek); return; }
    }
    this.swapFor = 0;
    this.chosen = true; this.spotS = this.gs; this.spotU = this.gu;
    this.spread(root, yaw, seek);
    if (this.gs) this.hand = Math.sign(this.gs);
    if (this.mix === 0) { this.side.set(this.gs); this.lift.set(this.gu); this.back.set(this.gb); }
  }

  private spread(root: V3, yaw: number, seek: Clear) {
    const C = this.close;
    if (C.spread(root, yaw, this.gs, this.gu, this.gb, this.bs, this.bb, DEEP, seek, this.mix > 0.2 ? this.side.x : 0)) { this.gs = C.s; this.gu = C.u; this.gb = C.b; }
  }

  private foresee(root: V3, yaw: number, pitch: number, want: number, probe: Clear) {
    const speed = Math.hypot(this.vx, this.vz), turning = Math.abs(this.rate) > 0.3, moving = speed > 0.8;
    this.coming = Infinity; this.comingYaw = 0;
    if (!turning && !moving) return Infinity;
    const spin = turning ? Math.abs(this.rate) : 0, rate = Math.min(PACE * 0.85, EARLY + Math.max(0, spin - 3) * 1.6);
    let goal = Infinity, stride = 0;
    const wx = moving ? this.vx / speed : 0, wz = moving ? this.vz / speed : 0, p = this.p;
    if (moving) { this.d.x = wx; this.d.y = 0; this.d.z = wz; stride = probe(root, this.d, Math.min(3.5, speed * AHEAD)); }
    if (!turning && stride < 0.2) return Infinity;
    const span = turning ? Math.min(AHEAD, 1.7 / spin) : AHEAD, n = turning ? Math.round(clamp((spin * span) / 0.22, 4, 7)) : Math.round(clamp(stride / 0.8, 3, 5));
    for (let k = 1; k <= n; k++) {
      const t = (span * k) / n, early = rate * t;
      if (!turning && speed * ((span * (k - 1)) / n) >= stride) break;
      const m = Math.min(stride, speed * t), turn = turning ? this.rate * t : 0;
      p.x = root.x + wx * m; p.y = root.y; p.z = root.z + wz * m;
      const f = probe(p, boomDir(this.d, yaw + turn, pitch), want);
      if (f < want - 1e-3) {
        goal = Math.min(goal, f + (turning ? early + Math.max(0, t - 0.3) * 3 : 3 * t));
        if (t < 0.35 && f + t * 2 < this.coming) { this.coming = f + t * 2; this.comingYaw = clamp(turn, -0.8, 0.8) * ramp(0.35, 0.1, t); }
      }
    }
    return goal >= want ? Infinity : goal;
  }

  private cushion(root: V3, yaw: number, pitch: number, want: number, free: number, turn: number, dt: number, probe: Clear) {
    const need = this.radius - RUSH * dt, held = this.lag - turn;
    const straight = probe(root, boomDir(this.d, yaw, pitch), want);
    const along = (a: number, l: number) => Math.min(l, trailedRoom(free, straight, probe(root, boomDir(this.d, yaw + a, pitch), want), want));
    let lag = this.lag;
    if (lag !== 0) {
      const sg = Math.sign(lag), v = Math.min(this.lagV + 25 * dt, 5, Math.abs(lag) * 12 + 0.3);
      this.lagV = v;
      lag = Math.abs(lag) <= v * dt ? 0 : lag - sg * v * dt;
      if (turn * this.lag > 0) lag = heldLag(held, lag, this.lag, dt);
    }
    const here = lag === 0 ? free : Math.min(want, along(lag, want));
    let got = here;
    if (here < need - 1e-3 && Math.abs(held) > 1e-4) {
      const far = clamp(held, -LAG, LAG), there = along(far, Math.min(want, need + 0.01));
      if (Math.abs(far) > Math.abs(lag) + 1e-4 && there > here + 0.05) {
        if (there < need) lag = far;
        else {
          let lo = 0, hi = 1;
          for (let n = 0; n < 5; n++) { const m = (lo + hi) / 2; if (along(lerp(lag, far, m), need) >= need) hi = m; else lo = m; }
          lag = lerp(lag, far, hi);
        }
        got = Math.max(here, Math.min(want, along(lag, want)));
      }
    }
    this.lag = lag;
    if (lag === 0) this.lagV = 0;
    return got;
  }

  private confine(root: V3, yaw: number, hard: Clear) {
    const s = this.s, u = this.u, b = this.b, o = this.o;
    const fits = (a: number, c: number, e: number) => this.share(root, place(o, yaw, a, c, e), hard);
    const k = fits(s, u, b);
    if (k >= 0.999) return false;
    const cost = (a: number, c: number, e: number) => Math.hypot(a - s, (c - u) * 2, e - b);
    let bs = s * k, bu = u * k, bb = b * k, best = cost(bs, bu, bb);
    for (let way = 0; way < 3; way++) {
      const s2 = way === 1 ? s : 0, b2 = way === 0 ? b : 0;
      if (cost(s2, u, b2) < 1e-3 || fits(s2, u, b2) < 0.999) continue;
      let lo = 0, hi = 1;
      for (let n = 0; n < 5; n++) { const m = (lo + hi) / 2; if (fits(lerp(s2, s, m), u, lerp(b2, b, m)) >= 0.999) lo = m; else hi = m; }
      const a = lerp(s2, s, lo), e = lerp(b2, b, lo), c = cost(a, u, e);
      if (c < best) { best = c; bs = a; bu = u; bb = e; }
      if (way === 1 && best < 0.15) break;
    }
    this.s = bs; this.u = bu; this.b = bb;
    return true;
  }

  update(dt: number, root: V3, shift: number, yaw: number, pitch: number, want: number, free: number, spin: number,
    seek: Clear, sees: Clear, hard: Clear, L: OrbitLimits, snap: boolean, probe: Clear = hard) {
    if (snap) { this.reset(); this.down = pitch; }
    const fresh = snap || this.fresh; this.fresh = false;
    const turn = fresh ? 0 : clamp(wrap(yaw - this.lastYaw), -1.5, 1.5);
    this.lastYaw = yaw;
    if (!snap && dt > 0) {
      const r = clamp(Math.abs(turn / dt) > Math.abs(spin) ? turn / dt : spin, -10, 10);
      this.rate += (r - this.rate) * damp(Math.abs(r) > Math.abs(this.rate) && r * this.rate >= 0 ? 60 : 12, dt);
    }
    const lim = Math.min(STEP, PACE * dt), r = this.radius, o = this.o, p = this.p;
    this.tuck.update(root, shift, yaw, pitch, want, free, dt, snap, this.forecast); shift = this.tuck.shift; free = this.tuck.free;
    const need = Math.min(L.need, Math.max(1.3, want - 0.3)), tight = Math.min(L.tight, need - 0.5);

    if (!snap && dt > 0) {
      if (this.lag !== 0 || (Math.abs(turn) > 1e-4 && r - free > RUSH * dt)) {
        free = this.cushion(root, yaw, pitch, want, free, turn, dt, probe);
      }
      this.scouted += dt;
      if (this.scouted > 0.03 || Math.abs(this.rate - this.scoutRate) > 0.8) {
        this.scouted = 0; this.scoutRate = this.rate;
        this.forecast = this.foresee(root, yaw, pitch, want, probe);
      }
    }
    const h = yaw + this.lag;
    const soon = Math.min(free, want, this.coming);
    this.soon = soon < need;

    const goal = Math.max(0, Math.min(want, free, this.forecast));
    if (snap) { this.radius = goal; this.wait = 0; }
    else if (goal < r - 0.004) {
      this.wait = 0;
      const asks = Math.min(PACE, (r - goal) * 13 + 1.5);
      this.pull = Math.min(asks, this.pull + (70 + 40 * Math.max(0, Math.abs(this.rate) - 3)) * dt);
      this.radius = Math.max(goal, r - Math.min(lim, this.pull * dt));
    } else {
      this.pull = 0;
      if (free >= want - 1e-6 && this.clearRun) this.radius = goal;
      else if (goal <= r + 0.03) { this.wait = 0; this.radius = Math.min(goal, r + 0.3 * dt); }
      else if (goal > r) {
        const away = ramp(1, 3.5, -(this.vx * Math.sin(yaw) + this.vz * Math.cos(yaw)));
        this.wait += dt * (1 + 2 * away);
        const go = ramp(0.12, 0.4, this.wait);
        this.radius = Math.min(goal, r + Math.min(7 * dt, (goal - r) * damp((r < need ? 5.5 : 3.5) * go, dt) + 0.5 * go * dt));
      }
    }
    this.clearRun = this.radius >= want - 1e-6;
    const forced = Math.min(this.radius, free);

    let aim = 1 - ramp(tight, need, forced);
    this.since += dt;
    if (aim > 0 || soon < need || !this.open) {
      const seen = this.looked, still = this.chosen && this.open && this.boxed === 0 && this.swapFor === 0 && this.vx * this.vx + this.vz * this.vz < 0.01
        && Math.abs(root.x - seen.x) + Math.abs(root.y - seen.y) + Math.abs(root.z - seen.z) < 0.03 && Math.abs(wrap(yaw - seen.yaw)) < 0.01;
      if (snap || this.since >= (still ? 0.5 : 0.1) || (this.rate * this.rate > 4 && this.since >= 0.05)) {
        seen.x = root.x; seen.y = root.y; seen.z = root.z; seen.yaw = yaw;
        const gap = snap ? 1 : Math.min(this.since, 0.15);
        this.since = 0;
        if (shift && this.mix === 0) this.hand = Math.sign(shift);
        this.choose(root, soon < free && aim < 0.5 ? yaw + this.comingYaw : yaw, seek, sees, gap);
        const fits = Math.max(this.found, free);
        if (this.open ? fits < 0.52 : fits > 0.8) {
          this.boxed += gap;
          if (this.boxed > 0.35) { this.open = !this.open; this.boxed = 0; }
        } else this.boxed = 0;
      }
    } else { this.boxed = 0; this.since = 1; if (this.mix === 0) this.chosen = false; }

    if (soon < forced) aim = Math.max(aim, 0.6 * (1 - ramp(tight, need, soon)));
    if (!this.chosen) aim = 0;
    let w = snap ? this.rise.set(aim) : this.rise.to(aim, aim > this.mix ? 0.08 : 0.22, dt, aim > this.mix ? 9 : 6);
    if (aim === 0 && w < 0.004) w = this.rise.set(0);
    if (!snap && this.chosen) {
      const least = 1 - ramp(0.5, 1.1, free);
      if (least > w) { w = Math.min(least, Math.max(w, this.mix + dt * 14 + (free < 0.6 ? 0.15 : 0))); if (w > this.rise.x) this.rise.x = w; }
    }
    this.mix = w = clamp(w, 0, 1);
    this.shown = snap ? +this.open : clamp(this.shown + (this.open ? 4 : -5) * dt, 0, 1);

    const c = Math.cos(pitch), sn = Math.sin(pitch);
    const s0 = shift, u0 = sn * this.radius, b0 = c * this.radius;
    let s = s0, u = u0, b = b0, tall = u0;
    const busy = w > 0 || this.shown < 1 || this.radius > free + 1e-3 || this.lag !== 0;
    if (busy) {
      let cb = 0, cs = 0, cu = 0;
      if (w > 0) {
        const deepNow = this.back.x;
        const back = Math.hypot(this.gs - this.bs, deepNow - this.bb);
        const across = Math.hypot(this.side.x - this.bs, deepNow - this.bb);
        const arc = this.bu + 0.07 + Math.sqrt(Math.max(0, 0.72 * 0.72 - across * across));
        const lift = Math.max(this.gu >= 0.45 && !this.close.on ? Math.max(this.gu, Math.min(0.72, this.bu + 0.07 + Math.sqrt(Math.max(0, 0.78 * 0.78 - back * back)))) : this.gu,
          Math.abs(this.side.x - this.gs) > 0.05 && this.mix > 0.5 ? Math.min(0.85, arc) : 0);
        tall = lift > this.gu && this.share(root, place(o, h, this.gs, lift, 0), seek) < 0.99 ? this.gu : lift;
        cs = snap ? this.side.set(this.gs) : this.side.to(this.gs, 0.3, dt, 3);
        cu = snap ? this.lift.set(tall) : this.lift.to(tall, 0.22, dt, 3);
        s = lerp(s0, cs, w) * this.shown; u = lerp(u0, cu, w) * this.shown;
        let fit = this.share(root, place(o, h, s, u, 0), hard);
        if (fit < 0.999) { s *= fit; u *= fit; } else fit = 1;
        p.x = root.x + o.x * fit; p.y = root.y + o.y * fit; p.z = root.z + o.z * fit;
        boomDir(this.d, h, 0);
        const close = seek(p, this.d, DEEP);
        const away = Math.max(0, -(this.vx * Math.sin(h) + this.vz * Math.cos(h)));
        if (!snap && this.back.x < close) this.back.x = Math.min(close, this.back.x + away * dt);
        cb = snap ? this.back.set(close) : this.back.to(close, close < this.back.x ? 0.1 : 0.25, dt, 10);
        b = lerp(Math.min(b0, Math.max(cb, (free + 0.1) * c)), cb, w) * this.shown;
      } else {
        s *= this.shown; u *= this.shown;
        const fit = this.share(root, place(o, h, s, 0, 0), hard);
        s *= fit;
        p.x = root.x + o.x * fit; p.y = root.y; p.z = root.z + o.z * fit;
        const stop = this.radius > free + 1e-3 || this.lag !== 0 ? Math.min(this.radius, hard(p, boomDir(this.d, h, pitch), this.radius)) : this.radius;
        u = sn * stop * this.shown; b = c * stop * this.shown;
      }
    }

    const was = this.at;
    const ps = this.s - this.corner.slip, pu = this.u, pb = this.b;
    if (fresh || (!busy && !this.settling)) { this.s = s; this.u = u; this.b = b; }
    else {
      const k = damp(18, dt), kin = damp(30, dt);
      let ds = (s - ps) * k, du = (u - pu) * (u > pu ? damp(28, dt) : k), db = (b - pb) * (b < pb ? damp(40, dt) : kin);
      const l = Math.hypot(ds, du, db), cap = Math.max(1e-9, Math.min(0.3, 13 * dt));
      if (l > cap) { ds *= cap / l; du *= cap / l; db *= cap / l; }
      this.s = ps + ds; this.u += du; this.b += db;
    }
    if (!fresh && this.open && (busy || this.settling || this.corner.slip !== 0)) { this.corner.round(root, h, this.s, this.u, this.b, pb, this.vx, this.vz, dt, hard); this.s = this.corner.s; this.b = this.corner.b; }
    else this.corner.reset();
    if (busy || this.settling) {
      this.confine(root, h, hard);
      if (!fresh && this.open && w > 0) {
        const flat = Math.hypot(this.s - this.bs, this.b - this.bb), clear = 0.68;
        if (flat < clear) {
          const up2 = Math.min(Math.max(u, 0.75), this.bu + 0.07 + Math.sqrt(clear * clear - flat * flat));
          if (up2 > this.u && this.share(root, place(o, h, this.s, up2, this.b), hard) >= 0.999) this.u = up2;
        else if (this.gap(this.s, this.u, this.b) < 0.64 && this.gap(s, u, b) > this.gap(this.s, this.u, this.b)) { this.s = s; this.u = u; this.b = b; this.confine(root, h, hard); }
        }
      }
    }
    this.settling = Math.hypot(s - this.s, u - this.u, b - this.b) > 2e-3;
    place(was, h, this.s, this.u, this.b);
    this.reach = Math.hypot(was.x, was.y, was.z);

    const on = this.open && w > 0 ? 1 : 0;
    const lead = snap || !on ? 0 : clamp(this.pull / 8, 0, 0.6);
    const fb = lerp(this.b, Math.max(0, Math.min(this.b, Math.min(this.forecast, this.coming + 0.3) * c, b)), lead * 0.7);
    const fu = lerp(this.u, Math.max(this.u, tall), lead * 0.6);
    const wideGoal = this.widenFor(Math.min(this.b, b, fb + 0.1) - (lead > 0 ? 0.3 * lead : 0)) * ramp(0, 0.6, w) * on;
    this.widen = snap ? this.wide.set(wideGoal) : this.wide.to(wideGoal, wideGoal > this.wide.x ? 0.08 : 0.28, dt);
    const ls = this.s - s0 * (1 - w);
    const leanGoal = on * this.leanFor(ls + this.bs * (1 - w), fu, fb, L.lean) * ramp(0, 0.4, w);
    this.lean = snap ? this.turnTo.set(leanGoal) : this.turnTo.to(leanGoal, Math.abs(leanGoal) > Math.abs(this.turnTo.x) ? 0.1 : 0.2, dt, 2.5);
    const lc = Math.cos(this.lag), ln = Math.sin(this.lag), vs = this.s * lc + this.b * ln, vb = this.b * lc - this.s * ln;
    const base = this.open ? aimBase(pitch, this.climb, w) : pitch;
    const now = on ? this.downFor(vs, this.u, vb, this.lean, this.widen, base) - base : 0;
    let nodGoal = on ? Math.max(now, this.downFor(vs, fu, Math.min(vb, fb), this.lean, this.widen, base) - base) : 0;
    nodGoal *= ramp(0, 0.3, w);
    const behind = Math.max(0, nodGoal - 0.06 - this.nod.x);
    let nod = snap ? this.nod.set(nodGoal) : this.nod.to(nodGoal, nodGoal > this.nod.x ? 0.1 / (1 + behind * 5) : 0.16, dt, 3 + behind * 9);
    if (!snap && on && w > 0.5) {
      const floor = Math.min(nodGoal, now - 0.04);
      if (floor > nod) nod = this.nod.x = floor;
    }
    if (!on && nod < 1e-3) nod = this.nod.set(0);
    if (!on && Math.abs(this.lean) < 1e-3) this.lean = this.turnTo.set(0);
    if (!on && this.widen < 0.02) this.widen = this.wide.set(0);
    this.down = base + nod;
    const take = !this.open ? 1 : Math.max(ramp(0, 0.35, w), ramp(0, 0.05, nod + Math.abs(this.lean)), ramp(0, 0.08, Math.abs(this.lag)));
    this.take = snap ? take : this.take + clamp(take - this.take, -5 * dt, 20 * dt);
    return this.reach;
  }
}