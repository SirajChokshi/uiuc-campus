
import { yawForward } from '../../../../core/geo.ts';
import { Bumper } from '../../../player/move-copsteer/free.ts';
import { clamp, dist } from '../../nav.ts';
import type { Unit } from '../../tactics/pacer.ts';
import { behind, lean, Maneuver, rel, run, type MoveEvents, type MoveRules, type Target, type Way } from './drive.ts';
import { TUNE } from './pressure.ts';

export class Hem<U extends Unit = Unit> extends Maneuver<U> {
  readonly kind: 'box' | 'pin';
  readonly mate: U | null;
  readonly still: boolean;
  caught = false;
  private fx = 0;
  private fz = -1;
  private bumper = new Bumper();
  private spot: [number, number] = [0, 0];
  private loose = 0;
  private push = 0;
  private jam = false;
  private wheel = 0;
  private bend = 0;
  private idle = 9;

  constructor(kind: 'box' | 'pin', u: U, mate: U | null, side: number, still: boolean, r: MoveRules, ev: MoveEvents) {
    super(u, side, r, ev); this.kind = kind; this.mate = mate; this.still = still;
  }
  override get units() { return this.mate ? [this.u, this.mate] : [this.u]; }
  override armed(u: U) { return !this.done && this.has(u) && this.phase === 'hold'; }

  landed() { if (this.live) { this.caught = true; this.go('hold'); } }
  escaped(q: Target) {
    if (this.caught || !this.live) return;
    this.miss(q.boosting || q.backing ? 'boost' : this.still || Math.hypot(q.vx, q.vz) < 4 ? 'away' : 'swerve');
  }

  private begin(q: Target, sp: number) {
    [this.fx, this.fz] = yawForward(q.yaw);
    this.spot = [q.x, q.z]; this.bumper.reset();
    this.answer.start(this.fx, this.fz, sp);
    this.go('warn'); this.ev.warn();
  }

  tick(dt: number, q: Target) {
    if (this.done) return;
    this.t += dt;
    const d = this.u.d, sp = Math.hypot(q.vx, q.vz), nose = d.hl + q.hl;
    if (this.phase === 'close') {
      if (this.still) { this.begin(q, sp); return; }
      [this.fx, this.fz] = yawForward(q.yaw);
      const [al, lat] = rel(d, q, this.fx, this.fz);
      if (this.t > 7 || sp < 5) { this.lapse('slow'); return; }
      if (al > nose + 1 && al < nose + 8 && Math.abs(lat) < 1.8) this.begin(q, sp);
      return;
    }
    if (this.phase === 'after') { if (this.t > 1) this.end(); return; }
    const [al, lat] = rel(d, q, this.fx, this.fz);
    if (this.caught) return;
    if (this.still) {
      this.push = q.boosting || q.backing ? this.push + dt : Math.max(0, this.push - dt);
      if (this.push > 0.7) { this.miss('boost'); return; }
      if (dist(q.x, q.z, this.spot[0], this.spot[1]) > 6 && sp > 4) { this.miss('away'); return; }
    } else {
      const how = this.answer.read(this.phase === 'hold' && q.backing ? { ...q, boosting: true } : q, sp, dt, this.r, true, 0.5);
      const lean = (q.steer ?? 0) * this.out;
      this.wheel = clamp(this.wheel + (lean > 0.5 && sp > 3 ? dt : -dt * 1.5), 0, 2);
      if (how === 'boost') { this.miss(how); return; }
      if (this.wheel > (this.r.wheel ?? 0.7) || (how === 'swerve' && this.wheel > 0.3)) { this.miss('swerve'); return; }
      this.idle = Math.abs(q.steer ?? 0) > 0.5 ? 0 : this.idle + dt;
      this.loose = Math.abs(lat) > d.hw + q.hw + 2.5 || al < 0 ? this.loose + dt : 0;
      if (this.loose > 0.6) { if (this.idle < 1.5) this.miss('swerve'); else this.lapse('slipped'); return; }
    }
    if (this.phase === 'warn') {
      if (this.t >= this.r.warn && (this.still || al - nose < 4 || this.t > this.r.warn + 1.5)) this.go(this.still ? 'hold' : 'strike');
      return;
    }
    if (this.phase === 'strike') {
      if (sp < 3.5) { this.phase = 'hold'; this.t = 0; }
      else if (this.t > 8) this.lapse('long');
      return;
    }
    if (this.t > this.r.warn + 6) this.lapse('nohold');
  }

  drive(u: U, dt: number, q: Target, w: Way) {
    if (!this.has(u)) return false;
    const d = u.d, r = this.r, sp = Math.hypot(q.vx, q.vz), lead = u === this.u;
    if (d.shoved) { if (this.phase !== 'after') return this.lapse('shoved'); this.end(); return false; }
    u.cutting = true; d.nimble = 1.8;
    if (this.phase === 'after') {
      const [ux, uz] = yawForward(d.yaw);
      if (d.speed >= 3 && this.blocked(u, dt, d.x + ux * 8, d.z + uz * 8, w, 10)) { this.end(); return false; }
      if (this.still || d.speed < 3) { d.halt(dt, 12); return true; }
      d.steerAt(dt, d.x + ux * 12, d.z + uz * 12, lead ? Math.max(sp + 4, d.speed) : sp * 0.5, 10, 12);
      return true;
    }
    if (this.still) {
      if (this.phase === 'close' || this.phase === 'warn') { d.halt(dt, 14); return true; }
      const gap = dist(d.x, d.z, q.x, q.z), k = Math.max(0, gap - d.hl - q.hw) / (gap || 1);
      if (gap > d.hl + q.hl + 1.5 && this.blocked(u, dt, d.x + (q.x - d.x) * k, d.z + (q.z - d.z) * k, { ...w, bodies: (o) => w.bodies(o).filter((b) => dist(d.x, d.z, b.x, b.z) < gap) })) {
        if (!this.mate) return this.lapse('blocked');
        d.halt(dt, 14); return true;
      }
      lean(d, dt, q, this.kind === 'pin' ? 5 : 4);
      return true;
    }
    if (lead && sp > 4 && (this.bend -= dt) <= 0) {
      this.bend = 0.2;
      const a = w.along?.(q.x, q.z, q.vx / sp, q.vz / sp);
      const [gx, gz] = a && (a[0] * q.vx + a[1] * q.vz) / sp > 0.85 ? a : [q.vx / sp, q.vz / sp];
      if (gx * this.fx + gz * this.fz > 0.8) [this.fx, this.fz] = [gx, gz];
    }
    const { fx, fz } = this, [al, lat] = rel(d, q, fx, fz), nose = d.hl + q.hl, abreast = d.hw + q.hw;
    const top = Math.max(r.top, sp + 8), look = clamp(6 + d.speed * 0.5, 7, 18);
    const [ux, uz] = yawForward(d.yaw);
    if (lead) {
      const front = al > nose - 0.5;
      if (this.phase === 'close' || this.phase === 'warn') {
        if (this.blocked(u, dt, d.x + ux * 8, d.z + uz * 8, w, 10)) return this.lapse('blocked');
        const A = nose + (this.phase === 'warn' ? 1.5 : 3), L = front ? 0 : this.side * (abreast + 1);
        let want = sp + clamp((A - al) * 1.8, -8, 15);
        if (!front) want = behind(d, q, al, lat, sp, want);
        else want = Math.max(want, sp - (this.phase === 'warn' ? 2.5 : 4));
        run(d, dt, q, fx, fz, L, Math.min(top, want), r.accel + 8, look);
        return true;
      }
      if (this.t < 0.05 || d.speed > 1) this.jam = this.blocked(u, dt, d.x + ux * 8, d.z + uz * 8, w) || (this.jam && d.speed < 2);
      const gap = al - nose;
      let want = this.phase === 'hold' ? Math.max(0, Math.min(sp + clamp((0.8 - gap) * 2, -3, 1.5), sp - 1.5))
        : front && Math.abs(lat) < abreast ? this.bumper.want(dt, sp, gap, TUNE.boxBrake) : sp + clamp((0.8 - gap) * 2, -3, 1.5);
      if (this.jam) want = 0;
      const off = clamp(-lat, -1, 1) * Math.min(1, Math.abs(lat) * 2) * (this.wheel > 0.2 ? 2.6 : 4.5) * dt;
      if (sp > 2 && Math.abs(lat) < abreast + 1.5) { d.x -= fz * off; d.z += fx * off; }
      run(d, dt, q, fx, fz, 0, want, 14, look, 0.25, 30);
      return true;
    }
    const A = -(nose + (this.phase === 'hold' ? 0.8 : 1.5));
    if (sp < 3) { lean(d, dt, q, this.phase === 'hold' ? 2.5 : 4); return true; }
    run(d, dt, q, fx, fz, 0, Math.min(top, behind(d, q, al, lat, sp, sp + clamp((A - al) * 1.8, -10, 14), 1)), r.accel + 6, Math.min(look, 9), 0.6);
    return true;
  }
}
