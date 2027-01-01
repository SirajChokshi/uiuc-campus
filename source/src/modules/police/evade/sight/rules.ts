
export type Break = 'cut' | 'back' | 'under' | 'vehicle' | 'crowd';

export interface Worth {
  car: number; foot: number;
  creditCar: number; creditFoot: number;
  rest: number;
}

export const BREAKS: Record<Break, Worth> = {
  cut: { car: 2.8, foot: 1.3, creditCar: 0.1, creditFoot: 0.25, rest: 15 },
  back: { car: 1.2, foot: 0.7, creditCar: 0.2, creditFoot: 0.25, rest: 15 },
  under: { car: 2.4, foot: 1.2, creditCar: 0.15, creditFoot: 0.2, rest: 25 },
  vehicle: { car: 2.4, foot: 1.3, creditCar: 0.15, creditFoot: 0.12, rest: 18 },
  crowd: { car: 3, foot: 1.3, creditCar: 0, creditFoot: 0.2, rest: 20 },
};

export const GRIP = [1, 0.6, 0.75, 1, 1.25, 1.5];
export const CREDIT_GAP = 5;
export const SETTLE = 0.5;
export const STRAIGHT_UNDER = 0.5;
export const SCRIPTED = 0.5;

export const ROOM = { car: { near: 15, far: 45 }, foot: { near: 5, far: 16 } };

export const TURN = {
  cut: 0.5, back: -0.55,
  before: { car: 3.5, foot: 2 },
  after: { car: 5, foot: 3 },
  run: { car: 8, foot: 3 },
  min: { car: 5, foot: 2.2 },
};

export const SAME_LINE = { cos: 0.9, width: { car: 12, foot: 5 }, back: 0.25, most: 6 };

export const FOOLED = { lasts: 4, car: 32, foot: 12, off: { car: 15, foot: 6 } };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function room(gap: number, car: boolean) {
  const r = car ? ROOM.car : ROOM.foot;
  return clamp((gap - r.near) / (r.far - r.near), 0, 1);
}

export const fresh = (b: Break, ago: number) => clamp(ago / BREAKS[b].rest, 0.3, 1);

export function holdAfter(b: Break, level: number, car: boolean, k: number, plain: number) {
  const best = (car ? BREAKS[b].car : BREAKS[b].foot) * (GRIP[level] ?? 1);
  return Math.min(plain, plain + (best - plain) * clamp(k, 0, 1));
}

export interface Step { t: number; x: number; z: number; dx: number; dz: number }

export class Heading {
  readonly steps: Step[] = [];
  private next = 0;
  reset() { this.steps.length = 0; this.next = -Infinity; }
  note(t: number, x: number, z: number, vx: number, vz: number, min: number) {
    if (t < this.next) return;
    const sp = Math.hypot(vx, vz);
    if (sp < min) return;
    this.next = t + 0.2;
    this.steps.push({ t, x, z, dx: vx / sp, dz: vz / sp });
    while (this.steps.length && t - this.steps[0].t > 8) this.steps.shift();
  }
  get last(): Step | undefined { return this.steps[this.steps.length - 1]; }
  turned(from: number, x: number, z: number, dx: number, dz: number, run: number): Step | null {
    for (let i = this.steps.length - 1; i >= 0; i--) {
      const s = this.steps[i];
      if (s.t < from) break;
      if (s.dx * dx + s.dz * dz < TURN.cut && (x - s.x) * dx + (z - s.z) * dz >= run) return s;
    }
    return null;
  }
}
