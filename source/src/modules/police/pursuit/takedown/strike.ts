
import { yawForward } from '../../../../core/geo.ts';
import { overlap } from '../../driver.ts';
import { clamp } from '../../nav.ts';
import type { Unit } from '../../tactics/pacer.ts';
import { behind, hand, Maneuver, rel, run, type MoveEvents, type MoveRules, type Target, type Way } from './drive.ts';

const OVER = 1.5;

export class Strike<U extends Unit = Unit> extends Maneuver<U> {
  readonly kind: 'pit' | 'ram';
  readonly swipe: boolean;
  lining = false;
  pending = false;
  private free = 0;
  private hit = false;
  private waited = 0;
  private span: number;

  constructor(kind: 'pit' | 'ram', u: U, side: number, r: MoveRules, ev: MoveEvents, swipe = false) {
    super(u, side, r, ev); this.kind = kind; this.swipe = swipe; this.span = r.warn;
  }
  private get flank() { return this.kind === 'pit' || this.swipe; }
  override armed(u: U) { return this.kind === 'pit' ? this.has(u) && (this.lining || this.live) : super.armed(u); }
  override get fuse() { return this.phase === 'warn' ? clamp(1 - this.t / this.span, 0, 1) : 0; }

  private slot(q: Target): [number, number] {
    const d = this.u.d, nose = d.hl + q.hl, abreast = d.hw + q.hw;
    if (this.kind === 'pit') return [OVER - nose, this.side * (abreast + 1.4)];
    if (this.swipe) return [0.3, this.side * (abreast + 1.3)];
    return [-(nose + 3.5), 0];
  }

  pitwarn(side: number, seconds: number) {
    if (this.done || this.kind !== 'pit' || this.phase !== 'close') return;
    this.side = side; this.span = seconds; this.lining = false; this.pending = true;
    this.go('warn'); this.ev.warn();
  }
  shaken(q: Target) {
    if (!this.live || this.kind !== 'pit') return;
    this.pending = false;
    const sp = Math.hypot(q.vx, q.vz), [fx, fz] = yawForward(q.yaw), [al, lat] = rel(this.u.d, q, fx, fz), [A, L] = this.slot(q);
    if (q.braking || sp < this.answer.pace - 3) this.miss('brake');
    else if (this.answer.turned(q) > 0.1 || Math.abs(q.steer ?? 0) > 0.3 || (Math.abs(al - A) < 2 && Math.abs(lat - L) < 1)) this.miss('swerve');
    else this.lapse('dropped');
  }

  landed() {
    this.pending = false;
    if (this.lining) { this.lining = false; this.lapse('touched'); return; }
    if (!this.live) return;
    this.hit = true; this.go('after');
  }

  tick(dt: number, q: Target) {
    if (this.done) return;
    this.t += dt;
    const d = this.u.d, sp = Math.hypot(q.vx, q.vz), [fx, fz] = yawForward(q.yaw), [al, lat] = rel(d, q, fx, fz);
    const [ux, uz] = yawForward(d.yaw), nose = d.hl + q.hl, abreast = d.hw + q.hw, [A, L] = this.slot(q), pit = this.kind === 'pit';
    switch (this.phase) {
      case 'close':
        if (this.t > 6) { this.lapse('slow'); return; }
        if (Math.hypot(al, lat) > 60 || al > 8) { this.lapse('lost'); return; }
        if (this.lining) {
          this.answer.start(fx, fz, sp);
          if ((this.waited += dt) > 1.2) this.lapse('noline');
          return;
        }
        const set = pit ? Math.abs(al - A) < 1.8 && lat * this.side > abreast + 1 && lat * this.side < abreast + 2.2 && ux * fx + uz * fz > 0.95 && Math.abs(d.speed - sp) < 4
          : Math.abs(al - A) < (this.swipe ? 1.5 : 3.5) && Math.abs(lat - L) < 1.8 && ux * fx + uz * fz > 0.9;
        if (sp > 8 && this.free <= 0 && set) {
          this.answer.start(fx, fz, sp);
          if (pit) this.lining = true;
          else { this.go('warn'); this.ev.warn(); }
        }
        return;
      case 'warn': case 'strike': {
        if (d.shoved) { this.lapse('shoved'); return; }
        if (!pit) {
          const how = this.answer.read(q, sp, dt, this.r, false);
          if (how) { this.miss(how); return; }
        }
        if (this.phase !== 'strike') {
          if (al < -(nose + 12)) this.miss('away');
          else if (this.t >= this.span) this.go('strike');
        } else if (this.t > 1.5) this.lapse('short');
        return;
      }
      case 'hold': return;
      case 'after': if (this.t > (this.hit ? 0.8 : 1.3)) this.end(); return;
      default: { const never: never = this.phase; return never; }
    }
  }

  drive(u: U, dt: number, q: Target, w: Way) {
    if (this.done || u !== this.u) return false;
    const d = u.d, r = this.r, sp = Math.hypot(q.vx, q.vz), [fx, fz] = yawForward(q.yaw), [al, lat] = rel(d, q, fx, fz);
    const abreast = d.hw + q.hw, top = Math.max(r.top, sp + 8), look = clamp(5 + d.speed * 0.4, 6, 14);
    const at = (a: number, l: number): [number, number] => [q.x + fx * a - fz * l, q.z + fz * a + fx * l];
    if (this.phase === 'after') {
      const [lx, lz] = yawForward(this.answer.line);
      if (d.shoved || this.blocked(u, dt, d.x + lx * 10, d.z + lz * 10, w)) { this.end(); return false; }
      if (overlap(d.x + lx * 1.5, d.z + lz * 1.5, lx, lz, d.hw, d.hl, q)) { d.speed = Math.min(d.speed, sp * 0.8); d.halt(dt, 20); return true; }
      d.steerAt(dt, d.x + lx * 12, d.z + lz * 12, this.hit ? Math.max(4, sp * 0.85) : Math.max(3, Math.min(this.answer.pace, sp) * 0.5), 4, 12);
      return true;
    }
    const [A, L] = this.slot(q);
    if (this.phase === 'close' && !this.lining) {
      if ((this.free -= dt) > 0) return false;
      const gap = Math.hypot(al, lat) || 1, [ux, uz] = yawForward(d.yaw);
      const far = gap > 18 ? w.tracks.ahead(d.x, d.z, look) : null;
      const [tx, tz] = far ?? at(al + look, lat + clamp(L - lat, -look * 0.45, look * 0.45));
      const facing = (ux * (q.x - d.x) + uz * (q.z - d.z)) / gap;
      if (d.shoved || (al < -6 && facing < 0.5) || this.blocked(u, dt, tx, tz, w)) {
        this.free = 0.5; if (u.cutting) hand(u);
        return false;
      }
      u.cutting = true; d.nimble = 1.8;
      const want = behind(d, q, al, lat, sp, sp + clamp((A - al) * 1.8, -10, 14));
      d.steerAt(dt, tx, tz, clamp(want, 5, top), r.accel + 8, 14);
      return true;
    }
    u.cutting = true; d.nimble = 2;
    if (this.phase === 'warn') {
      const [cx, cz] = at(al + 6, lat);
      if (this.blocked(u, dt, cx, cz, w, 8)) return this.lapse('blocked');
      run(d, dt, q, fx, fz, L, Math.min(top, behind(d, q, al, lat, sp, sp + clamp((A - al) * 2.2, -10, 10))), r.accel + 8, look);
      return true;
    }
    const [cx, cz] = at(Math.min(al + 5, 0), lat);
    if (al < 0 && this.blocked(u, dt, cx, cz, w, 6)) return this.lapse('blocked');
    if (!this.flank) { run(d, dt, q, fx, fz, 0, sp + 9, r.accel + 14, Math.max(5, -al)); return true; }
    const swipe = this.kind === 'ram', reach = swipe ? clamp(3.5 + d.speed * 0.1, 4.5, 7) : clamp(5 + d.speed * 0.15, 6, 10);
    run(d, dt, q, fx, fz, this.side * (abreast - (swipe ? 2 : 1.2)), sp + clamp((A + 0.4 - al) * 2, 0.5, 4), r.accel + 10, reach, swipe ? 1 : 0.7);
    return true;
  }
}
