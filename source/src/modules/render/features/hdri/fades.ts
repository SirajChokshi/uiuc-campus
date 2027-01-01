import { fadeFor } from './catalog.ts';

export const SLOW = 24, LATE = 6;

export function isCut(hours: number, cover: number, dt: number, fast: boolean): boolean {
  return hours > (fast ? 1 + 30 * dt : 0.75 + dt) || cover > 0.1 + 0.4 * dt;
}

export function fadeSpan(hours: number, cover: number): number {
  return fadeFor(hours > 0.05 ? hours : 0, cover, SLOW);
}

export class Pace {
  span = LATE;
  private peak = 0;
  private sum = 0;
  private time = 0;
  note(cover: number, dt: number) {
    this.sum += cover; this.time += dt;
    if (this.time < 0.25) return;
    this.peak = Math.max(this.sum / this.time, this.peak * Math.exp(-this.time / 8));
    this.sum = this.time = 0;
  }
  begin(hours: number, between: boolean) { this.span = between ? fadeSpan(hours, this.peak) : LATE; }
  now(hours: number) { return (this.span = Math.min(this.span, fadeSpan(hours, this.peak))); }
  reset() { this.peak = this.sum = this.time = 0; this.span = LATE; }
}

export const LIKELY: Record<string, string> = { clear: 'cloudy', cloudy: 'clear', overcast: 'cloudy', rain: 'cloudy', storm: 'cloudy', snow: 'cloudy', fog: 'cloudy' };

export const LEAD = 0.6;
export function dissolve(w: number, gain: number, loss: number): number {
  const x = Math.min(1, Math.max(0, (w * (1 + LEAD) - (LEAD * (1 - gain + loss)) / 2)));
  return x * x * (3 - 2 * x);
}
