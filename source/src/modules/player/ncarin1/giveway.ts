import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import { contact } from '../tumble/choice.ts';

const CREEP = 0.3;
const GENTLE = 1.8, FAST = 3.5;

interface Way { car: Vehicle; ox: number; oz: number; left: number; pace: number }
const ways = new WeakMap<Body, Way>();

export function giveWay(ctx: Pick<Ctx, 'services'>, b: Body, free: boolean, dt: number) {
  const f = b.feet, all = ctx.services.vehicles;
  if (!free || !b.grounded || !all) { ways.delete(b); return; }
  let w = ways.get(b);
  if (w && (w.left -= dt) <= 0) { ways.delete(b); w = undefined; }
  for (const car of all.near(f.x, f.z, 10)) {
    if (car.kind === 'bike' || car.kind === 'scooter' || (Math.abs(car.speed) < CREEP && !car.body?.isDynamic())) continue;
    if (Math.abs(f.y - car.position.y) > 0.6) continue;
    const c = contact(car, f);
    if (c.speed < CREEP || c.speed >= FAST || c.exit <= 0.05 || c.ahead < -0.6 || c.ahead > 0.45 + Math.min(c.speed, 8) * 0.25) continue;
    const eye = { x: f.x, y: f.y + 0.8, z: f.z }, look = 0.6 + Math.min(c.speed, 8) * 0.35;
    const pinned = !b.clearLine(eye, { x: f.x + c.ax * look, y: eye.y, z: f.z + c.az * look });
    if (!pinned && c.speed >= GENTLE) continue;
    let ox = c.ox, oz = c.oz;
    if (w?.car === car) { ox = w.ox; oz = w.oz; }
    else {
      const span = car.size.x + 0.9, open = (s: number, d: number) => b.clearLine(eye, { x: f.x + ox * s * d, y: eye.y, z: f.z + oz * s * d });
      if (!open(1, c.exit) && open(-1, span - c.exit)) { ox = -ox; oz = -oz; }
    }
    const pace = Math.min(Math.min(5, Math.max(2, 1.2 + c.speed * 1.2)), (w?.car === car ? w.pace : 0) + 25 * dt), have = b.vel.x * ox + b.vel.z * oz;
    ways.set(b, { car, ox, oz, left: 0.5, pace });
    if (have < pace) { b.vel.x += ox * (pace - have); b.vel.z += oz * (pace - have); }
    return;
  }
}
