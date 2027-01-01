import type { RideChassis } from '../../twowheel/chassis.ts';
import { clamp } from '../../twowheel/model.ts';
import type { Car } from '../../vehicle.ts';
import { damageReport } from '../api.ts';
import type { Stage, Wreck } from '../state.ts';
import { Feel } from './feel.ts';
import type { Rides as Hook } from './hook.ts';
import { frameFromHealth, noHarm, readHarm } from './rules.ts';

interface Host { ride?: { vehicle: unknown; lean: number; fallen: boolean } | null; life?: { lives?: { get(v: Car): { rules?: { scale?: number } | null } | undefined } } }

const IN_MISSION = 0.5;

export class Rides implements Hook {
  private stage: Stage;
  private v: Car | null = null;
  private c: RideChassis | null = null;
  private w: Wreck | null = null;
  private feel: Feel | null = null;
  private harm = noHarm();
  private felt = false;
  private rev = -1; private key = NaN;
  private stepped = false;
  private idle = 0;
  private laid = 0; private shown = 0;

  constructor(stage: Stage) { this.stage = stage; }

  private get host() { return this.stage.ctx.services.vehicles as unknown as Host | undefined; }

  mend(w: Wreck) { if (w === this.w) this.drop(); }

  drop() {
    if (this.v && this.laid && this.v.pitch === this.shown) this.v.pitch -= this.laid;
    this.v = this.c = this.w = this.feel = null; this.felt = this.stepped = false; this.rev = -1; this.key = NaN; this.laid = this.idle = 0;
  }

  step(c: RideChassis, dt: number, v: number, drive: number, brake: number, rolling: boolean, health: number) {
    const car = c.owner as Car | undefined;
    if (!car?.spec) return null;
    const w = damageReport(car) as Wreck | null;
    if (!w && car.health >= 80) { if (this.v) this.drop(); return null; }
    if (car !== this.v || c !== this.c || w !== this.w) {
      this.drop();
      this.v = car; this.c = c; this.w = w; this.feel = new Feel(car.id);
    }
    if (c.moved) this.feel!.rest();
    if (!this.sync(car, w)) { this.feel!.rest(); return null; }
    this.stepped = true;
    return this.feel!.step(c, dt, v, drive, brake, rolling, health);
  }

  private sync(car: Car, w: Wreck | null) {
    const k = this.stage.ctx.services.activities?.active ? IN_MISSION : 1;
    const immune = this.host?.life?.lives?.get(car)?.rules?.scale === 0;
    let key = car.health * 1000 + k * 7 + (immune ? 3 : 0), rev = 0;
    if (w) {
      rev = w.rev; key += (w.engine || 0) * 31;
      for (let i = 0; i < 4; i++) key += ((w.wheels[i] || 0) * 11 + (w.tyres[i] || 0) * 17) * (i + 1.3);
      for (let i = 0; i < 8; i++) key += (w.zones[i] || 0) * (i + 2.1);
    }
    if (rev === this.rev && key === this.key) return this.felt;
    this.rev = rev; this.key = key;
    if (immune) return (this.felt = false);
    const h = this.harm;
    if (w) {
      const shown = w.own?.bike as { fork: number; aside: number; stays: number } | undefined;
      readHarm(w, car.spec, car.health, car.id, h, !!shown || w.own?.bikeride === true);
      if (shown) h.frame = Math.max(frameFromHealth(car.health), 0.8 * Math.max(shown.fork, Math.abs(shown.aside), Math.abs(shown.stays)), w.engine || 0);
      if (w.own && (w.wheels[0] > 0 || w.wheels[1] > 0 || w.wheels[2] > 0 || w.wheels[3] > 0)) w.own.bikeride = true;
    } else {
      h.front = h.rear = h.flatF = h.flatR = 0; h.frame = frameFromHealth(car.health); h.side = Math.abs(car.id) % 2 ? 1 : -1;
    }
    return (this.felt = this.feel!.set(h, k));
  }

  frame(dt: number) {
    const v = this.v, c = this.c, F = this.feel;
    if (!v || !c || !F) return;
    if (v.alive === false || v.chassis !== c || (this.w && damageReport(v) !== this.w)) { this.drop(); return; }
    this.idle = this.stepped ? 0 : this.idle + dt; this.stepped = false;
    const R = this.host?.ride;
    if (!this.felt || !R || R.vehicle !== v || R.fallen || this.idle > 0.1) { if (this.idle > 0.1) F.rest(); return; }
    v.roll = clamp(R.lean + F.rock, -0.85, 0.85);
    v.steer = clamp(c.steer + F.bars, -0.6, 0.6);
    const base = this.laid && v.pitch === this.shown ? v.pitch - this.laid : v.pitch;
    this.laid = F.nod; v.pitch = this.shown = base + F.nod;
  }
}
