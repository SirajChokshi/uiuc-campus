import type { Ctx } from '../../../core/types.ts';
import { tornOff, watchTorn } from '../entry-cover/torn.ts';
import { keepRear, shutRear, stepRear } from '../entry-rear/doors.ts';
import { mine, stepMine } from '../entry-hands/mine.ts';
import { hands, stepHands, watchHands } from '../entry-hands/grip.ts';
import { swingRoom } from '../bugenter/swingroom.ts';
import type { Car } from '../vehicle.ts';
import { flingOnBail } from '../ncarin2/fling.ts';
import { keepDoors, type CarDoors, type DoorHost } from './control.ts';
import type { DoorPlan } from './layout.ts';

export class DoorBank implements DoorHost {
  private ctx: Ctx;
  private live: CarDoors[] = [];
  constructor(ctx: Ctx) {
    this.ctx = ctx;
    keepRear(this, ctx);
    keepDoors(this); watchTorn(ctx); watchHands(ctx.camera?.position);
    flingOnBail(ctx);
    ctx.events?.on('player:died', () => { for (const d of this.live) d.close(); shutRear(); });
  }
  start(d: CarDoors) { this.live.push(d); }
  room(v: Car, d: DoorPlan) { return swingRoom(this.ctx.physics, v, d); }
  sound(v: Car, shut: boolean, id?: string) {
    const a = this.ctx.services.audio;
    if (!a || (id && tornOff(v, id))) return;
    const me = this.ctx.services.player, at = me?.vehicle === v || (!!me && me.position.distanceTo(v.position) < 4) ? undefined : v.position;
    if (at && me && me.position.distanceTo(at) > 50) return;
    if (v.kind !== 'bus') a.play(shut ? 'car_door' : 'car_door_open', { at, volume: 0.8 });
    else if (!shut) a.play('bus_door', { at, volume: 0.8 });
  }
  update(dt: number) {
    if (hands.length) stepHands(dt);
    if (mine()) stepMine(dt);
    stepRear(dt);
    for (let i = this.live.length - 1; i >= 0; i--) if (!this.live[i].step(dt)) this.live.splice(i, 1);
  }
}
