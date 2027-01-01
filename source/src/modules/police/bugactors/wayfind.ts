import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { block, inside, type Block } from '../footcops/detour.ts';
import { covered } from '../footcops/porch.ts';
import type { Runner, Stride } from '../footcops/steps.ts';
import { dist } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import { Guide, type Built, type Led } from './guide.ts';

const FLOOR = GROUP.static | GROUP.ground, SOLID = GROUP.static | GROUP.prop, DOWN = { x: 0, y: -1, z: 0 };
type Crew = Runner & { car: { d: { x: number; z: number; hl: number } } | null };

export function wayfind(ctx: Ctx, h: Host, stride: Stride, busy: (c: Runner) => boolean) {
  const ph = ctx.physics, o = { x: 0, y: 0, z: 0 }, d = { x: 0, y: 0, z: 0 }, R = (c: Led) => c as unknown as Crew;
  const B: Built = {
    floor: (x, y, z) => {
      o.x = x; o.y = y + 0.55; o.z = z;
      const hit = ph.raycast(o, DOWN, 1.2, FLOOR);
      return hit && hit.dist > 0.01 && hit.normal.y > 0.6 ? hit.point.y : NaN;
    },
    open: (ax, az, bx, bz, y) => {
      const l = dist(ax, az, bx, bz);
      if (l < 0.02) return true;
      d.x = (bx - ax) / l; d.z = (bz - az) / l;
      for (let i = -1; i <= 1; i += 2) {
        o.x = ax - d.z * i * 0.2; o.z = az + d.x * i * 0.2; o.y = y + (i < 0 ? 0.9 : 1.2);
        const w = ph.raycast(o, d, l, SOLID);
        if (w && w.dist > 0.01 && Math.abs(w.normal.y) < 0.6) return false;
      }
      return true;
    },
    ground: (x, z, y) => h.groundY(x, z, y),
    free: (x, z, r) => h.obs.free(x, z, r, false),
    wet: (x, z) => covered(h.obs, x, z) && !h.obs.inBuilding(x, z),
    route: (ax, az, bx, bz) => h.obs.findPath(ax, az, bx, bz, 0.4, 2, 2000),
    parked: (x, z, r) => {
      const bs: Block[] = [];
      for (const v of ctx.services.vehicles?.near(x, z, r) ?? []) if (Math.abs(v.speed) < 2.5) bs.push(block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.4));
      return (px, pz) => { for (const b of bs) if (Math.abs(px - b.x) < b.hl + b.hw && Math.abs(pz - b.z) < b.hl + b.hw && inside(b, px, pz)) return true; return false; };
    },
  };
  const guide = new Guide({
    B,
    player: () => ctx.services.player,
    indoors: () => h.indoors,
    home: (c) => { const k = R(c).car?.d; return k ? { x: k.x, z: k.z, near: k.hl + 1 } : null; },
    waiting: (c) => stride.stranded(R(c)),
    rouse: (c) => stride.rouse(R(c)),
    exempt: busy as (c: Led) => boolean,
    pace: (c) => h.sprint * (c.timer > 0 ? 0.6 : 0.85),
    giveUp: (c) => {
      const r = R(c), p = c.position;
      if (!stride.visible(p.x, p.y, p.z)) { h.dropCop(r); return; }
      r.car = null; r.state = h.wanted.level ? 'chase' : 'leave'; r.path = null; r.repath = 0; r.stuck = 0; r.age = 0;
    },
    show: (c, pose, dt) => {
      const r = R(c);
      if (pose === 'move') h.anim(r, c.speed > 5.8 ? 'sprint' : c.speed > 2.6 ? 'run' : 'walk', c.speed); else h.anim(r, pose);
      r.ch.object.position.set(c.position.x, c.position.y, c.position.z); r.ch.object.rotation.y = c.yaw;
      r.ch.update(dt);
    },
  });
  let stamp = -1;
  const sees = h.obs.sees.bind(h.obs);
  h.obs.sees = (x, z, tx, tz) => {
    if (sees(x, z, tx, tz)) return true;
    if (!guide.knows) return false;
    const q = ctx.services.player.position;
    if (tx !== q.x || tz !== q.z || dist(x, z, tx, tz) >= 40) return false;
    for (const c of h.cops) if (c.position.x === x && c.position.z === z) return B.open(x, z, tx, tz, c.position.y + 0.5);
    return false;
  };
  const planned = stride.planned.bind(stride);
  stride.planned = (c) => { planned(c); if (guide.knows) guide.planned(c as unknown as Led); };
  return {
    guide,
    move(c: Runner, dt: number) {
      if (stamp !== ctx.time) { stamp = ctx.time; guide.update(dt, h.cops as unknown as Led[]); }
      return !stride.hopping(c) && guide.move(c as unknown as Led, dt);
    },
  };
}
