import { Vector3 } from 'three';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { Car } from '../vehicle.ts';
import { bodyFor, heroOf } from '../occupant.ts';
import { seeThrough } from './cabin.ts';

const p = new Vector3();

export class Guest {
  private ctx: Ctx;
  private car: Car | null = null;
  private body: Character | null = null;
  private of: unknown = null;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  update(dt: number) {
    const S = this.ctx.services, P = S.player, v = P?.mode === 'ride' && P.vehicle && !S.transit?.riding ? P.vehicle as Car : null;
    const car = v?.cabin && v.alive && v.kind !== 'bus' && seeThrough(v.model) && S.characters ? v : null;
    if (car !== this.car) {
      this.body?.object.removeFromParent(); this.body?.dispose(); this.body = null;
      this.car?.cabin?.release(this); this.car = car; this.of = null;
    }
    const cabin = car?.cabin;
    if (!car || !cabin) return;
    if (this.of !== cabin.seats) {
      this.of = cabin.seats;
      const s = cabin.claim(this, 'fare');
      if (s && !this.body) { this.body = bodyFor(S.characters, heroOf(S.characters, this.ctx.config.seed, P.character)); this.body.play('drive', 0); this.body.update(1.5); }
      if (s) cabin.sit(this.body!.object, s, { who: this }); else this.body?.object.removeFromParent();
    }
    if (!this.body?.object.parent) return;
    this.body.update(dt);
    this.body.object.visible = this.body.object.getWorldPosition(p).setY(p.y + 1.15).distanceTo(this.ctx.camera.position) > 0.8;
  }
}
