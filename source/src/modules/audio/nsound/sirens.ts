
import { clamp, smoothstep } from '../dsp.ts';
import type { Loop } from '../mixer.ts';

interface Wail { siren: Loop | null; lastDist: number; close: number; mine: boolean }

const FULL = -21.3;
const OWN = -22;
export const CEILING = -24.5;
const REF = 30;

export const wanted = (d: number) => -24 - 6 * Math.log10(clamp(d, 10, 50) / 10) - 14 * Math.log10(Math.max(d, 50) / 50);
const panned = (d: number, ref: number) => (d <= ref ? 1 : ref / (ref + 1.3 * (d - ref)));

export function share(sum: number, ceiling = CEILING) {
  const over = sum - (ceiling - 3);
  if (over <= 0) return 1;
  const cut = 0.8 * (over < 6 ? (over * over) / 12 : over - 3);
  return 10 ** (-cut / 20);
}

export class Sirens {
  private t = 0;
  private tired = 0;
  private gain = 1;
  private count = 0;
  private fresh = 0;
  private was = false;

  private due = false;

  began() { this.due = true; }

  update(dt: number, tracks: Iterable<Wail>, riding: boolean) {
    if (!riding && !this.was) return;
    this.t += dt;
    if (this.t < 0.1 && !this.due && riding === this.was) return;
    const step = Math.min(this.t, 0.5);
    this.t = 0; this.due = false;
    this.was = riding;
    const list: { l: Loop; v: number }[] = [];
    let power = 0, closing = 0;
    for (const w of tracks) {
      const l = w.siren;
      if (!l) continue;
      if (!riding) { l.setVolume(w.mine ? 0.5 : 1); continue; }
      let v: number, level: number;
      if (w.mine) { level = OWN - 3; v = 0.5 * 10 ** (-3 / 20); }
      else {
        const d = w.lastDist, ref = l.range || REF, now = FULL + 20 * Math.log10(panned(d, ref));
        v = clamp(10 ** ((wanted(d) - now) / 20), 0.3, 1.5);
        level = now + 20 * Math.log10(v);
        if (d < 80) closing = Math.max(closing, w.close);
      }
      power += 10 ** (level / 10);
      list.push({ l, v });
    }
    if (!riding || !list.length) { this.tired = Math.max(0, this.tired - step / 10); this.count = 0; this.gain = 1; return; }
    const sum = 10 * Math.log10(power);
    if (list.length > this.count) this.fresh = 1;
    this.count = list.length;
    this.fresh = Math.max(this.fresh * Math.exp(-step / 2.5), smoothstep(6, 14, closing));
    this.tired = clamp(this.tired + (sum > CEILING - 6 ? step / 25 : -step / 10));
    const settle = 2.5 * this.tired * (1 - this.fresh);
    const k = share(sum, CEILING - settle);
    this.gain = k < this.gain ? k : this.gain + (k - this.gain) * (1 - Math.exp(-step * 1.6));
    for (const { l, v } of list) l.setVolume(v * this.gain);
  }
}
