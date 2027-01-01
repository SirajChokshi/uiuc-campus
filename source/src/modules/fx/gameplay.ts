import { yawForward } from '../../core/geo.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import type { GameEvents } from '../../core/types.ts';
import { onceSeated } from '../vehicles/nsound/ignition.ts';
import type { Ambient } from './ambient.ts';
import { cheers } from './nhome/festive.ts';
import { fightFx } from './brawl.ts';
import { C } from './effects.ts';
import { dusty, landOn } from './njump/footing.ts';
import { Tumble } from './ncarin2/tumble.ts';
import { markRepaired, startsOver } from './fire/restart.ts';
import type { Fx } from './system.ts';
import type { VehicleFx } from './vehicles.ts';

export class Gameplay {
  private s: Fx;
  private lastHit = -1;

  constructor(s: Fx, cars: VehicleFx, ambient: Ambient) {
    this.s = s;
    const { ctx, fx } = s;
    const on = <K extends keyof GameEvents>(k: K, f: (e: GameEvents[K]) => void) => { for (const n of k === 'ped:hit' ? [k, 'ped:struck' as K] : [k])
      ctx.events.on(n, (e) => { try { f(e); } catch (err) { console.warn(`[fx] ${k}`, err); } }); };

    on('vehicle:crash', (e) => { if (cars.crash(e) > 0.2) ambient.shake(e.x, e.z); });
    on('vehicle:wrecked', (e) => e.vehicle && cars.wrecked(e.vehicle));
    on('vehicle:repaired', (e) => { if (e.vehicle && e.health > 0) { markRepaired(e.vehicle, e.health); if (startsOver(e.vehicle)) cars.restart(e.vehicle); } });
    on('vehicle:enter', (e) => e.vehicle && !onceSeated(ctx, e, () => cars.started(e.vehicle)) && cars.started(e.vehicle));
    on('player:teleport', () => ambient.reset());
    const sweep = () => { fx.soft.clear(); fx.chips.clear(); fx.shared?.sweep(); };
    on('interior:enter', sweep);
    on('interior:unload', sweep);
    on('interior:exit', () => ambient.reset());

    on('activity:end', (e) => {
      if (!e.success) return;
      s.defer(() => { if (cheers(e.activity?.kind)) this.celebrate(); });
    });

    const fought = fightFx(s);
    on('ped:hit', (e) => {
      const pl = ctx.services.player;
      const base = e.ped?.position;
      const x = e.x ?? base?.x, z = e.z ?? base?.z;
      if (x === undefined || z === undefined || !s.near(x, z)) return;
      let y = e.y ?? base?.y ?? s.ground(x, z);
      const floor = base?.y ?? s.floor(x, y, z);
      if (y - floor < 0.6) y = floor + 1.25;
      const src = e.vehicle?.position ?? pl?.position;
      let dx = x - (src?.x ?? x), dz = z - (src?.z ?? z);
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const car = e.vehicle ?? (e.byPlayer ? pl?.vehicle : null);
      const force = car ? Math.min(1, 0.3 + Math.abs(e.speed ?? car.speed) / 15) : 0;
      this.lastHit = ctx.time;
      const at = { x: x - dx * 0.25, y, z: z - dz * 0.25 };
      s.defer(() => { if (!s.claimed('dust', at, 3) && !(e.byPlayer && !car && ctx.time - fought.at < 0.1)) fx.hit(at, { x: dx, y: 0, z: dz }, 0.5 + force); });
    });

    const tumble = new Tumble(ctx);
    on('player:damaged', (e) => {
      const pl = ctx.services.player;
      if (!pl || !(e.amount > 0) || pl.vehicle || ctx.time - this.lastHit < 0.2) return;
      if (/fall|drown|fire|burn|starv/i.test(e.source ?? '') || Tumble.fell(e.source)) return;
      this.lastHit = ctx.time;
      const [dx, dz] = yawForward(pl.yaw), p = pl.position;
      const show = () => fx.hit({ x: p.x + dx * 0.3, y: p.y + 1.3, z: p.z + dz * 0.3 }, { x: -dx, y: 0, z: -dz }, Math.min(1, 0.3 + e.amount / 30));
      if (e.source === 'fight') s.defer(() => { if (ctx.time - fought.at >= 0.1) show(); }); else show();
    });

    on('player:attack', (e) => {
      const pl = ctx.services.player;
      if (!pl) return;
      const [dx, dz] = yawForward(e.yaw ?? pl.yaw);
      const o = { x: e.x ?? pl.position.x, y: pl.position.y + 1.3, z: e.z ?? pl.position.z };
      s.defer(() => {
        if (ctx.time - this.lastHit < 0.25) return;
        const hit = ctx.physics.raycast(o, { x: dx, y: 0, z: dz }, 1.3, GROUP.static | GROUP.prop | GROUP.vehicle);
        if (!hit) return;
        const n = hit.normal, at = { x: hit.point.x + n.x * 0.08, y: hit.point.y, z: hit.point.z + n.z * 0.08 };
        s.auto('dust', at, { count: 3, dir: { x: n.x, y: n.y + 0.2, z: n.z }, scale: 0.25, rgb: C.concrete });
      });
    });

    on('player:step', (e) => this.step(e.speed, e.surface));
    on('player:land', (e) => {
      const pl = ctx.services.player;
      if (!pl || s.indoors || e.speed < 3) return;
      const speed = tumble.impact(e.speed);
      const at = { x: pl.position.x, y: pl.position.y, z: pl.position.z }, k = Math.min(1.5, speed / 8);
      s.defer(() => {
        const surf = s.surface(at.x, at.z, e.surface);
        if (surf.kind === 'water' || s.wet > 0.4) s.auto('splash', at, { count: Math.ceil(14 * k), scale: 0.7 * k, floor: at.y, film: surf.kind !== 'water' });
        else landOn(s, surf, at, speed);
      });
    });
  }

  private celebrate() {
    const s = this.s, pl = s.ctx.services.player;
    if (!pl) return;
    const p = pl.position;
    const [fx_, fz] = yawForward(pl.cameraYaw ?? pl.yaw), rx = -fz, rz = fx_;
    const car = pl.vehicle, spread = car ? car.size.x / 2 + 0.8 : 1.6, ahead = s.indoors ? 0.8 : 2.5;
    const vel = { x: pl.velocity?.x ?? 0, y: 0, z: pl.velocity?.z ?? 0 };
    const n = Math.round(140 * Math.max(0.5, s.fx.density));
    for (const side of [-1, 1]) {
      let dx = rx * spread * side + fx_ * ahead, dz = rz * spread * side + fz * ahead;
      if (s.indoors) {
        const l = Math.hypot(dx, dz), hit = s.ctx.physics.raycast({ x: p.x, y: p.y + 0.8, z: p.z }, { x: dx / l, y: 0, z: dz / l }, l + 0.3, GROUP.static);
        if (hit) { const k = Math.max(0, hit.dist - 0.3) / l; dx *= k; dz *= k; }
      }
      const at: V3 = { x: p.x + dx, y: p.y + 0.8, z: p.z + dz };
      s.fx.emit('confetti', at, { count: n, dir: { x: -rx * side * 0.25, y: 1, z: -rz * side * 0.25 }, scale: s.indoors ? 0.6 : car ? 1.3 : 0.9, velocity: vel, floor: s.floor(at.x, at.y, at.z) });
    }
  }

  private step(speed: number, key?: string) {
    const s = this.s, pl = s.ctx.services.player;
    if (!pl || s.indoors || pl.mode !== 'foot' || speed < 1) return;
    const p = pl.position, surf = s.surface(p.x, p.z, key);
    const at = { x: p.x + s.fx.sym(0.12), y: p.y, z: p.z + s.fx.sym(0.12) };
    if (surf.kind === 'water') s.fx.emit('splash', at, { count: 8, scale: 0.6, floor: p.y });
    else if (s.wet > 0.3 && surf.kind === 'hard') s.fx.emit('splash', at, { count: speed > 5 ? 6 : 3, scale: 0.4, alpha: 0.7, stream: true, film: true, floor: p.y });
    else if (dusty(surf) && speed > 5 && (s.wet < 0.3 || surf.kind === 'snow')) s.fx.emit('dust', at, { count: s.fx.n(surf.dust * 2.5), scale: 0.35, rgb: surf.color, alpha: 0.8, stream: true, floor: p.y });
  }
}
