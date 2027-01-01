import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { tuneOf } from '../engineaudio/classes.ts';

const amp = (db: number) => 10 ** (db / 20);

export function needOf(kind: string, electric: boolean) {
  if (kind === 'bike' || kind === 'scooter') return 0;
  if (electric) return 0.35;
  return clamp(1 - (20 * Math.log10((tuneOf(kind)?.gain ?? 1) / 0.75)) / 9, 0.45, 1);
}

export const roadCut = (speed: number, push: number) => 3.5 * smoothstep(14, 30, speed) - 1.5 * clamp((speed - 26) / 20) + 2 * push * smoothstep(10, 22, speed);
export const windCut = (speed: number, push: number) => 2.5 * smoothstep(28, 46, speed) + 1.5 * push * smoothstep(15, 30, speed);

export class RoadBed {
  road = 1; rough = 1; wind = 1;
  private push = 0;
  private car: Vehicle | null = null;
  private need = 0;

  step(dt: number, v: Vehicle, speed: number, gas: number, electric: boolean) {
    if (v !== this.car) { this.car = v; this.need = needOf(v.kind, electric); this.push = 0; }
    const want = clamp(gas);
    this.push += (want - this.push) * (1 - Math.exp(-dt * (want > this.push ? 5 : 1.2)));
    const k = this.need;
    if (!k) { this.road = this.rough = this.wind = 1; return; }
    this.road = amp(-roadCut(speed, this.push) * k);
    this.rough = amp(-2 * this.push * smoothstep(6, 16, speed) * k);
    this.wind = amp(-windCut(speed, this.push) * k);
  }
  roll(paved: boolean) { return paved ? this.road : this.rough; }
  get spray() { return lerp(1, this.road, 0.5); }
}
