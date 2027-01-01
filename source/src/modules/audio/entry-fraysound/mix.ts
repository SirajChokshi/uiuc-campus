import type { V3 } from '../../../core/physics.ts';
import type { MeleeMoment } from '../action/melee-cues.ts';
import type { Cue } from '../action/model.ts';
import { clamp } from '../dsp.ts';

export interface Bearing {   side: number;   ahead: number; far: number }

export function bearing(me: V3, f: { x: number; z: number }, p: V3): Bearing {
  const dx = p.x - me.x, dz = p.z - me.z, far = Math.hypot(dx, dz);
  if (far < 1e-3) return { side: 0, ahead: 1, far: 0 };
  return { side: (dz * f.x - dx * f.z) / far, ahead: (dx * f.x + dz * f.z) / far, far };
}

const LEAN: Record<MeleeMoment, number> = { windup: 0.7, swing: 0.6, hit: 0.4, block: 0.4, miss: 0.5, stagger: 0.5, knockdown: 0.6, dodge: 0, evade: 0.3 };
export const lean = (move: MeleeMoment, b: Bearing) => clamp(b.side * LEAN[move] * 1.2, -0.8, 0.8);

export function warnPan(b: Bearing) {
  const k = 0.35 + 0.55 * clamp(Math.abs(b.side) * 1.4);
  return (b.side < 0 ? -1 : 1) * (Math.abs(b.side) < 0.08 ? 0.2 : k);
}

interface Lens { updateMatrixWorld?(): void; matrixWorldInverse: { elements: ArrayLike<number> }; projectionMatrix: { elements: ArrayLike<number> } }

export function unseen(cam: Lens | undefined, p: V3, b: Bearing) {
  cam?.updateMatrixWorld?.();
  const v = cam?.matrixWorldInverse?.elements, q = cam?.projectionMatrix?.elements;
  if (!v || !q || !q[0]) return b.ahead < 0.3;
  const x = p.x, y = p.y + 1.3, z = p.z;
  const cx = v[0] * x + v[4] * y + v[8] * z + v[12], cy = v[1] * x + v[5] * y + v[9] * z + v[13], cz = v[2] * x + v[6] * y + v[10] * z + v[14];
  const w = q[3] * cx + q[7] * cy + q[11] * cz + q[15];
  if (w <= 0.05) return true;
  const sx = (q[0] * cx + q[4] * cy + q[8] * cz + q[12]) / w, sy = (q[1] * cx + q[5] * cy + q[9] * cz + q[13]) / w;
  return Math.abs(sx) > 1 || Math.abs(sy) > 1;
}

export function momentOf(cues: readonly Cue[]): MeleeMoment | null {
  const has = (n: string) => cues.some((c) => c.name === n);
  if (has('melee_floor') || has('body_fall')) return 'knockdown';
  if (has('melee_snap')) return 'hit';
  if (has('melee_guard')) return cues.some((c) => c.name === 'melee_knock') ? 'block' : null;
  if (has('melee_brace')) return 'windup';
  if (has('melee_dodge')) return 'dodge';
  if (has('stumble_steps')) return 'stagger';
  if (has('swing') || has('melee_heave')) return 'swing';
  if (has('melee_slip') || (cues.length === 1 && has('melee_swish'))) return 'evade';
  if (cues.length === 1 && (cues[0].delay ?? 0) > 0.05) return 'miss';
  return null;
}

const FILLER = /^(body_rustle|scuff_|melee_swish|stumble_steps)/;
const RANK: Record<MeleeMoment, number> = { windup: 3, hit: 2, block: 2, knockdown: 2, evade: 2, swing: 1, dodge: 1, stagger: 0, miss: 0 };

const PACE = 1.3;
const SPAN = 4;

export class Crowd {
  private heat = 0; private pace = PACE * SPAN; private at = -9; private hush = -9;
  private spoke = -9; private rank = 0;

  clear(until: number) { this.hush = Math.max(this.hush, until); }
  hushed(now: number) { return now < this.hush; }

  get level() { return clamp((PACE / Math.max(0.1, this.pace / SPAN)) ** 0.3, 0.85, 1.05); }

  private follow(now: number) {
    const dt = Math.max(0, now - this.at);
    this.heat *= Math.exp(-dt / 0.5);
    this.pace = dt > SPAN * 2 ? PACE * SPAN : this.pace * Math.exp(-dt / SPAN);
    this.at = now;
  }

  shape(move: MeleeMoment, cues: Cue[], scale: number, pressing: boolean, now: number): { cues: Cue[]; scale: number } {
    this.follow(now);
    const busy = this.heat, rank = RANK[move] + (pressing ? 1 : 0), hushed = now < this.hush && move !== 'windup', level = this.level;
    const blow = move === 'hit' || move === 'block' || move === 'knockdown';
    this.heat += rank >= 2 ? 1 : 0.5;
    this.pace += blow ? (pressing ? 1.3 : 1) : move === 'swing' ? 0.3 : 0.15;
    if (move === 'windup') return { cues, scale };
    let k = scale * level * clamp(1 - busy * 0.05, pressing ? 0.92 : 0.85, 1);
    if (hushed) k *= pressing ? 0.92 : 0.8;
    let out = cues;
    if ((busy > 0.8 || hushed) && rank < 3) {
      const kept = cues.filter((c) => !FILLER.test(c.name));
      out = kept.length ? kept : rank === 0 ? [] : cues;
    } else if (busy > 1.2) out = cues.filter((c) => c.name !== 'body_rustle');
    return { cues: out, scale: k };
  }

  voice(rank: number, now: number): number {
    const gap = now - this.spoke;
    if (rank < 3) {
      if (rank === 0 && (gap < 0.7 || now < this.hush)) return -1;
      if (rank === 1 && gap < 0.22) return -1;
      if (rank === 2 && gap < 0.12) { if (this.rank >= 2) return -1; this.spoke = now + 0.1; this.rank = rank; return 0.1; }
    }
    this.spoke = now; this.rank = rank;
    return 0;
  }
}
