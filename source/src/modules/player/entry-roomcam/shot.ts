import { damp, Spring } from '../camrig/math.ts';
import { Crowd, type Other } from './crowd.ts';
import { clamp, gapAt, GOOD, IDEAL, N, ramp, SHORT, STEP, Survey, WIDE, worth, wrap, type Cast, type P3 } from './survey.ts';

const EVERY = 0.2, PATIENCE = 0.7, SETTLE = 3;
const GAIN = 2.5;
const FAR = 2.4;
const LEAD = 0.5, HELD = 0.7, TOE = 0.45;
const SLACK = 0.22;
const REST = 0.13, ANCHOR = 1.65, UNDER = 0.26;
const BOOM = [2.7, 3.3, 2];
const AHEAD = 1.1;
const BEHIND = 1.9;

export interface Surroundings {
  at: P3; yaw: number; pitch: number; zoom: number; half: number; tall?: number;
  ceiling: number;
  clear: Cast;
  sight: Cast;
  door: Cast;
  drawn: { at(x: number, z: number): number } | null;
}

export class RoomShot {
  w = 0;
  on = false;
  a = 0; len = 2; k = 0.15;
  full = 2.7;

  private survey = new Survey();
  private room: Surroundings | null = null;
  private foe: P3 = { x: 0, y: 0, z: 0 };
  private o: P3 = { x: 0, y: 0, z: 0 };
  private e: P3 = { x: 0, y: 0, z: 0 };
  private d: P3 = { x: 0, y: 0, z: 0 };
  private others: readonly Other[] = [];
  private target: Other | null = null;
  private crowd = new Crowd();
  private many = false;
  private fresh = false;
  private live = false;
  private free = 0;
  private extra = 0;
  private dodging = false;
  private known = false;
  private steered = false;
  private off = IDEAL;
  private rel = 0;
  private to = 0;
  private goal = 0;
  private sent = 0;
  private span = 1.2;
  private face = 0;
  private bend = 0;
  private wait = 0; private urge = 0; private held = 0; private lost = 0;
  private rise = NaN;
  private cap = 0;
  private taking = false;
  private mix = new Spring();
  private toe = new Spring();
  private nod = new Spring();
  private aimed = false; private nodded = false;

  get idle() { return !this.fresh && !this.known && this.w <= 0; }

  note(foe: P3, free: number, live: boolean, extra: number, dodging: boolean, others: readonly Other[], dt: number, target: Other | null = null) {
    if (this.fresh && dt > 0) this.reset();
    this.foe.x = foe.x; this.foe.y = foe.y; this.foe.z = foe.z;
    this.free = free; this.live = live; this.extra = extra; this.dodging = dodging; this.others = others; this.target = target; this.fresh = true;
  }

  steer(yaw: number, free: number, dodging: boolean) {
    if (!this.on || !this.known) return null;
    if (!this.live || this.steered) return 0;
    const err = wrap(this.face - yaw), calm = (dodging ? 0.6 : 1) * free;
    if (this.many) return clamp(err * 2, -1.3, 1.3) * calm;
    return clamp(err * 3, -2.2, 2.2) * calm * ramp(0.25, 0.5, this.span);
  }

  reset() {
    this.w = this.cap = 0; this.on = this.known = this.fresh = this.steered = this.aimed = this.nodded = false;
    this.mix.set(0); this.toe.set(0); this.nod.set(0); this.others = []; this.target = null; this.crowd.reset(); this.many = false;
  }

  update(dt: number, S: Surroundings, lens: P3, allow: boolean, snap: boolean) {
    const want = this.fresh && allow && (this.live || this.known);
    this.fresh = false; this.room = S;
    if (snap) this.reset();
    this.w = this.mix.to(want ? 1 : 0, want ? 0.3 : 0.7, dt);
    if (!want) {
      this.on = this.known = false;
      if (this.w < 0.01) this.reset();
      return;
    }
    const o = this.o, me = S.at;
    o.x = me.x; o.y = me.y + ANCHOR; o.z = me.z;
    const dx = this.foe.x - me.x, dz = this.foe.z - me.z;
    this.span = Math.hypot(dx, dz);
    if (this.span > 0.3 || !this.known) this.to = Math.atan2(-dx, -dz);
    const reach = Math.hypot(lens.x, lens.z), now = reach > 0.3 ? Math.atan2(lens.x, lens.z) : S.yaw;
    const roof = Math.max(0, S.ceiling - o.y - 0.3);
    const G = this.crowd;
    G.gather(me, this.others, this.target, dt);
    this.full = (BOOM[S.zoom] ?? BOOM[0]) + clamp(this.span - 1.4, 0, 3) * 0.3 * (1 - G.k) + clamp(this.extra, 0, 3) * 0.25 + G.k * (0.3 + 0.2 * Math.min(3, G.count - 1));
    const slope = clamp((0.3 + (S.pitch - REST) * 0.8) / 2.2, 0, Math.min(0.3, roof / this.full));

    const hands = this.free <= 0;
    this.wait -= dt; this.held -= dt;
    if (!this.known || (this.steered ? this.free > 0.3 : hands)) {
      if (!this.known) { this.sent = now; this.rise = NaN; this.len = Math.max(reach, 1.5); this.many = G.on; }
      this.steered = hands; this.known = true; this.urge = this.lost = 0; this.wait = EVERY; this.taking = false;
      this.anew(S, slope, now);
      this.bend = this.lean(this.goal, Math.max(this.survey.at(this.goal, false), 1.2));
    } else if (this.many !== G.on && this.live) {
      this.many = G.on; this.taking = false; this.urge = 0; this.wait = EVERY;
      this.off = wrap(this.goal - this.to); this.held = this.many ? 0 : 0.6;
      if (!this.many && !this.steered && Math.abs(this.off) > WIDE + 0.2) this.anew(S, slope, now);
    } else if (this.taking) {
      if (this.survey.work(S.clear, S.door, S.sight, 5)) { this.taking = false; if (this.live || this.steered) this.look(S, slope, now, false); }
    } else if (this.wait <= 0 && (this.live || this.steered)) {
      this.wait = EVERY;
      this.lost = Math.abs(wrap(this.sent - now)) > 0.6 && reach > 0.3 ? this.lost + EVERY : 0;
      if (this.lost > 1.2) { this.lost = 0; this.sent = now; this.anew(S, slope, now); }
      else if (!this.dodging || this.many) { this.begin(slope, S, now); this.taking = true; }
    }

    if (this.steered) this.goal = wrap(S.yaw + this.rel);
    else if (this.live && !this.many) {
      const err = wrap(this.to + this.off - this.goal);
      this.goal = wrap(this.goal + Math.sign(err) * Math.max(0, Math.abs(err) - SLACK));
    }
    const pace = this.many ? 1.6 : 2.8;
    this.sent = wrap(this.sent + clamp(wrap(this.goal - this.sent) * damp(this.many ? 4 : 6, dt), -pace * dt, pace * dt));

    const lim = this.steered ? HELD + 0.2 : LEAD, aim = clamp(wrap(this.sent - S.yaw), -lim, lim);
    let a = aim;
    const k = this.slopeFor(S, S.yaw + a, roof, dt);
    let len = this.survey.use(S.yaw + a, this.survey.inside(S.clear, S.door, o, S.yaw + a, this.full, k));
    if (len < SHORT + 0.15) {
      for (let i = 1; i <= 5 && len < 1.4; i++) for (const s of [1, -1]) {
        const b = aim + s * i * 0.2;
        if (Math.abs(b) > 1.1) continue;
        const r = this.survey.reach(S.clear, o, S.yaw + b, 1.6, k);
        if (r > len + 0.3) { len = r; a = b; }
      }
      if (len < 0.85) { this.on = false; this.held = 0; return; }
    }
    this.on = true;
    this.a = a; this.len = len; this.k = k;
    this.bend += (this.lean(this.goal, Math.max(this.survey.at(this.goal, false), 1.2)) - this.bend) * damp(4, dt);
    this.face = wrap(this.goal + this.bend);
    if (!this.many && !this.steered) {
      const off = wrap(this.goal - this.to), face = wrap(this.face - this.to);
      if (Math.abs(off) < BEHIND && Math.abs(face) > AHEAD) this.face = wrap(this.to + clamp(clamp(face, -AHEAD, AHEAD), off - 0.4, off + 0.4));
    }
  }

  private lean(t: number, len: number) { return clamp(this.between(Math.sin(t) * len, Math.cos(t) * len, t), -0.4, 0.4); }

  private between(lx: number, lz: number, t: number) {
    const fx = this.foe.x - this.o.x - lx, fz = this.foe.z - this.o.z - lz, G = this.crowd;
    const pair = clamp(wrap(Math.atan2(-fx, -fz) - t) * 0.5, -0.6, 0.6);
    return G.k > 0.01 ? pair + (clamp(G.between(lx, lz, t), -0.6, 0.6) - pair) * G.k : pair;
  }

  private slopeFor(S: Surroundings, t: number, roof: number, dt: number) {
    const len = clamp(this.len, 1.3, this.full);
    const close = 1 - ramp(1.2, 2.3, len), inline = Math.max(this.crowd.k, 1 - ramp(0.3, 0.6, gapAt(wrap(t - this.to), len, this.span)));
    let top = roof;
    if (S.drawn) {
      const sx = Math.sin(t), sz = Math.cos(t), far = Math.min(this.full, len + 0.4);
      for (let s = 0; s <= far; s += 0.4) top = Math.min(top, S.drawn.at(this.o.x + sx * s, this.o.z + sz * s) - this.o.y - UNDER);
    }
    const up = clamp(0.28 + 0.2 * Math.max(close, inline) + clamp((S.pitch - REST) * 0.8, -0.4, 0.2), 0, Math.max(0, top));
    this.rise = Number.isNaN(this.rise) ? up : this.rise + (up - this.rise) * damp(up < this.rise ? 10 : 2, dt);
    return clamp(this.rise / len, 0, 0.4);
  }

  private score(t: number, len: number, from: number, S: Surroundings) {
    const turn = Math.abs(wrap(t - from));
    let sc = this.many ? this.crowd.worth(t, len, S.half) - 3 * turn : worth(wrap(t - this.to), len, clamp(this.span, 0.8, 2.5)) - 1.5 * turn;
    if (this.steered) sc -= 3 * Math.abs(wrap(t - S.yaw));
    else sc -= 5 * Math.max(0, 1 - this.survey.low(from, t));
    return sc;
  }

  private blocked(S: Surroundings, t: number, len: number, k: number) {
    const e = this.e, f = this.foe, o = this.o, V = this.survey;
    const x = o.x + Math.sin(t) * len, y = o.y + len * k, z = o.z + Math.cos(t) * len;
    e.x = f.x; e.y = f.y + 1.15; e.z = f.z;
    let c = V.sees(S.sight, e, x, y, z) ? 0 : this.many ? 4 : 6;
    e.x = o.x; e.y = S.at.y + 1.15; e.z = o.z;
    if (!V.sees(S.sight, e, x, y, z)) c += 4;
    if (V.over(t, len)) c += 4;
    if (this.many) return c;
    const d = this.d, h = t + this.lean(t, len);
    e.x = (o.x + f.x) / 2; e.y = o.y - 0.2; e.z = (o.z + f.z) / 2;
    d.x = -Math.sin(h); d.y = 0; d.z = -Math.cos(h);
    return c + 1.5 * (1 - S.sight(e, d, 2.5) / 2.5);
  }

  private arc(now: number) { return !this.many && Math.abs(wrap(now - this.to)) > BEHIND - 0.3 ? 4 : FAR; }

  private allowed(S: Surroundings, t: number, now: number) {
    return this.steered ? Math.abs(wrap(t - S.yaw)) <= HELD : Math.abs(wrap(t - now)) <= this.arc(now);
  }

  private begin(k: number, S: Surroundings, now: number) {
    this.survey.begin(this.o, this.full, k, this.steered ? S.yaw : now, this.steered ? HELD : this.arc(now));
  }

  private anew(S: Surroundings, k: number, now: number) {
    this.begin(k, S, now); this.survey.work(S.clear, S.door, S.sight, N);
    this.look(S, k, now, true);
  }

  private look(S: Surroundings, k: number, now: number, first: boolean) {
    const V = this.survey, hand = wrap(now - this.to) >= 0 ? 1 : -1;
    const G = this.crowd, many = this.many;
    let cur = first ? (this.steered ? wrap(S.yaw + clamp(wrap(now - S.yaw), -0.4, 0.4)) : many ? now : wrap(this.to + hand * IDEAL)) : this.goal;
    if (first && !this.allowed(S, cur, now)) cur = now;
    const from = first ? now : this.goal, curLen = V.use(cur, V.at(cur));
    const hidden = this.blocked(S, cur, Math.max(curLen, 0.5), k);
    const curScore = this.score(cur, curLen, from, S) - hidden;
    const need = first ? 0.5 : many ? GAIN + 1 : GAIN;
    let best = cur, top = curScore + need;
    for (let i = 0; i < (many ? N : N + 2); i++) {
      const t = i < N ? wrap(i * STEP) : wrap(this.to + (i === N ? IDEAL : -IDEAL));
      if (!this.allowed(S, t, now)) continue;
      const len = V.use(t, V.at(t));
      if (len < SHORT) continue;
      let sc = this.score(t, len, from, S);
      if (!first && !many && wrap(t - this.to) * wrap(cur - this.to) < 0) sc -= 1.5;
      if (sc <= top) continue;
      sc -= this.blocked(S, t, len, k);
      if (sc > top) { top = sc; best = t; }
    }
    let pick = cur;
    if (first) { pick = best; this.held = SETTLE * 0.4; }
    else {
      const bad = curLen < SHORT + 0.1 || (many ? G.missing(cur, curLen, S.half)
        : hidden >= 6 || (!this.steered && Math.abs(wrap(cur - this.to)) > BEHIND) || gapAt(wrap(cur - this.to), Math.max(curLen, 0.5), this.span) < 0.38);
      this.urge = best !== cur ? this.urge + EVERY : 0;
      if (this.urge >= (bad ? EVERY * (many ? 2.9 : 1.9) : many ? PATIENCE + 0.4 : PATIENCE) && (this.held <= 0 || (bad && this.held < SETTLE - 1))) { pick = best; this.urge = 0; this.held = SETTLE; }
    }
    if (first || pick !== cur) { this.off = wrap(pick - this.to); this.goal = pick; this.rel = wrap(pick - S.yaw); }
  }

  boom(usual: number, len: number, dt: number) {
    this.cap = this.on ? Math.max(usual, this.full) : Math.max(usual, Math.min(this.cap, len + 0.05) - (1.2 + 2 * (1 - ramp(0, 0.3, this.w))) * dt);
    return this.cap;
  }

  aim(usual: number, lens: P3, dt: number) {
    const S = this.room!, len = Math.hypot(lens.x, lens.z);
    let goal = usual;
    if (this.known && len > 0.3) {
      const t = Math.atan2(lens.x, lens.z), me = wrap(t - S.yaw), edge = Math.atan(0.6 * Math.tan(S.half));
      goal = clamp(clamp(me + this.between(lens.x, lens.z, t), me - edge, me + edge), -TOE, TOE) * ramp(0.3, 0.8, len);
    }
    if (!this.aimed) { this.toe.set(usual); this.aimed = true; }
    return usual + (this.toe.to(usual + (goal - usual) * this.w, 0.35 + 0.3 * this.crowd.k, dt) - usual) * ramp(0, 0.3, this.w);
  }

  tilt(usual: number, lens: P3, toe: number, dt: number) {
    const S = this.room!;
    if (!this.nodded) { this.nod.set(usual); this.nodded = true; }
    const len = Math.hypot(lens.x, lens.z), tall = Math.tan(S.tall ?? 0.58), eye = ANCHOR + lens.y;
    const h = S.yaw + toe, fx = -Math.sin(h), fz = -Math.cos(h);
    const mine = Math.max(0.4, -lens.x * fx - lens.z * fz);
    const theirs = Math.max(0.4, (this.foe.x - this.o.x - lens.x) * fx + (this.foe.z - this.o.z - lens.z) * fz);
    const g = this.crowd.k, mid = (mine + Math.min(theirs, mine + 3)) / 2 * (1 - g) + mine * g, lift = clamp(this.foe.y - S.at.y, -1, 1) * 0.5 * (1 - g);
    const seat = Math.atan2(eye - 1.4 - lift, mid);
    let near = Math.min(mine, theirs);
    if (g > 0.01) near += (this.crowd.nearest(lens.x, lens.z, fx, fz, mine) - near) * g;
    const lo = Math.atan2(eye - 1.2, near) - Math.atan(0.65 * tall);
    const hi = Math.atan2(eye - 1.85, Math.max(mine, theirs)) + Math.atan(0.75 * tall);
    const want = S.pitch - REST + clamp(Math.max(lo, Math.min(seat, hi)), 0.03, 0.4);
    const goal = usual + (want - usual) * this.w * ramp(0.35, 0.8, len);
    return usual + (this.nod.to(goal, 0.3, dt) - usual) * ramp(0, 0.3, this.w);
  }

  fov(usual: number, len: number) { return usual + this.w * (2 + 3 * this.crowd.k + 4 * (1 - ramp(1.2, GOOD + 0.2, len))); }
}
