import { smooth, type WeatherParams } from '../../weather.ts';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function daily(seed: number, day: number) {
  const at = (d: number) => {
    if (d === 0) return 0.3;
    let h = Math.imul(seed ^ Math.imul(d, 0x9e3779b1), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    const u = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    return 0.05 + 0.75 * u * u;
  };
  const d = Math.floor(day), f = day - d;
  return at(d) + (at(d + 1) - at(d)) * smooth(0.33, 0.75, f);
}

export function hazeAt(seed: number, day: number, p: WeatherParams, wet: number) {
  const hour = ((((day + 0.5) % 1) + 1) % 1) * 24;
  const morning = (0.5 + 0.5 * Math.cos(((hour - 7) / 24) * 2 * Math.PI)) ** 3 * 0.1;
  const murk = 0.25 * smooth(0.4, 0.9, p.cover) + 0.15 * smooth(0.0005, 0.004, p.fog) + 0.1 * wet;
  return clamp01(daily(seed, day) + morning + murk);
}

export class HazeClock {
  level = NaN;
  private day = NaN;
  private hour = NaN;
  seed: number;
  constructor(seed: number) { this.seed = seed; }

  step(hour: number, p: WeatherParams, wet: number, dt: number, jump: boolean) {
    if (Number.isNaN(this.hour)) this.day = hour / 24 - 0.5;
    else {
      const dh = hour - this.hour;
      this.day += (dh < -20 ? dh + 24 : dh) / 24;
    }
    this.hour = hour;
    const to = hazeAt(this.seed, this.day, p, wet);
    this.level = jump || Number.isNaN(this.level) ? to : this.level + Math.max(-0.05 * dt, Math.min(0.05 * dt, to - this.level));
    return this.level;
  }
}
