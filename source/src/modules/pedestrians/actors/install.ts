import { Vector3 } from 'three/webgpu';
import { inPolygon } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { PedestriansService } from '../api.ts';
import { directable, directed } from '../nfollow/direct.ts';
import type { Sim } from '../sim.ts';
import type { View } from '../view.ts';
import { Cast } from './cast.ts';
import { shielded, type Sight } from './cover.ts';
import { fitHandover } from './handover.ts';
import { keepPersona, settled, useLooks, useRedraw } from './persona.ts';
import { doorway, rider } from './rider.ts';
import { watchBrawl } from '../entry-pal/brawl.ts';

type Lively = Character & {
  lookAt?(at: V3 | null): void;
  oneShot?(anim: Anim | null, opts?: { seconds?: number; upper?: boolean }): number;
  impact?(from: V3, strength?: number): void;
};
const DOWN = { x: 0, y: -1, z: 0 };
const fullOf = (a: Agent) => (a.view as { full?: Lively | null } | null)?.full ?? null;

function cameraSight(ctx: Ctx, sim: Sim): Sight {
  const v = new Vector3(), cam = ctx.camera, o = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
  return {
    sees(x, y, z) {
      cam.updateMatrixWorld();
      const e = cam.matrixWorld.elements;
      o.x = e[12]; o.y = e[13]; o.z = e[14];
      let framed = false;
      for (const h of [0.1, 1, 1.8]) {
        v.set(x, y + h, z).applyMatrix4(cam.matrixWorldInverse);
        if (v.z > -0.05) continue;
        v.applyMatrix4(cam.projectionMatrix);
        if (Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.25) { framed = true; break; }
      }
      if (!framed) return false;
      const dx = x - o.x, dz = z - o.z, flat = Math.hypot(dx, dz);
      if (flat < 4) return true;
      const blocked = (h: number) => {
        const dy = y + h - o.y, l = Math.hypot(flat, dy);
        dir.x = dx / l; dir.y = dy / l; dir.z = dz / l;
        return !!ctx.physics.raycast(o, dir, l - 0.4, GROUP.static);
      };
      if (sim.focus.inside) return !blocked(1.6) || !blocked(0.5);
      const sx = (dz / flat) * 0.6, sz = (-dx / flat) * 0.6;
      return !(shielded(sim, o.x + sx, o.z + sz, x + sx, z + sz) && shielded(sim, o.x - sx, o.z - sz, x - sx, z - sz) && blocked(1.7));
    },
  };
}

export function installActors(ctx: Ctx, svc: PedestriansService, sim: Sim, view: View) {
  const s = ctx.services, mask = GROUP.static | GROUP.prop;
  let cast: Cast | null = null;
  const fight = watchBrawl(ctx, sim.focus);
  const looking = new Set<Lively>();
  const release = (a: Agent) => { const c = fullOf(a); if (c && looking.delete(c)) c.lookAt?.(null); view.release(a); keepPersona(a); };
  useLooks(() => s.characters);
  useRedraw((a) => view.release(a));
  const wheels = new WeakMap<object, unknown>();
  fitHandover(svc, sim);
  svc.spawnActor = (at, yaw, opts) => {
    fitHandover(svc, sim);
    try { if (opts?.appearance) opts = settled(opts); } catch (e) { console.warn('[actors]', e); }
    cast ??= new Cast(sim, ctx.rng('actors'), {
      slice: 2, brawl: fight.brawl,
      sight: cameraSight(ctx, sim),
      buildings: (x, z, r) => ctx.geo.buildingsNear(x, z, r),
      doorway: (v, seat, index) => (s.vehicles?.status?.(v)?.flipped ? null : doorway(s.characters, v, seat, index)),
      sound: (name, at) => s.audio?.play(name, { at, volume: 0.7 }),
      drawn: (a) => { const h = a.view as { full?: unknown; crowd?: number | null } | null; return !!h && (!!h.full || (h.crowd ?? null) !== null); },
      stoop: (x, y, z) => {
        const hit = ctx.physics.raycast({ x, y: y + 1.5, z }, DOWN, 1.8, GROUP.static | GROUP.ground);
        return hit && hit.normal.y > 0.5 ? hit.point.y : undefined;
      },
      wall: (x, y, z, dx, dz, reach) => {
        const hit = ctx.physics.raycast({ x, y: y + 0.4, z }, { x: dx, y: 0, z: dz }, reach, GROUP.static);
        return hit ? hit.dist : Infinity;
      },
      route: (a, b) => s.world?.route(a, b, 'walk') ?? [],
      vehicle: () => s.player?.vehicle ?? null,
      open: (ax, az, bx, bz, y) => {
        const d = Math.hypot(bx - ax, bz - az), dir = { x: (bx - ax) / d, y: 0, z: (bz - az) / d };
        return ![0.35, 0.8, 1.3].some((h) => ctx.physics.raycast({ x: ax, y: y + h, z: az }, dir, d, GROUP.static | GROUP.prop));
      },
      exists: (v) => !!s.vehicles?.all.includes(v),
      clip: (anim) => s.characters?.clipInfo?.(anim) ?? null,
      release,
      gesture: (a, anim, seconds, whole) => { const c = fullOf(a); return c?.oneShot?.(anim, { seconds, upper: !whole }) || 0; },
      jolt: (a, from) => fullOf(a)?.impact?.(from, 0.8),
      inside: () => {
        const b = sim.focus.building;
        if (!b) return null;
        return { key: `${b.id}/${s.interiors?.inside?.level ?? 0}`, contained: (x, z) => inPolygon(b.polygon, x, z) };
      },
      freeInside: (x, z) => {
        const f = s.interiors?.inside ? s.interiors.freeSpot?.([x, z]) : null;
        return f ? { x: f.at[0], y: f.y, z: f.at[1] } : null;
      },
      clearInside: (ax, az, bx, bz, y) => {
        const d = Math.hypot(bx - ax, bz - az);
        if (d < 1e-3) return true;
        const dir = { x: (bx - ax) / d, y: 0, z: (bz - az) / d };
        return !ctx.physics.raycast({ x: ax, y: y + 0.55, z: az }, dir, d, mask) && !ctx.physics.raycast({ x: ax, y: y + 1.3, z: az }, dir, d, mask);
      },
      seat: (v, look, seat, index, climb, who) => rider(s.characters, v, look, seat, index, climb, who),
    });
    try { return directable(cast.spawn(at, yaw, opts?.appearance && s.characters?.resolve ? { ...opts, appearance: s.characters.resolve({ outfit: 'casual', ...opts.appearance }) } : opts), () => ctx.time); } catch (e) { console.warn('[actors] spawnActor', e); return null; }
  };
  const wheel = new WeakMap<object, unknown>();
  return (dt: number) => {
    fight.hear();
    fitHandover(svc, sim);
    if (!cast) return;
    fight.update(dt);
    cast.update(dt, s.vehicles?.all ?? []);
    for (const c of looking) if (!c.object.parent) { c.lookAt?.(null); looking.delete(c); }
    for (const a of cast.list) {
      const v = a.driving ? a.vehicle : null;
      if (v && (wheel.get(v) !== a || wheels.get(v) !== a.appearance)) { wheel.set(v, a); wheels.set(v, a.appearance); s.characters?.setDriver?.(v, a.appearance); }
      const c = fullOf(a.body);
      if (!c?.lookAt) continue;
      const gaze = directed(a.body, ctx.time) ?? a.gaze;
      if (gaze) { c.lookAt(gaze); looking.add(c); } else if (looking.delete(c)) c.lookAt(null);
    }
  };
}
