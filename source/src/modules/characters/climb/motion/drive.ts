import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { Drive, Facing, JOG, type Vel } from '../../../player/feel/drive.ts';
import { ease, mix } from '../../motionfx/pose.ts';

export const WEIGHT = { gain: 0.7, brake: 0.45, carve: 0.5, cut: 1.4, launch: 0.5, build: 10, pickup: 5, stroll: 3.5, exit: 11, halt: 10, ease: 0.5 };
export const haltAt = (entry: number) => WEIGHT.halt + entry * 2.2;
const pace = (sp: number) => 0.4 + 0.6 * ease(1.5, 3.5, sp);

export interface PaceReading {
  read(sp: number, want: number, dt: number): boolean;
  reset(): void;
}

export class WeightedDrive extends Drive {
  private weighted = true;
  private from = 0;
  private landed = 9;
  private held = 0; private idle = 9; private tapped = false;
  private phase = 0; private spent = 0; private asked = 0;
  private k = 0; private room = 1;
  private brisk = 0;
  reading: PaceReading | null = null;

  reach(sp: number) { return (this.phase === 1 || this.phase === 2) && sp > this.speed * 0.8 ? Math.max(sp, this.brisk) : sp; }

  weigh(on: boolean) { this.weighted = on; }

  override reset() { super.reset(); this.from = this.phase = this.asked = this.idle = this.brisk = 0; this.held = 1; this.landed = 0; this.tapped = false; this.reading?.reset(); }

  resume() { this.reset(); this.landed = 9; this.phase = 1; this.spent = 0; }

  foresee() { this.reset(); this.landed = 9; }

  protected override launch(sp: number) { return mix(sp, Math.max(0.3, sp * WEIGHT.launch), this.k); }

  protected override gather(a: number, dt: number) {
    const want = this.asked;
    this.brisk = Math.min(want, Math.max(this.brisk, this.speed) + a * dt);
    if (this.k <= 0) return a;
    const more = Math.max(0, want - JOG);
    let g = a * WEIGHT.gain * pace(want);
    if (this.phase === 3) { this.spent += dt; g = Math.min(g, (WEIGHT.exit + more * 2) * (0.6 + 0.4 * ease(0, 0.3, this.spent))); }
    else if (this.phase) {
      const cap = want < 2.4 ? WEIGHT.stroll : (this.phase === 2 ? WEIGHT.pickup : WEIGHT.build) + more * 1.5;
      g = Math.min(g, cap * (0.55 + 0.45 * ease(0, 0.25, this.spent)));
    }
    return mix(a, g, this.k);
  }

  override step(v: Vel, wx: number, wz: number, want: number, yaw: number, tight: boolean, dt: number) {
    const sp = Math.hypot(v.x, v.z), H = this.heft;
    this.landed += dt;
    this.room = !this.weighted ? 0 : tight ? 0.5 : 1;
    if (want > 0) {
      if (this.idle > 0) { this.tapped = this.idle < 0.35; this.held = this.idle = 0; }
      this.held += dt; this.from = 0;
      if (this.phase !== 3) { this.spent += dt; if (this.spent > 1.2) this.phase = 0; }
      if (this.asked === 0 && sp < 0.5) { this.phase = 1; this.spent = 0; }
      else if (this.asked > 0 && this.asked < 2.4 && want >= 2.4 && sp < 2.6) { this.phase = 2; this.spent = 0; }
      if (this.reading?.read(sp, want, dt) && this.room === 1 && this.phase !== 1 && this.phase !== 3) { this.phase = 1; this.spent = 0; }
      this.k = this.room * (this.tapped ? ease(0.25, 0.45, this.held) : 1);
      const turns = this.planting || (sp > 1.2 && Math.abs(wrapAngle(yawFromDir(wx, wz) - this.course)) > 2.05);
      if (turns) { this.phase = 3; this.spent = 0; }
      const entry = this.planting ? this.entry : sp;
      H.plant = mix(1, haltAt(entry) / (55 + entry * 6), this.room);
      H.carve = mix(1, WEIGHT.carve, this.room); H.cut = mix(1, WEIGHT.cut, this.room); H.ease = mix(1, WEIGHT.ease, this.room);
    } else {
      this.reading?.read(sp, 0, dt);
      this.idle += dt; this.from = Math.max(this.from, sp); this.phase = 0; this.k = this.brisk = 0;
      H.brake = mix(1, (WEIGHT.brake + 0.15 * ease(4.5, 7.5, this.from)) * pace(this.from), this.room * ease(0.3, 0.5, this.held) * ease(0.4, 0.6, this.landed));
    }
    this.asked = Math.max(want, 0);
    const out = super.step(v, wx, wz, want, yaw, tight, dt);
    if (this.phase && !this.planting && this.speed >= want - 0.05) this.phase = 0;
    return out;
  }
}

export class WeightedFacing extends Facing {
  override step(yaw: number, d: number, style: Drive['style'], sp: number, dt: number, carry = 0) {
    if (style === 'air') return super.step(yaw, d, style, sp, dt, carry);
    const k = 0.55;
    this.vel /= k;
    const out = super.step(yaw, d, style, sp, dt * k, carry / k);
    this.vel *= k;
    return out;
  }
}
