import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { block, inside, meets } from '../footcops/detour.ts';
import type { FootCops } from '../footcops/index.ts';
import type { Runner } from '../footcops/steps.ts';
import { dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { WrongFoot } from './wrongfoot.ts';

export interface Hunted {
  readonly feet: FootCops;
  readonly footwork: { off: number };
  readonly tackle: { now: { c: Officer } | null };
}

export function footing(T: Hunted, ctx: Ctx, h: Host, shaken: () => boolean) {
  const feet = T.feet, d = { x: 0, y: 0, z: 0 }, at = { x: 0, y: 0, z: 0 };
  const W = new WrongFoot<Runner>({
    cops: () => h.cops as Runner[],
    can: (ax, az, bx, bz, y) => {
      const l = dist(ax, az, bx, bz);
      if (!h.obs.free(bx, bz, 0.4) || !h.obs.clear(ax, az, bx, bz, 0.4) || Math.abs(h.groundY(bx, bz, y) - y) > 0.5 + l * 0.1) return false;
      if (ctx.services.world?.surfaceAt?.(bx, bz, y) === 'water') return false;
      if (l < 0.05) return true;
      d.x = (bx - ax) / l; d.z = (bz - az) / l; at.x = ax; at.y = y + 0.9; at.z = az;
      const hit = ctx.physics.raycast(at, d, l, GROUP.static | GROUP.prop);
      if (hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) return false;
      for (const v of ctx.services.vehicles?.near((ax + bx) / 2, (az + bz) / 2, l / 2 + 6) ?? []) {
        const b = block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.4);
        if (!inside(b, ax, az) && meets(b, ax, az, d.x, d.z, l) < l) return false;
      }
      return true;
    },
    ground: (x, z, y) => h.groundY(x, z, y),
    exempt: (c) => c === T.tackle.now?.c || feet.busy(c),
    gesture: (c, g, seconds) => { c.ch.oneShot?.(g, { seconds, upper: false }); },
    show: (c, pose, dt) => {
      if (c.speed > 0.4) h.anim(c, c.speed > 5.8 ? 'sprint' : c.speed > 2.6 ? 'run' : 'walk', c.speed);
      else h.anim(c, pose ?? 'idle');
      c.ch.object.position.set(c.position.x, c.position.y, c.position.z); c.ch.object.rotation.y = c.yaw;
      c.ch.update(dt);
    },
    scuff: (c) => { ctx.services.fx?.burst('dust', c.position, { count: 5 }); },
  });
  const track = feet.track.bind(feet), reset = feet.reset.bind(feet), move = feet.move.bind(feet);
  feet.track = (dt) => {
    track(dt);
    if (h.wanted.level < 3) return;
    const p = ctx.services.player, w = h.wanted, afoot = p.mode === 'foot' && !h.indoors && !w.gaveUp;
    const off = T.footwork.off >= 0;
    const live = afoot && h.everSeen && !w.searching;
    W.update(dt, live, off, afoot && h.lostTrail && shaken(), p.position, p.velocity.x, p.velocity.z);
  };
  feet.reset = () => { W.reset(); reset(); };
  feet.move = (c, dt) => (W.slips.size > 0 && W.move(c as Runner, dt)) || move(c, dt);
  return W;
}
