import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { block, inside, meets } from '../footcops/detour.ts';
import { covered } from '../footcops/porch.ts';
import type { Runner, Stride } from '../footcops/steps.ts';
import { dist } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import { joins, Stairway, type Climber, type Floor } from './stairway.ts';

const FLOOR = GROUP.static | GROUP.ground, SOLID = GROUP.static | GROUP.prop, DOWN = { x: 0, y: -1, z: 0 };

export function stoops(ctx: Ctx, h: Host, stride: Stride) {
  const ph = ctx.physics, o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 };
  const F: Floor = {
    floor: (x, y, z) => {
      o.x = x; o.y = y + 0.5; o.z = z;
      const hit = ph.raycast(o, DOWN, 1.1, FLOOR);
      return hit && hit.dist > 0.01 && hit.normal.y > 0.6 ? hit.point.y : NaN;
    },
    open: (ax, az, bx, bz, y) => {
      const l = dist(ax, az, bx, bz);
      if (l < 0.02) return true;
      d.x = (bx - ax) / l; d.z = (bz - az) / l; o.y = y + 1.05;
      for (let i = -1; i <= 1; i += 2) {
        o.x = ax - d.z * i * 0.18; o.z = az + d.x * i * 0.18;
        const w = ph.raycast(o, d, l, SOLID);
        if (w && w.dist > 0.01 && w.normal.y < 0.6) return false;
      }
      return true;
    },
    ground: (x, z, y) => h.groundY(x, z, y),
    free: (x, z) => h.obs.free(x, z, 0.45),
    covered: (x, z) => covered(h.obs, x, z),
  };
  const player = () => ctx.services.player;
  const way = new Stairway({
    F,
    get player() { return player(); },
    known: () => h.known,
    indoors: () => h.indoors,
    findPath: (ax, az, bx, bz) => h.obs.findPath(ax, az, bx, bz, 0.4, 1.5, 3000),
    straight: (c) => {
      const q = player().position, at = c.position, far = dist(at.x, at.z, q.x, q.z);
      if (far > 14) return !!stride.known(q.x, q.z);
      return !ctx.services.vehicles?.near((at.x + q.x) / 2, (at.z + q.z) / 2, 4).length && joins(F, at, q);
    },
    above: (x, y, z, top) => {
      const hit = ph.raycast({ x, y: top + 0.4, z }, DOWN, Math.max(0.1, top + 0.4 - y), FLOOR);
      return hit && hit.dist > 0.01 && hit.normal.y > 0.6 && hit.point.y - y < 1.4 ? hit.point.y : NaN;
    },
    parked: (ax, az, bx, bz) => {
      const l = dist(ax, az, bx, bz) || 1;
      return (ctx.services.vehicles?.near((ax + bx) / 2, (az + bz) / 2, l / 2 + 4) ?? []).some((v) => {
        const b = block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.3);
        return !inside(b, ax, az) && meets(b, ax, az, (bx - ax) / l, (bz - az) / l, l) < l;
      });
    },
    show: (c: Climber, pose, dt) => {
      const r = c as unknown as Runner;
      if (pose === 'move') h.anim(r, c.speed > 2.6 ? 'run' : 'walk', c.speed); else h.anim(r, pose);
      r.ch.object.position.set(c.position.x, c.position.y, c.position.z); r.ch.object.rotation.y = c.yaw;
      r.ch.update(dt);
    },
  });
  let stamp = -1;
  return {
    way,
    move(c: Runner, dt: number) {
      if (stamp !== ctx.time) { stamp = ctx.time; way.update(dt); way.forget(h.cops as unknown as Climber[]); }
      return !stride.hopping(c) && way.move(c as unknown as Climber, dt);
    },
    planned(c: Runner) { way.planned(c as unknown as Climber); },
  };
}
