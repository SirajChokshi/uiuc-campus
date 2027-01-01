import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import { addPart, peace, type PeacePart } from '../peaceful-own/seam.ts';
import { guardEvents, mayHarm } from './block.ts';
import { Guard, type Step } from './guard.ts';
import { asides } from './people.ts';

let guard: Guard | null = null, host: Ctx | null = null, awake: Iterable<Vehicle> | null = null;
let hooked: Set<(dt: number) => void> | null = null;
const last = (dt: number) => { if (awake) for (const v of awake) guardVehicle(v, dt); };
const keepLast = () => {
  if (!hooked) return;
  let end: unknown;
  for (const f of hooked) end = f;
  if (end === last) return;
  hooked.delete(last);
  hooked.add(last);
};

const part: PeacePart = {
  name: 'impact',
  init(ctx, fleet) {
    guardEvents(ctx.events);
    if (host !== ctx || !guard) guard = new Guard(ctx);
    asides.ctx = ctx;
    host = ctx;
    peace.guard = guard.guard;
    awake = (fleet as { awake?: Iterable<Vehicle> } | null)?.awake ?? null;
    const before = ctx.physics?.beforeStep, after = ctx.physics?.afterStep;
    if (!awake || !before || !after) return;
    hooked?.delete(last);
    hooked = before;
    before.add(last);
    after.add(keepLast);
    keepLast();
    const F = fleet as { beforeStep?(dt: number): void };
    if (F.beforeStep) {
      const step = F.beforeStep.bind(F);
      F.beforeStep = (dt) => { step(dt); keepLast(); last(dt); };
    }
  },
  update() { keepLast(); guard?.frame(); },
};

export function startGuard(ctx: Ctx, fleet: unknown) {
  if (mayHarm()) return;
  addPart(part);
  if (!guard || host !== ctx) part.init(ctx, fleet);
}

export function guardVehicle(v: Vehicle, dt: number) {
  if (peace.guard && !mayHarm()) peace.guard(v, dt);
}

const step: Step = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
export function railStep(v: Vehicle, x: number, y: number, z: number, yaw: number, speed: number) {
  if (!guard || mayHarm()) return null;
  step.x = x; step.y = y; step.z = z; step.yaw = yaw; step.speed = speed;
  return guard.rail(v, step) ? step : null;
}

export const occupied = (v: Vehicle, x: number, y: number, z: number, yaw: number) => !!guard && guard.occupied(v, x, y, z, yaw);

export const heldBack = (v: object) => !!guard?.holds(v);

export default part;
