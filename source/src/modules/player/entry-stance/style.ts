import { Spring } from '../../characters/motionfx/additive.ts';
import { clamp, damp, ease, mix } from '../../characters/motionfx/pose.ts';

export interface Style {
  tempo: number; bounce: number;
  rock: number; sway: number;
  hold: number;
  crouch: number; lean: number; turn: number;
  wide: number; long: number;
  hands: number; open: number; reach: number;
  loose: number;
  quick: number; lift: number;
}

export function dice(seed: number) {
  let s = (Math.imul((seed * 100003) | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

const KINDS: Style[] = [
  { tempo: 2.1, bounce: 0.026, rock: 0.04, sway: 0.025, hold: 0.9, crouch: 0.012, lean: 0.02, turn: 0, wide: 0, long: 0.01, hands: 0.01, open: 0, reach: 0.02, loose: 0.022, quick: 0.92, lift: 1.1 },
  { tempo: 1.3, bounce: 0.012, rock: 0.03, sway: 0.035, hold: 1.6, crouch: 0.035, lean: 0.08, turn: 0.1, wide: 0.05, long: 0, hands: -0.02, open: 0.03, reach: 0, loose: 0.014, quick: 1.08, lift: 0.9 },
  { tempo: 1.7, bounce: 0.018, rock: 0.035, sway: 0.04, hold: 1.1, crouch: 0.025, lean: 0.05, turn: -0.06, wide: 0.02, long: 0.02, hands: -0.03, open: 0.01, reach: 0.03, loose: 0.03, quick: 1, lift: 1 },
  { tempo: 1.6, bounce: 0.016, rock: 0.045, sway: 0.02, hold: 1.3, crouch: 0.005, lean: -0.03, turn: -0.12, wide: -0.01, long: 0.04, hands: 0.015, open: -0.01, reach: 0.06, loose: 0.02, quick: 0.96, lift: 1 },
];

export function styleFor(seed: number): Style {
  const r = dice(seed + 0.123), n = Math.floor(seed);
  r(); r();
  const k = KINDS[Math.abs(n) % KINDS.length], o = { ...k };
  for (const key of Object.keys(o) as (keyof Style)[]) o[key] = k[key] * mix(0.85, 1.15, r());
  return o;
}

export class Rhythm {
  s: Style; private r: () => number;
  t = 0; beat = 0;
  rock = 0;
  sway = 0;
  dip = 0;
  flick = 0;
  private wantR = 0; private wantS = 0; private next = 0; private flickAt = 3; private flickT = 9; private ph: number;
  private R = new Spring(); private S = new Spring();
  constructor(seed: number) { this.s = styleFor(seed); this.r = dice(seed + 0.77); this.ph = this.r() * 6.28; this.t = this.r() * 10; this.wantR = this.r() < 0.5 ? -0.7 : 0.7; this.next = 0.4 + this.r(); }

  step(dt: number, weary: number, moving: number) {
    const s = this.s;
    this.t += dt;
    this.beat = (this.beat + dt * s.tempo * (1 - 0.3 * weary) * Math.PI * 2) % (Math.PI * 200);
    if ((this.next -= dt) <= 0) {
      this.next = s.hold * mix(0.6, 1.5, this.r());
      this.wantR = (this.wantR > 0 ? -1 : 1) * mix(0.45, 1, this.r());
      this.wantS = (this.wantS > 0 ? -1 : 1) * mix(0.2, 1, this.r());
    }
    if ((this.flickAt -= dt) <= 0) { this.flickAt = mix(2.5, 6, this.r()); this.flickT = 0; }
    this.flickT += dt;
    this.flick = ease(0, 0.2, this.flickT) * (1 - ease(0.22, 0.65, this.flickT));
    const calm = 1 - 0.6 * moving;
    this.rock = this.R.step(dt, 4.5 * (1.2 / Math.max(0.8, s.hold)) ** 0.5, 0.9, this.wantR * calm + 0.25 * Math.sin(this.t * 1.3 + this.ph));
    this.sway = this.S.step(dt, 4, 0.9, clamp(this.wantS * calm + 0.3 * Math.sin(this.t * 0.9 + this.ph * 2), -1.2, 1.2));
    const b = 0.5 - 0.5 * Math.cos(this.beat + 0.35 * Math.sin(this.beat));
    this.dip += (b * (0.75 + 0.25 * Math.sin(this.t * 0.7 + this.ph)) - this.dip) * damp(30, dt);
  }
}
