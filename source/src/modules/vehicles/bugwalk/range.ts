import { characterOf, type Character } from '../drive/balance.ts';
import { Slide, type DriftOut } from '../drive/drift.ts';
import { approach, clamp, ease, mix, ramp, type DriveTune } from '../drive/tune.ts';

const DEG = Math.PI / 180;
const DEEPEST = 31 * DEG;
const FRONT = 4.6;

export class RangedSlide extends Slide {
  private road = 1; private power = 5.4;
  private clock = 0; private side = 0; private fresh = false;
  private downFor = 0; private locked = 0; private loose = 0; private quiet = 0; private caught = 0;
  private readonly extra = { x: 0, v: 0 };
  private boost = 0; private swing = 0; private deepened = false; private left = 0;

  sense(road: number, power: number) { this.road = road; this.power = power; }

  override reset() {
    super.reset();
    this.boost = this.clock = this.side = this.downFor = this.locked = this.quiet = this.caught = this.swing = this.left = 0;
    this.extra.x = this.extra.v = 0; this.deepened = this.fresh = false;
  }

  private lasts(k: Character) { return k.drive === 'front' ? Math.min(k.hold, FRONT) : k.hold; }

  override update(dt: number, t: DriveTune, steer: number, gas: number, handbrake: boolean, v: number, ok: boolean, analog = false) {
    const was = this.dir, leaving = this.leaving;
    if (this.deepened && leaving && this.left > 0.03 && ok && v > 5) this.amount = Math.max(this.amount, 0.02 + dt * 3.5);
    super.update(dt, t, steer, gas, handbrake, v, ok, analog);
    if (!this.dir || !t.sustain) return;
    if (this.dir !== was || (leaving && !this.leaving)) { this.clock = 0; this.fresh = true; }
    this.clock += dt;
    this.quiet = steer * this.dir > 0.1 ? 0 : this.quiet + dt;
    this.caught = approach(this.caught, steer * this.dir < -0.2 ? 1 : 0, dt * (steer * this.dir < -0.2 ? 12 : 3));
    if (!this.leaving && this.clock > this.lasts(characterOf(t.base))) this.leaving = true;
  }

  private carry(k: Character, v: number) {
    const drive = k.drive === 'rear' ? 0.3 : k.drive === 'all' ? 0.15 : 0;
    return clamp(drive + Math.max(0, this.power - 5.4) * 0.22, 0, 1.05) * ramp(v, 11, 15);
  }

  override steer(dt: number, t: DriveTune, v: number, grip: number, ask: number, pull: number, gas: number, handbrake: boolean, rate: number, pose = 0, actual = pose): DriftOut {
    if (!t.sustain) return super.steer(dt, t, v, grip, ask, pull, gas, handbrake, rate, pose, actual);
    const F = characterOf(t.base), d = this.dir, E = this.extra;
    const loose = ramp(1 - this.road, 0.03, 0.12);
    if (this.fresh) {
      this.fresh = false; this.downFor = this.locked = 0; this.loose = loose;
      if (this.side === d || Math.abs(actual) < 0.1) { E.x = E.v = 0; this.deepened = false; }
      this.side = d;
    }
    this.left = Math.abs(actual);
    this.downFor = handbrake ? this.downFor + dt : 0;
    const held = this.downFor > 0.4 && gas > 0.12;
    this.locked = approach(this.locked, held ? 1 : 0, dt * (held ? 6 : 4));
    this.loose = approach(this.loose, loose, dt * 3);

    const carry = gas > 0.12 ? this.carry(F, v) : 0;
    const o = super.steer(dt, t, v, grip, ask, pull, gas, handbrake, rate, pose - E.x, actual - E.x);
    this.boost = approach(this.boost, this.leaving ? 0 : 0.08 * carry, dt * 0.5);
    if (!this.leaving && gas > 0.12) o.push += carry * gas * mix(1, 0.4, ramp(this.clock, 1.5, 3)) - 1.7 * this.locked * ramp(v, 9, 13);

    const plain = Math.max(0, o.angle * d);
    const hold = this.lasts(F), fade = F.drive === 'front' && hold > 3 ? ramp(this.clock, hold - 0.9, hold) : 0;
    const more = (6.5 * this.locked + 4.5 * this.loose * (1 - 0.5 * this.locked)) * DEG * Math.min(1, plain / (12 * DEG));
    const want = this.leaving ? 0 : d * (Math.max(0, Math.min(DEEPEST - plain, more)) * (1 - ramp(this.quiet, 0.12, 0.4)) * (1 - this.caught) - 0.35 * plain * fade);
    return this.lay(o, dt, want, actual, mix(1.6, 1.3, ramp(v, 10, 14)));
  }

  private lay(o: DriftOut, dt: number, want: number, actual: number, top: number) {
    this.swing = 0;
    const E = this.extra;
    if (E.x === 0 && want === 0 && !this.deepened && this.boost === 0) return o;
    const was = E.x, prev = E.v, back = Math.abs(want) < Math.abs(was) || want * was < 0;
    const quick = this.caught > 0.3;
    ease(E, want, quick ? 16 : this.leaving ? 14 : 9, dt);
    const more = o.rate * this.boost, path = o.rate + more - o.close * o.share, body = o.rate + more + o.close * (1 - o.share);
    const cap = Math.max(top * 1.08, Math.abs(o.rate) + 0.1);
    let r = (E.x - was) / dt;
    const sg = Math.sign(r);
    const room = back ? (quick ? 0.6 : clamp(1 + body * sg, 0.25, 0.5)) : clamp(Math.min(cap + 0.12, 1.75) - body * sg, 0.14, 0.5);
    r = clamp(clamp(r, -room, room), prev - 8 * dt, prev + 8 * dt);
    E.x = was + r * dt; E.v = r;
    if (want === 0 && Math.abs(E.x) < 2e-3 && Math.abs(r) < 0.15) { r = -was / dt; E.x = E.v = 0; }
    this.swing = r + more; if (E.x !== 0) this.deepened = true;
    o.angle += E.x;
    let close = o.close + r;
    const most = Math.max(Math.abs(body), 0.95);
    if (this.leaving && !quick && close * actual < 0 && (path + close) * close > 0 && Math.abs(path + close) > most) close = Math.sign(close) * most - path;
    if (close === o.close && more === 0) return o;
    if (Math.abs(close) < 0.01) close = close < 0 ? -0.01 : 0.01;
    o.close = close; o.share = (o.rate - path) / close;
    return o;
  }

  override excess(body: number) { return super.excess(body - this.swing); }
}
