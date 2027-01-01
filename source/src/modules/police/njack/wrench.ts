

import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle, VehicleDoor } from '../../vehicles/api.ts';
import { clamp, dist } from '../nav.ts';
import type { Host, Officer } from '../tactics/host.ts';

export const RATTLE = 0.22, TUG = 0.75;

export function openness(arrest: number, t: number) {
  if (arrest < RATTLE) return 0;
  const k = clamp((arrest - RATTLE) / (0.95 - RATTLE), 0, 1), u = (t % TUG) / TUG;
  const tug = u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7;
  return clamp(0.3 + 0.6 * k + 0.22 * tug * (1 - 0.5 * k), 0.25, 1);
}

interface Hand { c: Officer; door: VehicleDoor; t: number; tugs: number; rattled: boolean; open: number }

export class Wrench {
  private ctx: Ctx;
  private h: Host;
  private v: Vehicle | null = null;
  private hands: Hand[] = [];
  constructor(ctx: Ctx, h: Host) {
    this.ctx = ctx; this.h = h;
    ctx.events.on('police:level', (e) => { if (!e.level) this.drop(); });
  }

  get on() { return this.hands.length > 0; }

  private world(v: Vehicle, x: number, z: number): [number, number] {
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return [v.position.x + x * c + z * s, v.position.z - x * s + z * c];
  }

  update(dt: number) {
    const h = this.h, P = this.ctx.services.player, v = P.mode === 'drive' ? P.vehicle : null;
    if (this.v && (v !== this.v || h.arrest <= 0 || Math.abs(this.v.speed) > 3)) this.drop(v === this.v && Math.abs(this.v.speed) > 3);
    if (!v || h.arrest <= 0 || Math.abs(v.speed) > 3 || !v.doors || v.size.z >= 7 || h.indoors) return;
    if (!this.v) {
      if (v.doors.busy || P.boarding) return;
      this.v = v;
    }
    this.hands = this.hands.filter((g) => {
      const keep = g.c.state === 'chase' && g.c.wait <= 0 && h.cops.includes(g.c) && dist(g.c.position.x, g.c.position.z, v.position.x, v.position.z) < 4;
      if (!keep) this.let(v, g);
      return keep;
    });
    if (this.hands.length < 2) this.recruit(v);
    for (const g of this.hands) this.work(v, g, dt);
  }

  private recruit(v: Vehicle) {
    const front = v.doors!.list.filter((d) => d.row === 0 && d.seats.length && d.id !== 'bus');
    for (const c of this.h.cops) {
      if (this.hands.length >= 2) return;
      if (c.state !== 'chase' || c.wait > 0 || this.hands.some((g) => g.c === c) || Math.abs(c.position.y - v.position.y) > 1.5) continue;
      for (const d of front) {
        if (this.hands.some((g) => g.door.side === d.side)) continue;
        const [x, z] = this.world(v, d.outside.x, d.outside.z);
        if (dist(x, z, c.position.x, c.position.z) > 1.8) continue;
        this.hands.push({ c, door: d, t: 0, tugs: 0, rattled: false, open: 0 });
        break;
      }
    }
  }

  private work(v: Vehicle, g: Hand, dt: number) {
    const S = this.ctx.services, d = g.door, side = d.side === 'left' ? -1 : 1, main = d.seats[0] === 'driver';
    const [hx, hz] = this.world(v, d.handle.x, d.handle.z), at = { x: hx, y: v.position.y + d.handle.y, z: hz };
    if (!g.rattled) {
      g.rattled = true;
      S.audio?.play(main ? 'door_locked' : 'knock', { at, volume: 0.9 });
      g.c.ch.oneShot?.('shove', { seconds: 0.6, upper: false });
    }
    const share = this.h.arrest - (main ? 0 : 0.15);
    if (share < RATTLE && !g.open) return;
    g.t += dt;
    const k = openness(Math.max(share, RATTLE), g.t);
    g.open = k;
    v.doors!.set(d.seats[0], k);
    const n = Math.floor(g.t / TUG) + 1;
    if (n > g.tugs) {
      g.tugs = n;
      if (main) {
        S.audio?.play('cloth', { at, volume: 1 });
        if (n % 2 === 0) S.audio?.play('impact_soft', { at, volume: 0.5 });
        S.player.cameraAccent?.({ side: side * 0.12, fov: -1.5, seconds: 0.35 });
        this.ctx.input.rumble?.(0.25 + 0.3 * this.h.arrest, 120);
      }
      if (n % 2 === 1) g.c.ch.oneShot?.('shove', { seconds: 0.7, upper: false });
    }
  }

  move(c: Officer, dt: number) {
    if (!this.hands.length) return false;
    const g = this.hands.find((q) => q.c === c), v = this.v;
    if (!g || !v || c.state !== 'chase' || c.wait > 0) return false;
    const d = g.door, o = c.position, side = d.side === 'left' ? -1 : 1;
    const swing = d.motion === 'swing' ? clamp(g.open * 1.6, 0, 1) : 0;
    const lx = Math.abs(d.center.x) + 0.5 + 0.15 * swing, lz = d.handle.z + (d.hinge.z + d.length + 0.35 - d.handle.z) * swing;
    const [tx, tz] = this.world(v, side * lx, lz), l = dist(o.x, o.z, tx, tz), step = Math.min(l, 2.2 * dt);
    if (l > 0.03) {
      const nx = o.x + ((tx - o.x) / l) * step, nz = o.z + ((tz - o.z) / l) * step;
      if (this.h.obs.free(nx, nz, 0.25)) { o.x = nx; o.z = nz; o.y = this.h.groundY(nx, nz, o.y); }
    }
    const [fx, fz] = this.world(v, d.seat.x * (1 - swing * 0.5) + d.center.x * 0.3, d.center.z);
    c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(yawFromDir(fx - o.x, fz - o.z) - c.yaw), -8 * dt, 8 * dt));
    c.speed = 0; c.path = null; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0;
    this.h.anim(c, l > 0.6 ? 'walk' : 'interact', l > 0.6 ? 2 : 0);
    c.ch.lean?.(0, g.open ? 0.8 : 0.3);
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw;
    c.ch.update(dt);
    return true;
  }

  private let(v: Vehicle, g: Hand) {
    if (g.open) v.doors?.set(g.door.seats[0], 0);
    g.open = 0;
    g.c.repath = 0;
  }

  private handOver(v: Vehicle, d: VehicleDoor) {
    const P = this.ctx.services.player, since = this.ctx.time;
    if (P.boarding !== 'exit') return;
    const right = (P.position.x - v.position.x) * Math.cos(v.yaw) - (P.position.z - v.position.z) * Math.sin(v.yaw) > 0;
    if (right !== (d.side === 'right')) return;
    v.doors?.use(d.seats[0], { entering: false, seconds: 1.2, sound: false, progress: () => (P.boarding === 'exit' && this.ctx.time - since < 4 ? 0.5 : 1.2) });
  }

  drop(fled = false) {
    const v = this.v;
    if (!v) return;
    for (const g of this.hands) {
      if (fled && g.open) g.c.ch.oneShot?.('stumble', { seconds: 0.8, upper: false });
      if (g.open && this.h.bust) this.handOver(v, g.door);
      this.let(v, g);
    }
    this.hands = []; this.v = null;
  }
}
