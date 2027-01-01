import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { block, inside } from '../footcops/detour.ts';
import type { Runner } from '../footcops/steps.ts';
import { dist } from '../nav.ts';
import type { Host } from '../tactics/host.ts';
import { Evasion, type Dodger, type Threat } from './evade.ts';

export function sidestep(ctx: Ctx, h: Host, busy: (c: Dodger) => boolean) {
  const t: Threat = { x: 0, y: 0, z: 0, yaw: 0, speed: 0, hw: 1, hl: 2 };
  let from: Vehicle | null = null;
  return new Evasion({
    busy,
    threat: (x, z) => {
      const p = ctx.services.player, v = p.mode === 'drive' ? p.vehicle : null;
      if (!v || Math.abs(v.speed) < 4 || v.size.x < 1.2 || dist(x, z, v.position.x, v.position.z) > Math.max(26, Math.abs(v.speed) * 1.2 + 5)) return null;
      from = v; t.x = v.position.x; t.y = v.position.y; t.z = v.position.z; t.yaw = v.yaw; t.speed = v.speed; t.hw = v.size.x / 2; t.hl = v.size.z / 2;
      return t;
    },
    can: (ax, az, bx, bz, y) => {
      if (!h.obs.free(bx, bz, 0.4) || h.obs.crosses(ax, az, bx, bz, false) || Math.abs(h.groundY(bx, bz, y) - y) > 0.8) return false;
      const l = dist(ax, az, bx, bz) || 1, hit = ctx.physics.raycast({ x: ax, y: y + 0.9, z: az }, { x: (bx - ax) / l, y: 0, z: (bz - az) / l }, l + 0.3, GROUP.static | GROUP.prop);
      if (hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) return false;
      return !ctx.services.vehicles.near(bx, bz, 6).some((v) => v !== from && inside(block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.35), bx, bz));
    },
    ground: (x, z, y) => h.groundY(x, z, y),
    start: (c, how, seconds) => {
      const r = c as unknown as Runner, clip: Anim = how === 'leap' ? (c.id % 2 ? 'leap_left' : 'leap_right') : how;
      h.anim(r, 'idle');
      r.ch.oneShot?.(clip, { seconds: seconds + (how === 'roll' ? 0.15 : 0.05), upper: false });
      ctx.services.audio?.play('jump', { at: c.position, volume: 0.5 });
    },
    show: (c: Dodger, lift, dt) => {
      const r = c as unknown as Runner, o = c.position;
      r.ch.object.position.set(o.x, o.y + lift, o.z); r.ch.object.rotation.y = c.yaw; r.ch.update(dt);
    },
  });
}
