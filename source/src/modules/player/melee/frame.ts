import { settleGangView } from '../fray/gangview.ts';
import { frameFray } from '../fray/view.ts';
import { Vantage, type Clear } from '../entry-cost/vantage.ts';
import { FOLLOW } from '../njump/footwork.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { clamp, damp, ramp, Spring } from '../camrig/math.ts';
import { squarely } from '../entry-cost/eyes.ts';
import type { Fighter, MeleeService } from './api.ts';

type Foe = Pick<Fighter, 'position' | 'state'>;
export interface FrameView { readonly target: Foe | null; readonly hostile: readonly Foe[]; readonly action: MeleeService['action']; readonly circling?: boolean; readonly fromEyes?: boolean }

const live = (f: Foe) => f.state !== 'down' && f.state !== 'out';

export const OFF = 0.75;

export class FightFrame {
  weight = 0;
  dist = 0;
  tilt = 0;
  side = 0;
  drop = 0;
  turn = 0;
  private mix = new Spring();
  private reach = new Spring();
  private across = new Spring();
  private rate = new Spring();
  private who: Foe | null = null;
  private last: V3 = { x: 0, y: 0, z: 0 };
  private grace = 0;
  hand = 1;
  private bearing = 0;
  private spin = 0;
  private known = false;
  private busy = false;
  clear: Clear | null = null;
  private vantage = new Vantage(OFF);
  get crossing() { return this.vantage.crossing; }

  reset() {
    this.grace = this.weight = this.dist = this.tilt = this.side = this.drop = this.turn = this.spin = 0;
    this.who = null; this.known = this.busy = false; this.vantage.reset();
    this.mix.set(0); this.reach.set(0); this.across.set(0); this.rate.set(0);
  }

  private where(f: Foe | null, dt: number) {
    if (f) {
      const p = f.position;
      if (f !== this.who) {
        this.who = f;
        if (Math.hypot(p.x - this.last.x, p.z - this.last.z) >= 0.3) this.known = false;
      }
      this.last.x = p.x; this.last.y = p.y; this.last.z = p.z; this.grace = 1.2;
      return p;
    }
    this.who = null;
    if ((this.grace -= dt) <= 0) { this.grace = 0; return null; }
    return this.last;
  }

  update(dt: number, me: V3, yaw: number, idle: number, assisted: boolean, allow: boolean, m: FrameView | undefined, blocked = false) {
    const f = allow ? m?.target ?? null : null;
    if (!f && !this.busy) return 0;
    this.busy = true;
    const free = !allow || blocked ? 0 : assisted ? ramp(0.15, 0.7, idle) : 0.75 * ramp(0.8, 1.8, idle);
    if (!allow) this.grace = 0;
    const o = allow ? this.where(f, dt) : null, span = o ? Math.hypot(o.x - me.x, o.z - me.z) : 0;
    const on = !!o && span < 10;
    this.weight = this.mix.to(on ? 1 : 0, on ? 0.35 : 0.8, dt);
    if (!on && !this.grace && this.weight < 0.002) { this.reset(); return 0; }
    let far = span, goal = 0, sumX = 0, sumZ = 0, tilt = 0.08, drop = 0.3;
    if (o && on && m) for (const h of m.hostile) {
      if (!live(h) || Math.hypot(h.position.x - o.x, h.position.z - o.z) < 0.3) continue;
      const dx = h.position.x - me.x, dz = h.position.z - me.z, d = Math.hypot(dx, dz);
      if (d < 0.3 || d > 7) continue;
      far = Math.max(far, Math.min(d, 5) + 1.2);
      sumX += dx / d; sumZ += dz / d;
    }
    if (o && on) {
      const to = yawFromDir(o.x - me.x, o.z - me.z), off = wrapAngle(to - yaw);
      const near = off > 0.05 ? -1 : 1;
      if (!this.known) {
        const lean = Math.hypot(sumX, sumZ) > 0.3 ? wrapAngle(yawFromDir(sumX, sumZ) - to) : 0;
        const facing = lean > 0.3 ? 1 : lean < -0.3 ? -1 : near;
        this.hand = Math.abs(off + facing * OFF) < 1.6 ? facing : near;
        this.hand = this.vantage.choose(this.clear, me, to, yaw, this.hand);
        this.known = true; this.bearing = to; this.spin = 0;
        if (this.weight < 0.05) this.reach.set(far);
      } else if (this.hand * off > 0.35 && !(this.vantage.crossing && free > 0)) {
        this.hand = -this.hand; this.vantage.reset();
      }
      if (free > 0 && o !== this.last && m?.action !== 'dodge') this.hand = this.vantage.watch(this.clear, me, to, yaw, this.hand, dt);
      const step = wrapAngle(to - this.bearing);
      this.bearing = to;
      if (dt > 0) this.spin += (clamp(step / dt, -2.5, 2.5) - this.spin) * damp(6, dt);
      const err = off + this.hand * OFF;
      const calm = (m?.action === 'dodge' ? 0.5 : 1) * ramp(0.3, 0.6, span) * (o === this.last ? 0 : 1);
      goal = ((m?.fromEyes ? squarely(off) : err) * 3.6 + this.spin * 0.8) * free * calm;
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      let across = clamp(((o.x - me.x) * rx + (o.z - me.z) * rz) * 0.45, -1.1, 1.1);
      if (m) { const s = { me, at: o, yaw, dt, who: this, free, far, goal, across, tilt, drop }; frameFray(s, m); ({ far, goal, across, tilt, drop } = s); }
      this.reach.to(far, far > this.reach.x ? 0.3 : 0.8, dt);
      this.across.to(across, 0.3, dt);
    } else if (this.weight < 0.05) { this.known = false; this.across.set(0); this.reach.set(1.5); }
    if (!free || !allow) this.rate.set(0);
    const most = m?.circling ? FOLLOW : 3.6;
    this.turn = this.rate.to(clamp(goal, -most, most), 0.22, dt) * dt;
    const w = this.weight;
    this.dist = w * (0.1 + clamp(this.reach.x - 1.2, 0, 6) * 0.4);
    this.tilt = w * tilt;
    this.drop = w * drop;
    this.side = this.across.x * w;
    settleGangView(this);
    return w;
  }
}
