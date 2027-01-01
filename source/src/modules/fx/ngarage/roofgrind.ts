import { GROUP } from '../../../core/physics.ts';
import type { Car, Run } from '../driving/drive.ts';
import { looseOf, ramp } from '../driving/model.ts';
import { C, GREEN, type RGB } from '../effects.ts';
import { CHIP, HIT, MODE, TILE } from '../pool.ts';
import type { Fx } from '../system.ts';

const DOWN = { x: 0, y: -1, z: 0 }, from = { x: 0, y: 0, z: 0 };
const TRIM: RGB = [0.07, 0.07, 0.075], GLASS: RGB = [0.32, 0.4, 0.42], GRIT: RGB = [0.45, 0.44, 0.42];

export function roofGrind(s: Fx, c: Car, r: Run) {
  if (!r.dynamic || r.speed < 2.5 || c.wheels.length === 2 || (!r.mine && r.dist > 50)) return;
  const v = c.v, q = v.object.quaternion, upY = 1 - 2 * (q.x * q.x + q.z * q.z);
  if (upY > 0.5) return;
  const upX = 2 * (q.x * q.y - q.w * q.z), upZ = 2 * (q.y * q.z + q.w * q.x), { x: W, y: H, z: L } = v.size;
  from.x = v.position.x + upX * H * 0.5; from.y = v.position.y + upY * H * 0.5; from.z = v.position.z + upZ * H * 0.5;
  const reach = Math.abs(upY) * H * 0.5 + Math.sqrt(Math.max(0, 1 - upY * upY)) * W * 0.5;
  const hit = s.ctx.physics.raycast(from, DOWN, reach + 0.3, GROUP.ground | GROUP.static);
  if (!hit || hit.normal.y < 0.6) return;

  const fx = s.fx, gy = hit.point.y, cx = from.x, cz = from.z, speed = r.speed, tx = c.vx / speed, tz = c.vz / speed;
  const k = ramp(2.5, 18, speed), lod = Math.max(0.5, fx.density) * (r.mine ? 1 : 0.6);
  const along = Math.abs(tx * r.fx + tz * r.fz), across = Math.abs(tx * r.fz - tz * r.fx);
  const halfL = (along * L + across * W) * 0.32, halfW = (across * L + along * W) * 0.42;
  const hard = c.surf.kind === 'hard' || c.surf.kind === 'turf' || Math.abs(gy - r.g) > 0.5;
  if (!hard && c.surf.kind === 'water') return;

  if (hard) {
    s.counts.scrape++;
    const burst = 0.75 + 0.25 * Math.sin(fx.now * 23) * Math.sin(fx.now * 9.1 + 2);
    const n = Math.min(60, fx.n((220 + k * 560) * burst * lod * (1 - 0.5 * s.wet) * r.dt));
    fx.spawned.sparks += n;
    for (let i = 0; i < n; i++) {
      const tail = i % 3 === 2, side = tail ? fx.sym(1) : i % 3 ? 1 : -1, a = (tail ? -1 : fx.r(-1, 0.8)) * halfL, lag = fx.rand() * r.dt;
      const x = cx + tx * a - tz * side * halfW - c.vx * lag, z = cz + tz * a + tx * side * halfW - c.vz * lag;
      const p = fx.s.reset().at(x, gy + 0.08, z).color(1, fx.r(0.38, 0.55), fx.r(0.1, 0.2)).to(1, 0.45, 0.3);
      const carry = speed * fx.r(0.3, 0.95), o = fx.r(0.5, 3.5) * side, w = fx.r(0.04, 0.06);
      p.vel(tx * carry - tz * o, fx.r(0.3, 3.2), tz * carry + tx * o);
      p.mode = MODE.streak; p.tile = TILE.streak; p.size(w, w * 0.6); p.stretch = Math.min(0.04, 0.55 / (speed + 4)); p.life = fx.r(0.25, 0.65);
      p.gravity = 9.8; p.drag = 0.6; p.glow = 4 + s.dark * 3.5; p.fadeIn = 0; p.fadeOut = 0.5; p.floor = gy + 0.02; p.hit = HIT.bounce; p.bounce = 0.4;
      fx.soft.spawn(p);
    }
    if (fx.rand() < r.dt * 24) {
      const side = fx.rand() < 0.5 ? 1 : -1;
      const p = fx.s.reset().at(cx - tz * side * halfW, gy + 0.15, cz + tx * side * halfW).vel(c.vx, 0, c.vz).color(C.spark[0], C.spark[1], C.spark[2], 0.5).size(1 + k * 0.8);
      p.tile = TILE.glow; p.life = 0.08; p.glow = 1.6; p.fadeIn = 0; p.fadeOut = 0.2;
      fx.soft.spawn(p);
    }
  }

  const d = Math.min(6, fx.n((hard ? 16 + k * 20 : 20 + k * 30) * lod * (hard || c.surf.kind === 'snow' ? 1 : 1 - 0.7 * s.wet) * r.dt));
  fx.spawned.dust += d;
  for (let i = 0; i < d; i++) {
    const o = fx.sym(1) * halfW, lag = fx.rand() * r.dt;
    const p = fx.puff(cx - tx * halfL - tz * o - c.vx * lag, gy + 0.3, cz - tz * halfL + tx * o - c.vz * lag, gy + 0.25, hard ? GRIT : c.surf.color, hard ? 0.12 : 0.26);
    p.vel(c.vx * 0.6 - tz * o * 0.5, fx.r(0.2, 0.7), c.vz * 0.6 + tx * o * 0.5).size(0.8, fx.r(1.6, 2.4) * (0.8 + k * 0.4));
    p.life = fx.r(0.8, 1.3); p.drag = 1.8; p.gravity = -0.15; p.mode = MODE.sheet; p.stretch = 2; p.rot = p.spin = 0;
    fx.loosen(p, 0.5);
  }

  if (fx.chips.fill > 0.7) return;
  const b = Math.min(8, fx.n((8 + k * 24) * lod * r.dt));
  fx.spawned.debris += b;
  for (let i = 0; i < b; i++) {
    const side = i & 1 ? 1 : -1, a = fx.r(-1, 0.5) * halfL, glass = fx.rand() < 0.5;
    const x = cx + tx * a - tz * side * halfW, z = cz + tz * a + tx * side * halfW;
    const p = hard ? fx.chip(x, gy + 0.15, z, gy, glass ? CHIP.shard : CHIP.chunk, glass ? GLASS : TRIM, fx.r(0.02, 0.045))
      : fx.chip(x, gy + 0.15, z, gy, CHIP.chunk, looseOf(c.surf).blades && fx.rand() < 0.5 ? fx.pick(GREEN) : c.surf.bits ?? c.surf.color, fx.r(0.03, 0.06));
    const carry = fx.r(0.3, 0.8), o = fx.r(0.5, 2.5) * side;
    p.vel(c.vx * carry - tz * o, fx.r(0.8, 2.8), c.vz * carry + tx * o); p.rest = fx.r(2, 5);
    fx.chips.spawn(p);
  }
}
