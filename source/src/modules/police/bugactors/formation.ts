import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { block, inside, meets } from '../footcops/detour.ts';
import type { FootCops } from '../footcops/index.ts';
import { covered } from '../footcops/porch.ts';
import type { Runner } from '../footcops/steps.ts';
import { dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';
import type { Squad } from '../tactics/runners.ts';
import { Pack } from './pack.ts';
import { Ring, type Member } from './ring.ts';

const WATCH: Anim[] = ['guard', 'interact', 'talk', 'hands_on_hips'];

export interface Pursuit {
  readonly squad: Squad<Officer>;
  readonly feet: FootCops;
  readonly footwork: { off: number };
  readonly breath: { on: boolean };
  readonly tackle: { now: { c: Officer } | null };
  lazy: boolean;
  stride(c: Officer, gap: number, resting: boolean, dt: number): number;
}

export function formation(T: Pursuit, ctx: Ctx, h: Host, tackler: () => Officer | null) {
  const feet = T.feet, S = T.squad, d = { x: 0, y: 0, z: 0 }, at = { x: 0, y: 0, z: 0 };
  const R = (c: unknown) => c as Runner;
  const wet = (x: number, y: number, z: number) => ctx.services.world?.surfaceAt?.(x, z, y) === 'water';
  const sent = () => tackler() ?? T.tackle.now?.c ?? null;
  const open = (ax: number, az: number, bx: number, bz: number, y: number) => {
    if (!h.obs.free(bx, bz, 0.35) || h.obs.crosses(ax, az, bx, bz, false) || Math.abs(h.groundY(bx, bz, y) - y) > 0.8 || wet(bx, y, bz)) return false;
    const l = dist(ax, az, bx, bz);
    if (l < 0.05) return true;
    d.x = (bx - ax) / l; d.z = (bz - az) / l; at.x = ax; at.y = y + 0.9; at.z = az;
    const hit = ctx.physics.raycast(at, d, l, GROUP.static | GROUP.prop);
    if (hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6) return false;
    const near = ctx.services.vehicles?.near((ax + bx) / 2, (az + bz) / 2, l / 2 + 6);
    if (near) for (const v of near) {
      const b = block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.4);
      if (!inside(b, ax, az) && meets(b, ax, az, d.x, d.z, l) < l) return false;
    }
    return true;
  };
  const exempt = (c: unknown) => feet.busy(R(c)) || feet.stride.stranded(R(c));
  const live = () => {
    const p = ctx.services.player, w = h.wanted;
    if (!w.level || p.mode !== 'foot' || h.indoors || w.searching || w.gaveUp || !h.everSeen || h.lostTrail || T.footwork.off >= 0 || feet.scuffle.busy) return false;
    const { x, y, z } = p.position;
    if (dist(h.known[0], h.known[1], x, z) > 4) return false;
    return (p.grounded === false || Math.abs(y - h.groundY(x, z, y)) < 0.45) && !covered(h.obs, x, z) && !wet(x, y, z);
  };

  const stride = T.stride.bind(T);
  const pack = new Pack<Runner>({
    open, exempt,
    clear: (ax, az, bx, bz) => h.obs.free(bx, bz, 0.4, false) && h.obs.clear(ax, az, bx, bz, 0.4),
    tackler: () => R(sent()),
  });
  const ring = new Ring({
    cops: () => h.cops,
    player: () => ctx.services.player,
    live: () => h.cops.length > 1 && !T.breath.on && !T.tackle.now && live(),
    can: open,
    ground: (x, z, y) => h.groundY(x, z, y),
    exempt: (c) => c === sent() || exempt(c),
    pace: (c, gap, dt) => h.sprint * stride(R(c), gap, c.timer > 0, dt),
    show: (c: Member, pose, dt) => {
      const r = R(c);
      if (pose === 'move') h.anim(r, c.speed > 5.8 ? 'sprint' : c.speed > 2.6 ? 'run' : 'walk', c.speed);
      else h.anim(r, pose === 'grab' ? 'interact' : WATCH[c.id % WATCH.length]);
      r.ch.object.position.set(c.position.x, c.position.y, c.position.z); r.ch.object.rotation.y = c.yaw;
      r.ch.update(dt);
    },
  });

  const reset = S.reset.bind(S);
  S.reset = () => { reset(); pack.reset(); ring.reset(); };
  S.update = (dt, level, list, pressing) => {
    const p = ctx.services.player, on = list.length > 1 && live();
    pack.update(dt, level, list as Runner[], on, pressing, T.lazy, p.position, p.velocity.x, p.velocity.z, h.sprint);
    ring.update(dt);
    S.sent = pack.sent;
    for (const c of S.jobs.keys()) if (!pack.posts.has(R(c))) S.jobs.delete(c);
    for (const [c, q] of pack.posts) {
      const j = S.jobs.get(c);
      if (j) { j.role = q.role; j.t = q.t; } else S.jobs.set(c, { role: q.role, at: null, t: q.t });
    }
  };
  T.stride = (c, gap, resting, dt) => pack.pace(R(c), stride(c, gap, resting, dt), h.sprint);
  const pre = feet.stride.pre.bind(feet.stride);
  feet.stride.pre = (c, dt) => {
    if (ring.has(c) && ring.move(c, dt)) return true;
    if (pre(c, dt)) return true;
    pack.steer(c, dt);
    return false;
  };
  return { pack, ring };
}
