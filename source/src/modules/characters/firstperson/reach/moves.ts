import type { ReachKind, Shape } from '../api.ts';
import { bump, ease, mix } from '../hold/hand.ts';

export interface Pose {
  w: number;
  x: number; y: number; z: number;
  fx: number; fy: number; fz: number; px: number; py: number; pz: number;
  shape: Shape; shape2: Shape; mix: number;
  out: number;
  thumb: number;
}

export const pose = (): Pose => ({ w: 0, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, px: 0, py: -1, pz: 0, shape: 'open', shape2: 'open', mix: 0, out: 0, thumb: 0 });

function set(p: Pose, fx: number, fy: number, fz: number, px: number, py: number, pz: number) {
  p.fx = fx; p.fy = fy; p.fz = fz; p.px = px; p.py = py; p.pz = pz;
}
function shape(p: Pose, a: Shape, b: Shape, k: number) { p.shape = a; p.shape2 = b; p.mix = k; }

export function move(kind: ReachKind, u: number, low: boolean, p: Pose, firm = false) {
  p.x = p.y = p.z = p.thumb = 0;
  switch (kind) {
    case 'push': {
      const out = ease(0, 0.38, u), drive = ease(0.38, 0.62, u), back = ease(0.62, 1, u);
      p.w = ease(0, 0.36, u) * (1 - ease(0.64, 1, u)); p.out = out * (1 - back);
      p.z = firm ? mix(-0.08, 0, ease(0.15, 0.42, u)) - 0.08 * back : mix(-0.1, -0.05, out) + 0.08 * drive - 0.08 * back;
      p.y = -0.03 * (1 - out) + (firm ? 0.01 : 0.02) * drive;
      set(p, -0.25, 0.85, 0.45 + 0.1 * drive, -0.1, -0.45, 1);
      shape(p, 'relaxed', 'flat', 0.35 + 0.55 * drive);
      p.thumb = 0.15;
      break;
    }
    case 'pull': {
      const out = ease(0, 0.34, u), grip = ease(0.28, 0.44, u), haul = ease(0.44, 0.72, u), back = ease(0.72, 1, u);
      p.w = ease(0, 0.32, u) * (1 - ease(0.72, 1, u)); p.out = out * (1 - back);
      p.z = mix(-0.1, 0, out) - 0.14 * haul;
      p.x = 0.04 * haul; p.y = -0.02 * haul;
      set(p, -0.3, 0.3 + 0.15 * haul, 1, -0.8, -0.6, -0.1 * haul);
      shape(p, 'relaxed', 'grip', grip * (1 - ease(0.7, 0.9, u)));
      break;
    }
    case 'press': {
      const out = ease(0, 0.36, u), jab = bump(0.36, 0.48, 0.56, 0.68, u), back = ease(0.64, 1, u);
      p.w = ease(0, 0.36, u) * (1 - ease(0.66, 1, u)); p.out = out * (1 - back);
      p.z = mix(-0.1, -0.04, out) + 0.04 * jab - 0.08 * back;
      p.y = -0.03 * (1 - out);
      set(p, -0.35, 0.45 - 0.1 * jab, 1, -0.6, -1, 0.15);
      shape(p, 'relaxed', 'point', ease(0.08, 0.3, u) * (1 - ease(0.7, 0.92, u)));
      break;
    }
    case 'knock': {
      const out = ease(0, 0.24, u), back = ease(0.78, 1, u);
      p.w = ease(0, 0.24, u) * (1 - ease(0.78, 1, u)); p.out = out * (1 - back);
      const s = (u - 0.24) / 0.54, ph = s > 0 && s < 1 ? (s * 3) % 1 : 0;
      const rap = ph < 0.35 ? ease(0, 0.35, ph) : 1 - ease(0.35, 1, ph);
      p.z = mix(-0.12, -0.07, out) + 0.07 * rap - 0.08 * back;
      p.y = 0.012 * (1 - rap);
      set(p, -0.2, 0.85 - 0.4 * rap, 0.5 + 0.45 * rap, -0.35, -0.5 - 0.35 * rap, 0.8 - 0.35 * rap);
      shape(p, 'loose', 'fist', 0.6);
      break;
    }
    case 'take': {
      const out = ease(0, 0.4, u), grip = ease(0.36, 0.52, u), draw = ease(0.5, 0.82, u);
      p.w = ease(0, 0.36, u) * (1 - ease(0.7, 1, u)); p.out = out * (1 - draw);
      if (low) {
        p.y = -0.3 * bump(0.1, 0.42, 0.52, 0.85, u);
        p.z = 0.03 * out;
        set(p, -0.2, -0.6, 0.8, -0.6, -0.6, -0.3);
        shape(p, 'relaxed', 'grip_wide', 0.8 * grip * (1 - ease(0.85, 1, u)));
        break;
      }
      p.z = mix(-0.12, 0, out) - 0.14 * draw;
      p.y = -0.02 * out + 0.03 * draw - 0.03 * (1 - out);
      p.x = -0.02 * draw;
      set(p, -0.35, 0.25 + 0.15 * draw, 1, -0.8, -0.4 + 0.5 * draw, 0.1);
      shape(p, 'relaxed', 'grip_wide', 0.15 + 0.75 * grip * (1 - ease(0.82, 1, u)));
      break;
    }
    case 'give': {
      const out = ease(0.05, 0.44, u), let_ = ease(0.48, 0.64, u), back = ease(0.62, 1, u);
      p.w = ease(0, 0.32, u) * (1 - ease(0.66, 1, u)); p.out = out * (1 - back);
      p.z = mix(-0.14, 0, out) - 0.12 * back;
      p.y = -0.05 * (1 - out) + 0.02 * Math.sin(Math.PI * out);
      set(p, -0.3, 0.2, 1, -0.5, 1, 0.15);
      shape(p, 'grip_wide', 'relaxed', 0.3 + 0.7 * let_);
      break;
    }
    default: { const never: never = kind; void never; }
  }
  return p;
}

export const BEND: Record<ReachKind, number> = { push: 0.85, pull: 0.55, press: 0.4, knock: 0.6, take: 0.45, give: 0.5 };
