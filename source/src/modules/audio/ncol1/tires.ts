
import type { Vehicle } from '../../vehicles/api.ts';
import { throughCabin } from '../action/model.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import type { Loop } from '../mixer.ts';

interface Layer { volume: number; pitch: number; cutoff: number }
const layer = (): Layer => ({ volume: 0, pitch: 1, cutoff: 12000 });
const ease = (now: number, to: number, rate: number, dt: number) => now + (to - now) * (1 - Math.exp(-dt * rate));

const squealOf = (slip: number) => clamp((slip - 0.12) / 0.88);

const wander = (t: number) => 0.55 * Math.sin(t * 2.3) + 0.3 * Math.sin(t * 5.1 + 1.3) + 0.15 * Math.sin(t * 11.7 + 0.4);

export class Tires {
  readonly squeal = layer();
  readonly scrub = layer();
  readonly howl = layer();
  live = false;
  private car: Vehicle | null = null;
  private clock = 0;
  private heat = 0;
  private spin = 0; private abs = 0; private lock = 0; private side = 0;
  private pace = 0; private angle = 0; private gas = 0;

  reset() { this.live = false; this.heat = this.spin = this.abs = this.lock = this.side = this.pace = this.angle = this.gas = 0; this.squeal.volume = this.scrub.volume = this.howl.volume = 0; }

  step(dt: number, v: Vehicle, slip: number, strain: number, hard: boolean, wet: number, cabin: number, handbrake: boolean, throttle: number, air: boolean) {
    if (v !== this.car) { this.car = v; this.reset(); }
    const h = v.handling, load = h?.load || 0;
    if (slip < 0.02 && strain < 0.01 && load < 0.75) { if (this.live || this.heat) this.reset(); return; }
    this.live = true; this.clock += dt;
    const sp = Math.abs(v.speed) || 0, t = this.clock, heavy = v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck';
    const deep = heavy ? 0.8 : v.kind === 'van' || v.kind === 'ambulance' || v.kind === 'pickup' || v.kind === 'suv' ? 0.95 : v.kind === 'sports' || v.kind === 'hatchback' ? 1.04 : 1;
    const drift = clamp(h?.drift || 0), held = h?.handbrake ?? handbrake, wheel = clamp(h?.wheelspin || 0);
    const gas = clamp(Math.max(Math.abs(v.throttle ?? 0), throttle));

    const side = smoothstep(0.1, 0.7, drift), rest = 1 - side;
    const lock = held ? rest : 0, abs = !held && ((h?.emergency || 0) > 0 || v.braking) ? rest : 0;
    const spin = !held && !abs ? rest * smoothstep(0.05, 0.4, wheel) : 0;
    const fresh = this.squeal.volume < 0.01, k = fresh ? 1e3 : 7;
    if (slip > 0.15) {
      this.side = ease(this.side, side, k, dt); this.lock = ease(this.lock, lock, k, dt);
      this.abs = ease(this.abs, abs, k, dt); this.spin = ease(this.spin, spin, k, dt);
    }
    const angle = clamp(Math.abs(h?.driftAngle || 0) / 0.5);
    this.angle = ease(this.angle, angle, fresh ? 1e3 : 5, dt);
    this.gas = ease(this.gas, gas, fresh ? 1e3 : 6, dt);
    this.pace = clamp(sp / 32);
    const S = this.side, L = this.lock, A = this.abs, W = this.spin, F = Math.max(0, 1 - S - L - A - W);

    this.heat = clamp(this.heat + (load > 0.85 && sp > 8 ? dt * 1.1 : -dt * 2.5));

    const rolling = lerp(smoothstep(2, 13, sp), 1, W);
    const w = wander(t), w2 = wander(t * 1.37 + 40);
    const chatter = A * 0.3 * Math.sin(t * 30), shudder = L * 0.18 * Math.sin(t * 19 + 2 * Math.sin(t * 3));
    const life = 1 + chatter + shudder + w2 * (0.1 + 0.08 * S);
    const q = squealOf(Math.max(slip, W * wheel * 0.6)) * rolling * (air ? 0 : 1);
    const Q = this.squeal, C = this.scrub, Y = this.howl;

    if (!hard) {
      Q.volume = 0.75 * (0.2 * smoothstep(0.08, 0.25, slip) + 0.8 * clamp(slip) ** 1.1) * lerp(0.35, 1, rolling) * life * (heavy ? 0.8 : 1);
      Q.pitch = (0.82 + this.pace * 0.3 + 0.08 * W - 0.05 * L + 0.04 * w) * (heavy ? 0.82 : 1);
      Q.cutoff = throughCabin(cabin, 3500 + 8500 * clamp(slip), 1800);
      C.volume = Y.volume = 0;
      return;
    }

    const damp = 1 - wet * 0.55, heft = heavy ? 0.7 : 1;
    const gain = F * 0.58 + S * lerp(0.4, 0.58, this.angle) * lerp(0.85, 1.05, this.gas) + L * 0.6 + A * 0.75 + W * 1.3;
    Q.volume = q * gain * life * damp * heft;
    const note = F * (0.84 + this.pace * 0.2)
      + S * (0.86 + this.pace * 0.22 + this.angle * 0.1 + this.gas * 0.06)
      + L * (0.76 + this.pace * 0.2)
      + A * (0.92 + this.pace * 0.3)
      + W * (1.04 + this.pace * 0.5 + (1 - wheel) * 0.1);
    Q.pitch = (note + 0.05 * slip + w * (0.015 + 0.03 * S)) * deep;
    const open = (1400 + 7600 * clamp(slip * 1.1) ** 1.5) * (1 - 0.55 * L + 0.3 * W) * (1 - wet * 0.55);
    Q.cutoff = throughCabin(cabin, clamp(open, 900, 12000), 1500);

    const corner = Math.max(strain * 0.8, smoothstep(0.04, 0.2, slip) * 0.34) * lerp(0.65, 1.15, this.heat);
    const body = smoothstep(0.08, 0.55, slip) * (F * 0.5 + S * 0.5 + L * 0.72 + A * 0.5 + W * 0.7) * lerp(0.3, 1, rolling);
    C.volume = air ? 0 : Math.hypot(corner, body) * (1 + chatter * 1.3 + shudder + w * 0.12) * (1 - wet * 0.4);
    C.pitch = (0.84 + this.pace * 0.26 + 0.06 * this.heat - 0.08 * L + 0.1 * W + 0.02 * w2) * (heavy ? 0.85 : 1);
    C.cutoff = throughCabin(cabin, (1100 + 900 * this.heat + 5000 * clamp((slip - 0.15) / 0.7)) * (1 - 0.4 * L) * (1 - wet * 0.4), 1300);

    Y.volume = air || drift <= 0.25 ? 0 : 0.8 * smoothstep(0.25, 1, drift) * smoothstep(5, 16, sp) * lerp(0.55, 1.1, this.angle) * lerp(0.8, 1.1, this.gas) * (1 + 0.15 * w) * (1 - wet * 0.5);
    Y.pitch = (0.72 + this.pace * 0.3 + this.angle * 0.16 + this.gas * 0.05 - 0.03 * w) * (heavy ? 0.8 : 1);
  }

  voice(l: Loop) { l.setVolume(this.squeal.volume); l.setPitch(this.squeal.pitch); l.setCutoff(this.squeal.cutoff); }
}
