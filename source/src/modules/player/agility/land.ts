import type { AgileMove, AgilePose, AgileSteer, AgileTiming } from '../../characters/api.ts';
import { clamp, ease, mix } from '../jumpb/arc.ts';
import { braceFor, recoverFor } from '../njump/touchdown.ts';
import type { Host, Part } from './host.ts';
import { LEAP } from './land-air.ts';
import { crossCars } from './land-cars.ts';
import { Chain, RunUp } from './land-chain.ts';

const SAFE = 13, RAGDOLL = 18, LETHAL = 30;
const HEAVY = 2.6, BRACED = 3.2, LONG = 3.2;

export function landingFor(drop: number, pace: number, onward: boolean, leapt: boolean): AgileMove | null {
  const running = onward && pace > 2.5;
  if (running && drop >= HEAVY) return 'land_hard_run';
  if (drop >= BRACED) return 'land_hard';
  return running && leapt && pace > LEAP - 0.5 ? 'land_sprint' : null;
}

export function landingTime(m: AgileMove, drop: number, pace = 4.2, t?: AgileTiming | null) {
  const k = ease(HEAVY, 4.2, drop), sprint = m === 'land_sprint';
  if (m === 'land_hard') return (t?.seconds ?? 0.7) * mix(0.8, 1, k);
  const own = t?.seconds ?? (sprint ? 0.33 : 0.5), made = t?.speedIn || (sprint ? 7 : 4.2);
  return own * clamp(made / Math.max(pace, 1), 0.85, 1.15) * (sprint ? 1 : mix(0.92, 1.1, k));
}

class Landings implements Part {
  private h: Host;
  private pose: AgilePose | null;
  private chain: Chain;
  private runUp: RunUp;
  private mine: AgileMove | null = null;
  private left = 0;
  private age = 0;
  private seen = -1;
  private leapt = false;
  private steer: AgileSteer = { speed: 0, lean: 0, grade: 0, vy: 0 };

  constructor(h: Host, pose: AgilePose | null) { this.h = h; this.pose = pose; this.chain = new Chain(h); this.runUp = new RunUp(h);
    if (h.ctx?.physics) crossCars(h.climber, h.ctx.physics, () => !h.melee.target && !h.indoors);
  }

  private get free() { const h = this.h; return h.active && !h.melee.target && h.swing < 0 && !h.indoors && !h.wading.deep; }

  private play(m: AgileMove, seconds?: number) {
    const p = this.pose;
    if (!p || !p.has(m) || (p.showing && p.showing !== this.mine)) return false;
    const t = p.play(m, seconds === undefined ? undefined : { seconds });
    if (!(t > 0)) return false;
    this.mine = m; this.left = t; this.age = 0;
    this.tell();
    return true;
  }

  private stop(fade?: number) {
    if (this.mine && this.pose?.showing === this.mine) this.pose.stop(fade);
    this.mine = null;
  }

  private get aloft() { return this.mine === 'fall_long' || this.mine === 'leap_sprint_left' || this.mine === 'leap_sprint_right'; }

  frame() { this.chain.frame(); this.runUp.frame(); }
  drive(dt: number) { this.runUp.step(dt); return false; }

  land(speed: number, drop: number) {
    const h = this.h, leapt = this.leapt;
    this.leapt = false;
    if (!this.pose || speed > RAGDOLL || !this.free) { this.stop(); return false; }
    const v = h.body.vel, pace = Math.max(h.pace, Math.hypot(v.x, v.z)), onward = h.wishSpeed > 0;
    if (speed > SAFE) {
      if (onward && h.pace > 3) { this.stop(0.1); return false; }
      const over = speed - SAFE, own = this.pose.timing?.('land_hard')?.seconds ?? 0.7;
      if (!this.play('land_hard', clamp(braceFor(over), own, own * 1.35))) { this.stop(); return false; }
      h.damage((over / (LETHAL - SAFE)) * 100, 'fall');
      if (h.dead) { this.stop(); return true; }
      h.stun = recoverFor(over); h.wishSpeed = 0;
      return true;
    }
    const m = landingFor(drop, pace, onward, leapt);
    if (!m || !this.play(m, landingTime(m, drop, pace, this.pose.timing?.(m)))) this.stop();
    return false;
  }

  after(dt: number) {
    const h = this.h, J = h.jumps, s = J.state;
    if (J.flying && s.id !== this.seen) {
      this.seen = s.id;
      this.leapt = !s.fell && s.push >= 0 && s.v0 > LEAP && !this.pose?.showing?.startsWith('slide_');
      if (this.mine && !this.aloft) this.stop(0.1);
      if (this.leapt && !J.stretched && J.aimedFrom === null && this.free) this.play(s.push ? 'leap_sprint_left' : 'leap_sprint_right');
    }
    if (!this.mine && !J.flying) return;
    if (J.flying && this.mine !== 'fall_long' && s.drop >= LONG && s.vy < 0 && s.left > 0.25 && (s.fell || s.drop - s.apex > 2) && this.free) this.play('fall_long');
    if (!this.mine) return;
    this.age += dt; this.left -= dt;
    if (this.pose!.showing !== this.mine) { this.mine = null; return; }
    if (this.aloft) {
      if (!J.flying || (!h.body.grounded && !this.free)) this.stop();
      return;
    }
    if (this.left < -0.2 || h.busy || h.knocked > 0 || h.swing >= 0 || h.melee.target || J.winding) this.stop();
    else if (this.mine === 'land_hard' && h.stun <= 0 && h.wishSpeed > 0 && this.age > 0.2) this.stop(0.2);
  }

  late() {
    if (!this.mine) return;
    const h = this.h;
    if (this.pose!.showing !== this.mine) { this.mine = null; return; }
    if (h.climber.move || h.dead || h.locked || h.carryOn > 0 || h.wipes?.active) { this.stop(0.1); return; }
    this.tell();
  }

  private tell() {
    const h = this.h, v = h.body.vel, s = this.steer, up = this.aloft;
    s.speed = Math.hypot(v.x, v.z); s.vy = h.body.grounded ? 0 : v.y;
    s.lean = up ? h.jumps.state.steer : 0; s.grade = up ? 0 : h.steps.grade;
    this.pose!.steer(s);
  }

  reset(fade = 0) { this.chain.reset(); this.runUp.reset(); this.stop(fade); this.leapt = false; }
}

export function landings(h: Host, pose: AgilePose | null): Part | null { return new Landings(h, pose); }
