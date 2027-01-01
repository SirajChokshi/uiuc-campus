import type { Vehicle } from '../../vehicles/api.ts';
import { leanOf } from '../action/contact.ts';
import { groundOf, rollLevel, rollOf, throughCabin } from '../action/model.ts';
import { Bed } from '../action/voicing.ts';
import { clamp } from '../dsp.ts';
import { surfaceOf, type Surface } from '../library.ts';
import type { Mixer } from '../mixer.ts';

type At = (x: number, z: number, y: number) => string;
const rough = (s: Surface) => { const g = groundOf(s); return g === 'soft' || g === 'loose' || g === 'water'; };

export class Verge {
  other: Surface | null = null;
  side = 0;
  private main: Surface = 'asphalt';
  private car: Vehicle | null = null;
  private bed: Bed; private m: Mixer;
  private share = 0; private heard: Surface = 'grass'; private pan = 0;
  private spot = { x: 0, z: 0 };

  constructor(m: Mixer) { this.m = m; this.bed = new Bed(m); this.bed.pan = 0; }

  sense(v: Vehicle, at: At, snow: number): Surface {
    const { x, y, z } = v.position, c = Math.cos(v.yaw || 0), s = Math.sin(v.yaw || 0);
    const w = (v.size?.x ?? 1.8) * 0.42, ahead = (v.size?.z ?? 4.6) * 0.3 * (v.speed < -0.5 ? -1 : 1);
    const read = (k: number): Surface => {
      const g = surfaceOf(at(x + c * w * k - s * ahead, z - s * w * k - c * ahead, y + 0.5)) ?? 'asphalt';
      return snow > 0.4 && /grass|dirt|gravel|sand|leaves/.test(g) ? 'snow' : g;
    };
    const L = read(-1), R = read(1);
    if (v !== this.car) { this.car = v; this.main = L; }
    if (rollOf(L) === rollOf(R)) { this.other = null; this.side = 0; return (this.main = L); }
    const left = rough(L) !== rough(R) ? !rough(L) : rollOf(R) !== rollOf(this.main);
    this.main = left ? L : R; this.other = left ? R : L; this.side = left ? 1 : -1;
    return this.main;
  }

  update(dt: number, v: Vehicle, sp: number, down: number, deep: number, cabin: number) {
    const on = !!this.other && v === this.car && down > 0;
    if (!on && this.share <= 0 && !this.bed.loop) return;
    if (on) { this.heard = this.other!; this.spot.x = this.side; this.pan = leanOf(this.spot, v.yaw || 0, this.m.facing.x, this.m.facing.z, 0.55); }
    this.share = clamp(this.share + (on ? dt * 6 : -dt * 4));
    const g = this.heard, soft = rough(g), heavy = deep < 0.9;
    const scale = (heavy ? 1.15 : 1) * (groundOf(g) === 'hard' && g !== 'brick' && g !== 'wood' ? 0.85 : 0.6);
    const ref = this.bed.loop?.voice?.speed ?? (soft ? 10 : 20);
    this.bed.pan = this.pan;
    this.bed.set(rollOf(g), rollLevel(g, sp) * scale * 0.9 * (soft ? 0.5 : 0.6) * this.share * down, clamp(0.75 + (sp / ref) * 0.25, 0.6, 1.35) * deep, dt, throughCabin(cabin, 16000, 2200));
  }

  stop() { this.bed.stop(); this.other = null; this.share = this.side = 0; this.car = null; }
}
