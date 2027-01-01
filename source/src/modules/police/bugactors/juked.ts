import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { block, inside, meets } from '../footcops/detour.ts';
import type { FootCops } from '../footcops/index.ts';
import type { Runner } from '../footcops/steps.ts';
import { dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { Juke } from './juke.ts';

export interface Hunt {
  readonly feet: FootCops;
  readonly footwork: { off: number };
  readonly breath: { on: boolean };
  readonly tackle: { now: { c: Officer } | null };
  lazy: boolean;
  track(dt: number): void;
  reset(): void;
  stride(c: Officer, gap: number, resting: boolean, dt: number): number;
}

export function juked(T: Hunt, ctx: Ctx, h: Host, tackler: () => Officer | null) {
  const d = { x: 0, y: 0, z: 0 }, at = { x: 0, y: 0, z: 0 };
  const J = new Juke<Runner>({
    cops: () => h.cops as Runner[],
    can: (ax, az, bx, bz, y) => {
      const l = dist(ax, az, bx, bz);
      if (l < 0.05) return true;
      if (!h.obs.free(bx, bz, 0.35, false) || h.obs.crosses(ax, az, bx, bz, false) || Math.abs(h.groundY(bx, bz, y) - y) > 0.6) return false;
      d.x = (bx - ax) / l; d.z = (bz - az) / l; at.x = ax; at.y = y + 0.6; at.z = az;
      const hit = ctx.physics.raycast(at, d, l, GROUP.static | GROUP.prop);
      if (hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) return false;
      for (const v of ctx.services.vehicles?.near(bx, bz, 6) ?? []) {
        const b = block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.35);
        if (!inside(b, ax, az) && meets(b, ax, az, d.x, d.z, l) < l) return false;
      }
      return true;
    },
    ground: (x, z, y) => h.groundY(x, z, y),
    exempt: (c) => c === T.tackle.now?.c || T.feet.busy(c),
    gesture: (c, g, seconds) => { c.ch.oneShot?.(g, { seconds, upper: g === 'shake_head' }); },
    show: (c, dt) => {
      if (c.speed > 0.4) h.anim(c, c.speed > 5.8 ? 'sprint' : c.speed > 2.6 ? 'run' : 'walk', c.speed); else h.anim(c, 'idle');
      c.ch.object.position.set(c.position.x, c.position.y, c.position.z); c.ch.object.rotation.y = c.yaw;
      c.ch.update(dt);
    },
    scuff: (c) => { ctx.services.fx?.burst('dust', c.position, { count: 5 }); },
  });
  ctx.events.on('player:traverse', (e) => {
    if (!h.wanted.level) return;
    const p = ctx.services.player;
    J.vault(p.position, -Math.sin(p.yaw), -Math.cos(p.yaw), e.height, e.kind === 'mantle');
  });
  const stride = T.stride.bind(T), track = T.track.bind(T), reset = T.reset.bind(T);
  let hooked = false;
  T.track = (dt) => {
    track(dt);
    const feet = T.feet;
    if (!hooked) {
      hooked = true;
      const pre = feet.stride.pre.bind(feet.stride);
      feet.stride.pre = (c, dt) => (J.slips.size > 0 && J.move(c, dt)) || pre(c, dt);
    }
    const p = ctx.services.player, w = h.wanted;
    const live = p.mode === 'foot' && h.everSeen && !h.indoors && !w.searching && !w.gaveUp && !h.lostTrail && T.footwork.off < 0 && !T.lazy && !feet.scuffle.busy;
    J.update(dt, w.level, live, !!T.tackle.now, T.breath.on, p.position, p.velocity.x, p.velocity.z);
  };
  T.stride = (c, gap, resting, dt) => {
    const s = stride(c, gap, resting, dt);
    return c === tackler() || c === T.tackle.now?.c ? s : s * J.pace(c as Runner);
  };
  T.reset = () => { J.reset(); reset(); };
  return J;
}
