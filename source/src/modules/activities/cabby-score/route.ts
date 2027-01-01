import { clamp, clamp01 } from './moods.ts';

const JUMP = 30;

export class Track {
  private road: number;
  private quoted: number;
  private crow: number;
  private straight = false;
  private scale = 1;
  private span = 0;
  private left = 0;
  private best = 0;
  private started = false;
  private before = 0;
  driven = 0;
  away = 0;
  slack = 0;
  extra = 0;
  aside = false;
  private after = 0;
  private via?: { to: number; on: number };
  private live = false;
  private fresh = false;
  turns = false;

  constructor(road: number, crow: number) {
    this.road = this.quoted = Math.max(1, road);
    this.crow = Math.max(1, crow);
  }

  start(left: number, via?: { to: number; on: number }) {
    this.started = true;
    this.via = via;
    this.aside = false; this.after = 0; this.before = 0;
    this.road = this.quoted;
    const wind = clamp(this.road / this.crow, 1, 4);
    const near = (a: number, b: number) => Math.abs(a - b) < Math.max(18, b * 0.08);
    const fits = via && left > via.to * 0.8 - 18 && left < via.to * 2.5 + 60 && !near(left, this.crow) && !near(left, this.road);
    if (via && fits && (left < Math.min(this.crow, this.road) * 0.8 || near(left, via.to))) {
      this.aside = true;
      this.straight = near(left, via.to);
      this.scale = this.straight ? wind : 1;
      this.after = via.on * wind;
    } else {
      this.straight = near(left, this.crow) && this.road - left > Math.max(20, this.crow * 0.1);
      this.scale = this.straight ? clamp(this.road / Math.max(1, left), 1, 4) : 1;
    }
    if (!this.aside && !this.straight) this.road = Math.max(this.quoted, Math.min(left, this.quoted * 2));
    this.span = this.left = this.best = Math.max(1, left);
  }

  get raw() { return this.started ? this.left : this.road; }
  get remaining() {
    if (!this.started) return this.road;
    if (!this.live) return Math.max(0, this.road - this.driven);
    if (this.aside) return this.left * this.scale + this.after;
    if (!this.straight) return this.left;
    const planned = this.road + this.extra - this.driven, guess = this.left * this.scale;
    const trust = this.astray > this.margin ? 0 : 0.6;
    return Math.max(this.left, guess + (Math.max(this.left, planned) - guess) * trust);
  }
  get gone() {
    if (!this.started) return 0;
    if (!this.live) return clamp01(this.driven / this.road);
    if (this.aside) return clamp01(1 - this.remaining / Math.max(this.road, this.span * this.scale + this.after));
    if (this.straight) return clamp01(1 - this.remaining / (this.road + this.extra));
    return clamp01(this.before + (1 - this.before) * (1 - this.left / this.span));
  }
  get astray() { return Math.max(0, this.left - this.best); }
  get margin() {
    const wind = this.straight ? Math.max(0, this.road - this.crow) * 0.45 : 0;
    return (this.straight ? 80 + wind : 70) + Math.min(60, this.road * 0.08) + this.slack;
  }
  get excess() {
    if (!this.live) return 0;
    const left = this.straight && !this.aside ? this.left : this.remaining;
    return Math.max(0, this.driven + left - this.road * (this.straight ? 1.25 : 1.15) - 80 - this.slack);
  }

  rebase() { this.fresh = true; this.away = 0; }

  step(left: number, moved: number, dt: number) {
    if (!this.started) this.start(left);
    this.driven += moved;
    const jump = left - this.left;
    if (Math.abs(jump) > 0.01) this.live = true;
    if (this.fresh || Math.abs(jump) > JUMP + moved * 2 + dt * 20) {
      if (this.driven < 25 && !this.fresh) { this.start(left, this.via); return; }
      const done = this.gone;
      if (this.fresh || this.turns || this.aside || jump < 0) {
        this.fresh = false;
        if (this.aside) { this.aside = false; this.after = 0; }
        this.before = Math.min(0.95, done);
        this.span = this.left = this.best = Math.max(1, left);
        return;
      }
    }
    this.left = left;
    if (left < this.best) this.best = left;
    if (this.astray > this.margin) this.away += moved;
  }
}
