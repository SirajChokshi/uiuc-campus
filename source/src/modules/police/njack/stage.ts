import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../nav.ts';
import { sayAs } from '../people-cops/speakers.ts';
import type { Station } from '../stations.ts';
import type { Cruiser as Car, Host, Officer } from '../tactics/host.ts';
import { Arrest, type Kind } from './arrest.ts';
import { hullAcross, within, type V3 } from './ground.ts';
import { pairOf, type Pair } from './pair.ts';

interface Bust { t: number; stage: number; done: boolean }
interface Force extends Host {
  bust: Bust | null;
  cars: (Car & { crew: number })[];
  cops: (Officer & { car: Car | null })[];
  tac: { feet: { scuffle: { floor(): boolean } } };
  deploy(c: Car): void;
  release(b: Bust): Promise<void>;
}

export class Arrests {
  private ctx: Ctx;
  private h: Force;
  readonly act: Arrest;
  private spot: (Station & { words: string }) | null = null;
  private busy = false;

  constructor(ctx: Ctx, host: Host, pair: Pair | undefined = pairOf(ctx)) {
    this.ctx = ctx;
    const h = (this.h = host as Force), S = ctx.services;
    const hulls = (x: number, z: number, r: number) => S.vehicles.near(x, z, r);
    const wall = (a: V3, b: V3) => {
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
      if (l < 0.05) return false;
      const hit = ctx.physics.raycast(a, { x: dx / l, y: dy / l, z: dz / l }, l, GROUP.static | GROUP.prop);
      return !!hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6;
    };
    const wet = (x: number, y: number, z: number) => S.world?.surfaceAt?.(x, z, y) === 'water';
    this.act = new Arrest({
      player: () => S.player, chars: () => S.characters, eye: () => ctx.camera.position,
      cops: () => h.cops, cars: () => h.cars, hulls,
      height: (x, z, y) => h.groundY(x, z, y),
      can: (ax, az, bx, bz, y) => {
        const l = dist(ax, az, bx, bz), by = h.groundY(bx, bz, y);
        if (Math.abs(by - y) > 0.4 + l * 0.25 || !h.obs.free(bx, bz, 0.3) || !h.obs.clear(ax, az, bx, bz, 0.2, true) || wet(bx, by, bz)) return false;
        if (hullAcross(hulls((ax + bx) / 2, (az + bz) / 2, l / 2 + 8), ax, az, bx, bz, 0.25)) return false;
        return !wall({ x: ax, y: y + 0.9, z: az }, { x: bx, y: by + 0.9, z: bz }) && !wall({ x: ax, y: y + 0.45, z: az }, { x: bx, y: by + 0.45, z: bz });
      },
      sees: (a, b) => {
        if (!h.obs.sees(a.x, a.z, b.x, b.z) || wall(a, b)) return false;
        const l = dist(a.x, a.z, b.x, b.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        if (hullAcross(hulls(mx, mz, l / 2 + 8).filter((v) => v.size.y > 1.2), a.x, a.z, b.x, b.z, 0.2)) return false;
        return !(S.nature?.treesNear?.(mx, mz, l / 2 + 1) ?? []).some((t) => {
          const u = Math.max(0, Math.min(1, ((t.x - a.x) * (b.x - a.x) + (t.z - a.z) * (b.z - a.z)) / (l * l || 1)));
          return dist(t.x, t.z, a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u) < 0.9;
        });
      },
      anim: (c, a, s) => h.anim(c as Officer, a, s),
      deploy: (c) => h.deploy(c as Car),
      say: (t) => sayAs(h, this.act.lead, () => h.say('Officer', t, true)),
      sound: (n, at, volume) => S.audio?.play(n, { at, volume }),
      letGoHere: (at) => !this.busy && !S.homes?.current && h.obs.free(at.x, at.z, 0.3) && Math.abs(at.y - ctx.geo.height(at.x, at.z)) < 1.5 && !wet(at.x, at.y, at.z)
        && !hulls(at.x, at.z, 8).some((v) => within(v, at.x, at.z, 0)),
      clear: (x, z, r, draw) => {
        if (draw) S.pedestrians?.spectacle?.(x, z, 8);
        return S.pedestrians?.keepOut?.(x, z, r) ?? (() => {});
      },
      rng: ctx.rng('police-arrests'),
      pair,
    });
  }

  begin(level: number, fine: number, rode: Vehicle | null): Kind | undefined {
    const S = this.ctx.services, h = this.h;
    this.end();
    if (h.indoors || !S.player.lead?.()) return undefined;
    this.busy = !!S.activities?.active;
    const pinned = h.tac.feet.scuffle.floor();
    let on = false;
    try { on = this.act.begin(level, fine, rode, pinned); } catch (e) { console.warn('[police] arrest', e); this.act.end(); }
    if (!on) return pinned ? 'takedown' : undefined;
    return this.act.kind ?? undefined;
  }

  banner(fine: number) {
    if (!this.act.here) return false;
    this.ctx.services.hud?.banner(fine ? 'Ticketed' : 'Warning', fine ? `Fined $${fine}` : 'Let off this once');
    return true;
  }

  hold(b: Bust, dt: number) {
    if (!this.act.scene) return false;
    let over = true;
    const I = this.ctx.input;
    if (this.act.skippable && I.pressed('interact')) this.act.skip();
    try { over = this.act.update(dt); } catch (e) { console.warn('[police] arrest', e); this.end(); return false; }
    if (b.stage !== 0) return false;
    if (!over) return true;
    if (!this.act.here || this.ctx.services.player.dead) { b.t = 3; return false; }
    const P = this.ctx.services.player;
    this.spot = { name: '', at: [P.position.x, P.position.z], yaw: P.yaw, words: this.act.farewell() };
    this.end();
    for (const c of this.h.cars) if (c.mode !== 'patrol') { c.mode = 'leave'; c.age = 0; c.repath = 0; c.d.setPath([]); }
    for (const c of this.h.cops) if (c.state !== 'down') { c.state = c.car ? 'return' : 'leave'; c.age = 0; c.repath = 0; c.path = null; c.wait = 0; }
    b.stage = 2; b.t = 0; b.done = false;
    void this.h.release(b);
    return true;
  }

  move(c: Officer, dt: number) { return this.act.scene !== null && this.act.move(c, dt); }

  leave() { this.end(); const s = this.spot; this.spot = null; return s; }

  private end() { this.act.end(); }
}
