import type { Rest } from './arms.ts';

export class Glide {
  x = 0; to = 0;
  private from = 0; private t = 1; private dur = 1; private wait = 0;
  go(to: number, dur: number, wait = 0) { this.from = this.x; this.to = to; this.t = 0; this.dur = Math.max(dur, 0.05); this.wait = wait; }
  set(x = 0) { this.x = this.from = this.to = x; this.t = this.dur = 1; this.wait = 0; }
  get moving() { return this.t < 1; }
  step(dt: number) {
    if (this.t >= 1) return this.x;
    if (this.wait > 0) { this.wait -= dt; return this.x; }
    this.t = Math.min(1, this.t + dt / this.dur);
    const u = this.t;
    this.x = this.from + (this.to - this.from) * u * u * u * (10 + u * (6 * u - 15));
    return this.x;
  }
}

const LOW = 0.032;

export class Step {
  out = 0; ahead = 0; turn = 0; lift = 0;
  toOut = 0; toAhead = 0; toTurn = 0;
  private o = 0; private a = 0; private r = 0; private t = 1; private dur = 0.6; private wait = 0; private high = 0; private low = false;
  get moving() { return this.t < 1; }
  go(out: number, ahead: number, turn: number, dur: number, wait: number, high: number, low = false) {
    this.low = low;
    this.o = this.out; this.a = this.ahead; this.r = this.turn;
    this.toOut = out; this.toAhead = ahead; this.toTurn = turn;
    this.t = 0; this.dur = dur; this.wait = wait;
    this.high = low ? high : high * Math.min(1, 0.4 + Math.hypot(out - this.o, ahead - this.a) * 8);
  }
  clear() { this.set(0, 0, 0); }
  set(out: number, ahead: number, turn: number) { this.out = this.toOut = out; this.ahead = this.toAhead = ahead; this.turn = this.toTurn = turn; this.lift = 0; this.t = 1; this.wait = 0; }
  step(dt: number) {
    if (this.t >= 1) { this.lift = 0; return; }
    if (this.wait > 0) { this.wait -= dt; return; }
    const u = (this.t = Math.min(1, this.t + dt / this.dur));
    const edge = this.low ? 0.2 : 0.15;
    const v = Math.min(1, Math.max(0, (u - edge) / (1 - 2 * edge))), e = v * v * (3 - 2 * v);
    this.out = this.o + (this.toOut - this.o) * e; this.ahead = this.a + (this.toAhead - this.a) * e; this.turn = this.r + (this.toTurn - this.r) * e;
    const s = Math.sin(Math.PI * u), up = this.low ? 1 - (1 - Math.min(1, s / Math.sin(Math.PI * edge))) ** 2 : s;
    this.lift = this.t < 1 ? up * this.high : 0;
  }
}

export class Plan {
  readonly weight = new Glide();
  readonly lean = new Glide(); readonly turn = new Glide(); readonly slouch = new Glide();
  readonly heel = [new Glide(), new Glide()];
  readonly feet = [new Step(), new Step()];
  arms: Rest = 'hang';
  readonly held = new Glide();
  age = 0; lead = 1;
  offer: Map<Rest, number> = new Map();
  t = 0;
  lively = false;

  private r: number;
  private all: Glide[];
  private nextShift = 0; private nextArms = 0;
  private side = 1; private lastArms: Rest = 'hang'; private deck: Rest[] = [];
  private leaving = false;

  constructor(seed: number) {
    this.r = (Math.floor(Math.abs(seed) * 2 ** 30) % 2147483646) + 1;
    for (let i = 0; i < 4; i++) this.rand();
    this.side = this.rand() < 0.5 ? 1 : -1;
    this.all = [this.weight, this.lean, this.turn, this.slouch, ...this.heel, this.held];
  }
  rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }
  private span(a: number, b: number) { return a + (b - a) * this.rand(); }

  begin() {
    for (const g of this.all) g.set(0);
    for (const f of this.feet) f.clear();
    this.arms = 'hang'; this.leaving = false; this.age = 0;
    this.nextShift = this.span(0.4, 1.0);
    this.nextArms = this.span(1.8, 3.2);
  }

  update(dt: number, free: boolean, roomy: boolean, soon = Infinity, calm = Infinity) {
    this.t += dt;
    const left = Math.min(soon, calm);
    if (soon < 2.5) {
      this.nextShift = Math.max(this.nextShift, 1);
      if (soon < 1.5) {
        if (this.weight.to !== 0) { this.weight.go(0, 1.2); this.turn.go(0, 1.2); this.lean.go(0, 1.2); for (const h of this.heel) h.go(0, 0.8); }
        const [l, r] = this.feet, away = (F: Step) => Math.abs(F.toOut) + Math.abs(F.toAhead) + Math.abs(F.toTurn) > 0;
        if (!l.moving && !r.moving) { const h = this.lively ? LOW : 0.04; if (away(l)) l.go(0, 0, 0, 0.55, 0, h, this.lively); else if (away(r)) r.go(0, 0, 0, 0.55, 0, h, this.lively); }
      }
    }
    this.stand(dt, free, roomy, left);
    for (const g of this.all) g.step(dt);
    for (const f of this.feet) f.step(dt);
    if (this.arms !== 'hang') {
      this.age += dt;
      const len = this.offer.get(this.arms) ?? 0;
      if (!this.leaving && len > 0 && this.age > len - 0.6) this.drop(0.6);
      if (this.leaving && this.held.x <= 0) { this.arms = 'hang'; this.leaving = false; }
    }
  }

  hold(arms: Rest, side: number, secs = 5) {
    if (arms === 'hang') { this.drop(); return; }
    this.arms = arms; this.lead = side; this.age = 0; this.leaving = false; this.lastArms = arms;
    const len = this.offer.get(arms) ?? 0;
    this.held.go(1, len > 0 ? 0.5 : this.span(1.4, 1.7));
    this.nextArms = len > 0 ? len : secs;
  }
  forget() { this.arms = 'hang'; this.held.set(0); this.leaving = false; this.nextArms = this.span(2, 4); }
  drop(dur = 1.4) {
    if (this.arms === 'hang' || this.leaving) return;
    this.leaving = true; this.held.go(0, dur);
    this.nextArms = dur + this.span(3, 6);
  }

  shift(side: number, amount: number, roomy: boolean, step = this.rand() < (this.lively ? 1 : 0.45)) {
    const low = this.lively ? LOW : 0.045;
    const dur = this.span(1.3, 1.8);
    this.weight.go(side * amount, dur);
    this.slouch.go(this.span(0, 1), dur * 1.3, 0.15);
    this.lean.go(this.span(-0.015, 0.03), dur * 1.2, 0.1);
    this.turn.go(side * this.span(0.02, 0.09), dur * 1.3, 0.2);
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1, F = this.feet[s], loaded = side * sg > 0;
      this.heel[s].go(side * sg < 0 ? this.span(0.4, 0.9) * amount : 0, dur, 0.2);
      if (!roomy) continue;
      if (loaded && Math.hypot(F.toOut, F.toAhead) > 0.04) {
        F.go(0, 0, 0, this.lively ? 0.7 : 0.55, 0, this.lively ? low : 0.04, this.lively);
        this.weight.go(side * amount, dur, 0.4);
        this.heel[1 - s].go(this.heel[1 - s].to, dur, 0.6);
        step = false;
      } else if (side * sg < 0 && step) {
        const d2 = this.lively ? 0.75 : 0.6;
        if (this.rand() < 0.65) F.go(this.span(0.02, 0.05), this.span(0.07, 0.11), this.span(0.05, 0.15), d2, dur * 0.6, low, this.lively);
        else F.go(this.span(0.06, 0.09), this.span(0, 0.03), this.span(0.05, 0.12), d2, dur * 0.6, low, this.lively);
      }
    }
  }

  private stand(dt: number, free: boolean, roomy: boolean, left: number) {
    if ((this.nextShift -= dt) <= 0) {
      const even = Math.abs(this.weight.to) > 0.3 && this.rand() < 0.2;
      if (!even) this.side = -this.side;
      this.shift(even ? 0 : this.side, this.span(0.7, 1), roomy);
      this.nextShift = this.lively ? this.span(3.5, 9) : even ? this.span(2.5, 4) : this.span(4, 7);
    }
    if (this.arms !== 'hang') {
      if (this.leaving) return;
      const len = this.offer.get(this.arms) ?? 0;
      if (!free || left < 1.6) this.drop(Math.min(1.4, Math.max(0.5, left - 0.1)));
      else if (len <= 0 && (this.nextArms -= dt) <= 0) this.drop();
      return;
    }
    if (!free || (this.nextArms -= dt) > 0) return;
    if (!this.deck.length) this.deck = this.shuffle([...this.offer.keys()]);
    let next: Rest | undefined;
    for (let n = this.deck.length; n > 0 && !next; n--) {
      const c = this.deck.pop()!, len = this.offer.get(c);
      if (len === undefined) continue;
      if ((c === this.lastArms && this.offer.size > 1) || left < (len > 0 ? len : 4.5)) { this.deck.unshift(c); continue; }
      next = c;
    }
    if (!next) { this.nextArms = 1; return; }
    this.hold(next, this.side > 0 ? 1 : 0, this.span(4.5, 7));
  }

  private shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
}
