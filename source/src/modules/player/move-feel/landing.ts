import type { AgilePose } from '../../characters/api.ts';
import { FLOORS, clamp, groundAt, type Cue, type Ground } from '../agility/feel-ground.ts';
import type { SlideFeel } from '../agility/feel-slide.ts';
import type { Host } from '../agility/host.ts';
import { rollOf } from '../njump/touchdown.ts';

const HEAVY = 2.6;

export function braceCues(g: Ground, k: number, roll: boolean): Cue[] {
  const f = FLOORS[g], soft = f.give >= 0.35;
  if (g === 'water') return [];
  if (roll) return [['melee_body', (0.3 + k * 0.3) * (1 - f.give * 0.4), 0.85, 0.12], [f.scuff, 0.8 + k * 0.5, 0.8, 0.16], ['cloth', 1.3, 0.9, 0.3]];
  return [[soft ? 'touchdown_soft' : 'palm_plant', 0.5 + k * 0.5, 0.95, 0.1], ...(k > 0.5 ? [['melee_weight', 0.1 + k * 0.25, 1.05] as Cue] : [])];
}

export class LandFeel {
  private h: Host; private pose: AgilePose | null; private feel: SlideFeel;
  private due: { speed: number; drop: number } | null = null;
  constructor(h: Host, pose: AgilePose | null, feel: SlideFeel) { this.h = h; this.pose = pose; this.feel = feel; }

  land(speed: number, drop: number) {
    if (drop >= HEAVY) this.due = { speed, drop };
  }
  reset() { this.due = null; }

  frame() {
    const d = this.due;
    if (!d) return;
    this.due = null;
    const h = this.h, F = this.feel;
    if (h.dead || h.vehicle || h.indoors || h.wipes?.active || F.on || h.knocked > 0 || h.wading?.depth > 0) return;
    const roll = h.carryOn > 0 && rollOf(h).on, shown = this.pose?.showing;
    if (!roll && shown !== 'land_hard' && shown !== 'land_hard_run' && !(d.speed > 13)) return;
    const p = h.body?.feet ?? h.position, g = groundAt(h.ctx, h.surface?.(), p), k = clamp((d.drop - HEAVY) / 5);
    const v = h.body?.vel ?? h.velocity;
    F.voices.play(braceCues(g, k, roll));
    if (g === 'paving' || g === 'grass') F.stir.kick(g, p, 0.3 + k * 0.6, v.x, v.z, true);
  }
}
