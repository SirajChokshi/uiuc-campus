import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Impact } from '../brawl/impact.ts';
import { playerGender, playerVoice } from '../voice/gender.ts';
import type { MeleeOutcome } from './api.ts';
import type { Move } from './rules.ts';

export type Layer = readonly [name: string, volume: number, pitch: number, delay: number];

export function layersFor(m: Move, o: MeleeOutcome, mine: boolean, felt: Impact['felt']): readonly Layer[] {
  if (o === 'blocked') return [['melee_body', mine ? 0.3 : 0.4, mine ? 1.2 : 1.05, 0.01]];
  if (felt.broke) return [['melee_slip', 0.6, 0.8, 0.04]];
  const other = !mine || m.zone === 'body' ? 'melee_knock' : 'melee_body';
  if (o === 'ko') return felt.fought ? [['melee_slip', 0.7, 0.65, 0.05], [other, 0.6, 0.75, 0.015]] : [];
  if (felt.counter) return [['melee_slip', 0.45, 1.25, 0], [other, 0.4, 1.1, 0.01]];
  if (felt.fought && (m.heavy || o === 'knockdown')) return [[other, 0.5, 0.7, 0.012]];
  return [];
}
export const SLIP: readonly Layer[] = [['melee_dodge', 0.9, 1.15, 0], ['melee_slip', 0.6, 1.1, 0.06]];

export class Feel {
  quiet = false;
  private ctx: Ctx;
  private impact: Impact;
  private rng: () => number;
  private later: { t: number; fn: () => void }[] = [];
  constructor(ctx: Ctx, impact: Impact) {
    this.ctx = ctx; this.impact = impact; this.rng = ctx.rng('melee.feel');
    ctx.events.on('melee:slip', () => {
      if (this.quiet) this.lay(SLIP); else this.sound('whoosh_post', 0.6, 1.4);
      this.rumble(0.12, 50);
    });
  }

  private vary(p: number) { return p * (0.95 + this.rng() * 0.1); }
  sound(name: string, volume: number, pitch = 1, at?: V3) {
    if (this.quiet) return;
    const A = this.ctx.services.audio;
    if (A) A.play(name, { volume, pitch: this.vary(pitch), ...(at ? { at: { x: at.x, y: at.y, z: at.z } } : {}), ...(name === 'gasp' && { gender: playerGender(this.ctx.services), voice: playerVoice(this.ctx.services) }) });
  }
  private lay(layers: readonly Layer[]) {
    const A = this.ctx.services.audio;
    if (!A) return;
    for (const [name, volume, pitch, delay] of layers) {
      const go = () => A.play(name, { volume, pitch: this.vary(pitch) });
      if (delay > 0) this.after(delay, go); else go();
    }
  }
  after(t: number, fn: () => void) { this.later.push({ t, fn }); }
  tick(dt: number) {
    if (!this.later.length) return;
    for (let i = this.later.length - 1; i >= 0; i--) if ((this.later[i].t -= dt) <= 0) this.later.splice(i, 1)[0].fn();
  }
  clear() { this.later.length = 0; this.impact.clear(); }

  swing(m: Move, mine: boolean, at: V3) {
    const where = mine ? undefined : at;
    if (!mine) this.sound('swing', 0.55 + m.force * 0.4, m.heavy ? 0.8 : 1.05 - m.force * 0.25, where);
    if (m.heavy) this.sound('whoosh_post', 0.5, 1.2, where);
    if (!mine) this.sound('body_rustle', 0.7, 1, where);
  }
  windup(at: V3) { this.sound('body_rustle', 0.8, 0.9, at); }

  rumble(k: number, ms: number) { this.ctx.input.rumble(Math.min(1, k), ms); }

  hit(m: Move, outcome: MeleeOutcome, k: number, mine: boolean, at: V3, dx: number, dz: number, voiced: boolean) {
    const where = mine ? undefined : at;
    this.impact.hit(m, outcome, k, mine, at, dx, dz);
    const felt = this.impact.felt;
    if (this.quiet) this.lay(layersFor(m, outcome, mine, felt));
    if (outcome === 'blocked') {
      this.sound('block', 0.8, 1, where);
      this.sound('impact_soft', 0.5, 1.25, where);
      this.rumble(mine ? 0.25 : 0.4, 60);
      return;
    }
    const down = outcome !== 'stagger';
    if (!voiced) {
      this.sound(m.heavy || down ? 'punch_heavy' : 'punch', 0.75 + 0.35 * k, m.zone === 'body' ? 0.85 : 1.1 - k * 0.2, where);
    } else if (!mine) this.sound(m.heavy ? 'punch_heavy' : 'punch', 0.7 + 0.5 * k);
    this.sound('impact_soft', 0.35 + 0.6 * k, (m.zone === 'body' ? 0.7 : 0.95) - k * 0.2, where);
    if (down || m.heavy) this.sound('touchdown_soft', 0.9, 0.8, where);
    if (felt.broke) { this.sound('block', 1, 0.7, where); if (!mine) this.sound('gasp', 0.7, 0.9); }
    if (felt.counter) this.sound('whoosh_post', 0.4, 1.6, where);
    const more = (felt.counter ? 0.15 : 0) + (felt.broke ? 0.3 : 0) + (outcome === 'ko' ? 0.2 : 0);
    this.rumble((mine ? 0.18 : 0.32) + k * 0.6 + more, 50 + (k + more) * 130);
  }
  landed(at: V3, ko: boolean) {
    const p = at, late = this.impact.fell(p, ko);
    this.after(0.55 + late, () => {
      this.sound('body_fall', ko ? 1 : 0.8, 1, p);
      if (ko) this.rumble(0.35, 120);
    });
  }
  winded(broke = false) {
    if (!broke) this.after(0.12, () => this.sound('gasp', 0.45, 0.85));
  }
  dodge() { this.sound('body_rustle', 1, 1.15); this.sound('scuff_hard', 0.5, 1.1); this.rumble(0.1, 40); }
  evade(clean: boolean) { this.sound('whoosh_post', clean ? 0.9 : 0.6, clean ? 1.5 : 1.3); this.rumble(clean ? 0.3 : 0.15, clean ? 80 : 50); this.impact.kick({ fov: clean ? 2.5 : 1.2, seconds: 0.3 }); }
}
