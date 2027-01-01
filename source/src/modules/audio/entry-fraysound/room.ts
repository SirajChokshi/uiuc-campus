import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { clamp, smoothstep } from '../dsp.ts';
import type { Voice } from '../mixer.ts';
import type { Bank } from './bank.ts';

export const indoors = (ctx: Ctx) => !!(ctx.services.interiors?.inside || ctx.services.homes?.current);

export class Room {
  private ctx: Ctx; private bank: Bank;
  private bed: Voice | null = null;
  private level = 0; private hold = 0; private look = 0;
  size = 0.3;

  constructor(ctx: Ctx, bank: Bank) { this.ctx = ctx; this.bank = bank; }

  get idle() { return !this.bed && this.hold <= 0; }

  private measure() {
    const p = this.ctx.services.player.position;
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4, hit = this.ctx.physics?.raycast?.({ x: p.x, y: p.y + 1.8, z: p.z }, { x: Math.cos(a), y: 0, z: Math.sin(a) }, 10, GROUP.static);
      sum += hit ? hit.dist : 10;
    }
    this.size = smoothstep(1.5, 8, sum / 4);
  }

  update(dt: number, on: boolean) {
    this.hold = on ? 1.5 : this.hold - dt;
    const want = this.hold > 0 && indoors(this.ctx) ? 1 : 0;
    if (!want && !this.bed) return;
    if (want && (this.look -= dt) <= 0) { this.look = 1.5; this.measure(); }
    this.level = clamp(this.level + (want ? dt / 0.8 : -dt / 1.6));
    const pitch = 1.15 - this.size * 0.3, cut = 900 + this.size * 1600;
    if (!this.bed?.alive) this.bed = this.bank.loop('fray_room', { volume: 0, pitch, cutoff: cut, bus: 'ambience' });
    if (!this.bed) return;
    this.bed.setVolume(this.level); this.bed.setPitch(pitch); this.bed.setCutoff(cut);
    if (!want && this.level <= 0) this.stop();
  }
  stop() { this.bed?.stop(0.3); this.bed = null; this.level = 0; this.hold = 0; this.look = 0; }
}
