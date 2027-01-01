
import type { Vehicle } from '../../vehicles/api.ts';
import { rollLevel, throughCabin } from '../action/model.ts';
import type { Shot } from '../action/voicing.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';

export const SLAB = 4.57;
const APART = 0.7;

export const seamLevel = (speed: number) => (speed < 5 ? 0 : rollLevel('concrete', speed) ** 0.85 * 0.4 * smoothstep(5, 9, speed));

export function wheelbase(v: Vehicle) {
  const a = (v as Vehicle & { spec?: { axles?: readonly number[] } }).spec?.axles;
  return a && a.length > 1 ? Math.abs(a[a.length - 1] - a[0]) : (v.size?.z ?? 4.6) * 0.6;
}

export class Seams {
  private rolled = 0; private left = 1; private since = 9; private wear = 0.5;

  reset() { this.rolled = 0; this.left = 1; this.since = 9; }

  step(dt: number, v: Vehicle, speed: number, scale: number, pitch: number, bed: number, cabin: number, recorded: boolean, rand: () => number, shot: Shot) {
    this.since += dt;
    this.rolled += speed * dt;
    if (this.rolled < SLAB) return;
    this.rolled %= SLAB;
    this.wear = clamp(this.wear + (rand() - 0.5) * 0.3 + (0.5 - this.wear) * 0.08);
    if (--this.left > 0 || this.since < APART) return;
    const level = seamLevel(speed);
    if (level <= 0) return;
    this.since = 0;
    this.left = 2 + Math.floor(rand() * lerp(4, 2, this.wear));
    const settled = rand() < 0.12 + 0.12 * this.wear;
    const k = (settled ? 1.5 : lerp(0.6, 1.05, rand())) * lerp(0.8, 1.15, this.wear);
    const volume = level * k * scale * bed * (recorded ? 1 : 1.6) * lerp(1, 0.8, cabin);
    const tone = pitch * lerp(0.78, 0.95, rand()) * (settled ? 0.92 : 1);
    const cutoff = throughCabin(cabin, lerp(800, 1300, smoothstep(8, 30, speed)) * (settled ? 1.3 : 1), 600);
    const gap = clamp(wheelbase(v) / speed, 0.06, 0.6);
    shot('road_joint', { volume, pitch: tone, cutoff });
    shot('road_joint', { volume: volume * 0.75, pitch: tone * 0.94, cutoff, delay: gap, force: true });
  }
}
