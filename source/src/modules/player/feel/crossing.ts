import { STEP } from '../../../core/physics.ts';
import type { Character, TraversePose } from '../../characters/api.ts';
import type { Climber } from '../moves/climber.ts';
import { along, type Traversal } from '../moves/parkour.ts';

export function crossingClip(m: Traversal, onward: boolean, climbFrom = Infinity): 'vault' | 'vault_low' | 'mantle' | 'climb' {
  if (m.kind === 'mantle') return m.top - m.from.y >= climbFrom ? 'climb' : 'mantle';
  return m.low && onward && m.exit > 3 ? 'vault_low' : 'vault';
}

type Progress = Pick<Climber, 'move' | 't'>;

export class Crossings {
  private c: TraversePose | null;
  private of: Progress;
  private alpha: () => number;
  constructor(c: Character, of: Progress, alpha: () => number) { this.c = c.crossings?.() ?? null; this.of = of; this.alpha = alpha; }

  pick(m: Traversal, onward: boolean) {
    if (m.kind === 'mantle') return crossingClip(m, onward, this.climbFrom());
    const a = crossingClip(m, onward);
    return this.c?.madeFor(a, true) ? a : m.kind;
  }

  private climbFrom() {
    const tall = this.c?.madeFor('climb', false) ?? 0;
    if (!tall) return Infinity;
    const mid = this.c!.madeFor('mantle', false);
    return mid > 0 && mid < tall ? mid + (tall - mid) * 0.4 : tall * 0.83;
  }

  begin(m: Traversal, onward: boolean) {
    if (!this.c) return;
    const seconds = this.c.seconds || m.duration;
    const over = m.kind === 'vault', clip = this.pick(m, onward);
    const now = this.c.madeFor(clip, over) ? () => (this.of.move === m ? (this.of.t - (1 - Math.min(1, Math.max(0, this.alpha()))) * STEP) / m.duration : null) : null;
    const k = now ? 1 : seconds / m.duration;
    this.c.cross({
      clip, over, dx: m.dx, dz: m.dz, ground: m.from.y, depth: over ? m.far + 0.05 - m.near : Infinity,
      edge: { x: m.from.x + m.dx * m.near, y: m.top, z: m.from.z + m.dz * m.near },
      path: (u, out) => along(m, Math.min(1, u * k), out),
      ...(now ? { now } : {}),
    });
  }
}
