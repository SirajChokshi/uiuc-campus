import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ridersKept } from '../peaceful-borrow/borrow.ts';
import { startHeight } from '../ground.ts';
import type { Agent, Sim } from '../sim.ts';
import type { Chauffeur } from './api.ts';
import { Chauffeurs } from './fleet.ts';
import { swingIn, type Box } from './kerb.ts';

interface Bound { a: Agent; own: boolean; was: { driver: Vehicle['driver']; kinematic: boolean } }
interface Host<C extends Bound> {
  cars: Map<Vehicle, C>;
  wrecks: Map<Vehicle, unknown>;
  crew: { release(v: Vehicle, keep?: boolean): boolean };
  fit(a: Agent, v: Vehicle): void;
  bind(a: Agent, v: Vehicle, own: boolean, was: Bound['was']): C;
  surface(x: number, z: number, nearY?: number): number;
}
interface Lot { parking?: { near?(x: number, z: number, r: number): { x: number; z: number; yaw: number; kind: string; stall?: string }[] } }

const SOLID = /bollard|barrier|planter|gate|kiosk|shelter|statue/;

export function chauffeur<C extends Bound>(ctx: Ctx, sim: Sim, host: Host<C>): Chauffeur {
  const S = ctx.services;
  const holds = new Set<{ off: () => void; until: number }>();
  const sweep = () => { for (const h of holds) if (ctx.time > h.until) { h.off(); holds.delete(h); } };
  return new Chauffeurs(sim, {
    agent: (v) => host.cars.get(v)?.a ?? null,
    usable: (v) => v.driver !== 'player' && !ridersKept(v) && v.kind !== 'bike' && v.kind !== 'scooter' && v.health > 0 && S.vehicles.all.includes(v),
    take(v, make) {
      host.crew.release(v, true);
      host.wrecks.delete(v);
      const a = make();
      host.fit(a, v);
      a.y = v.position.y;
      host.bind(a, v, false, { driver: v.driver, kinematic: v.kinematic ?? false });
      return a;
    },
    hold(b, secs) {
      sweep();
      const V = S.vehicles;
      if (!V?.reserve) return () => {};
      const { x, z, yaw } = b.stop, fx = -Math.sin(yaw), fz = -Math.cos(yaw), back = swingIn(b.off);
      const off = V.reserve({ path: [[x - fx * back, z - fz * back], [x + fx * 3, z + fz * 3]], r: 0.6 });
      const h = { off, until: secs ? ctx.time + secs : Infinity };
      holds.add(h);
      return () => { if (holds.delete(h)) off(); };
    },
  }, () => ({
    height: (lane, s, x, z) => startHeight(host.surface, lane, s, x, z),
    ways: () => S.world?.carriageways?.(),
    parked(x, z, r, out: Box[]) {
      const V = S.vehicles;
      if (!V) return out;
      for (const v of V.all) {
        const p = v.position;
        if (Math.abs(p.x - x) > r || Math.abs(p.z - z) > r || Math.abs(v.speed) > 1 || v.size.x < 1) continue;
        const a = host.cars.get(v)?.a;
        if (a && !a.parked && !a.mood?.resting) continue;
        out.push({ x: p.x, z: p.z, y: p.y, dx: -Math.sin(v.yaw), dz: -Math.cos(v.yaw), hw: v.size.x / 2, hl: v.size.z / 2, ref: v });
      }
      if (V.parkingReady && !V.parkingReady(x, z, Math.min(r, 30))) {
        try {
          for (const s of (V as Lot).parking?.near?.(x, z, r) ?? []) {
            if (s.kind === 'bike' || s.kind === 'scooter') continue;
            out.push({ x: s.x, z: s.z, dx: -Math.sin(s.yaw), dz: -Math.cos(s.yaw), hw: 1, hl: s.kind === 'bus' || s.kind === 'truck' ? 5 : 2.5 });
          }
        } catch {   }
      }
      return out;
    },
    props(x, z, r, out) {
      const p = S.player;
      if (p && !p.vehicle && Math.abs(p.position.x - x) < r && Math.abs(p.position.z - z) < r) out.push({ x: p.position.x, z: p.position.z, dx: 0, dz: -1, hw: 0.35, hl: 0.35, afoot: true });
      for (const p of S.world?.propsNear?.(x, z, r) ?? []) {
        if (SOLID.test(p.kind)) out.push({ x: p.x, z: p.z, dx: 0, dz: -1, hw: p.radius ?? 0.3, hl: p.radius ?? 0.3 });
        else if (/hydrant/.test(p.kind)) out.push({ x: p.x, z: p.z, dx: 0, dz: -1, hw: 2, hl: 2, soft: true });
      }
    },
  }));
}
