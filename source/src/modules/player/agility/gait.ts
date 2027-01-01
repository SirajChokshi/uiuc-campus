import type { AgilePose } from '../../characters/api.ts';
import type { MeleeService } from '../melee/api.ts';
import { mindDoors } from '../bugwalk/rebound.ts';
import type { Brush } from '../feel/brush.ts';
import { Arrival } from './gait-arrive.ts';
import { CarSlip } from './gait-cars.ts';
import { SprintFlow, type Sprinter } from './gait-sprint.ts';
import { PushThrough } from './gait-start.ts';
import type { Host, Part } from './host.ts';

const CALM = 4;

type Walker = Host & Sprinter & { melee: Partial<MeleeService>; stroll?: { going?: boolean } };

class Footing implements Part {
  private h: Walker;
  private start = new PushThrough();
  private sprint: SprintFlow;
  private arrive: Arrival;
  private cars: CarSlip;
  private calm = CALM;

  constructor(h: Walker, pose: AgilePose | null) {
    this.h = h;
    h.gait.reading = this.start;
    this.sprint = new SprintFlow(h.ctx, h);
    this.arrive = new Arrival(h.ctx.physics, h.body.collider, h.ctx.interactions, pose);
    mindDoors(h.ctx, h.body, this.arrive);
    this.cars = new CarSlip(h.ctx.physics, h.body.collider, () => h.ctx.services.vehicles);
    this.cars.join((h.body as unknown as { brushing?: Brush }).brushing);
  }

  private free(dt: number) {
    const h = this.h, m = h.melee;
    const fighting = h.swing >= 0 || !!m?.target || !!m?.hostile?.length || (!!m?.action && m.action !== 'none');
    this.calm = fighting ? 0 : Math.min(CALM, this.calm + dt);
    return this.calm >= CALM && !h.indoors;
  }

  frame(dt: number) {
    const h = this.h, free = this.free(dt);
    this.start.on = free && !h.gait.squared;
    this.arrive.on = free && !((h.ctx.services.police?.level ?? 0) > 0);
    this.cars.on = free && !h.gait.squared && !h.gait.planting && h.jumpBuffer <= 0 && !h.jumps.winding && !h.stroll?.going && !h.wading.deep;
    this.sprint.frame(free, dt);
  }

  reset() { this.start.reset(); this.sprint.reset(); this.arrive.cut(); this.cars.reset(); }
}

export function footing(h: Host, pose: AgilePose | null): Part | null { return new Footing(h as Walker, pose); }
