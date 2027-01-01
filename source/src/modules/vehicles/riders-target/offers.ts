import { ridersMayBeHit } from '../peaceful-riders/rules.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { EngageOptions, Lendable, MeleePunch, MeleeReply, MeleeRide, MeleeService } from '../../player/api.ts';
import { riderId } from '../riders-shared/mover.ts';
import { knockOff, ownerOf } from '../riders-shared/punch.ts';
import type { Car } from '../vehicle.ts';
import { frameEdge, riderPoint } from './body.ts';
import { drawnRider, punchable } from './who.ts';

const NEAR = 10, FAR = 12, RISE = 3;
const AGAIN = 0.6;
const OPTS: EngageOptions = { crime: true, vehicles: false }, LAWFUL: EngageOptions = { crime: false, vehicles: false };

class RiderOffer implements Lendable, MeleeRide {
  readonly position: V3 = { x: 0, y: 0, z: 0 };
  readonly ride: MeleeRide = this;
  vx = 0; vz = 0;
  seen = 0;
  off: (() => void) | null = null;
  private fresh = true;
  private ctx: Ctx;
  readonly frame: Car;
  private knocked: (v: Car) => void;

  constructor(ctx: Ctx, v: Car, knocked: (v: Car) => void) { this.ctx = ctx; this.frame = v; this.knocked = knocked; }
  get key() { return this.frame; }
  character() { return drawnRider(this.frame, ownerOf(this.frame)); }
  body() { return ownerOf(this.frame)?.actor?.(this.frame) ?? null; }
  lend() { return null; }
  open() { return !!this.off && punchable(this.ctx, this.frame); }
  point(zone: 'head' | 'body', out: V3) {
    const owner = ownerOf(this.frame);
    return riderPoint(this.frame, drawnRider(this.frame, owner), owner?.actor?.(this.frame), zone, out);
  }
  edge(dx: number, dz: number) { return frameEdge(this.frame, this.position.x, this.position.z, dx, dz); }

  update(dt: number) {
    const v = this.frame, p = this.position, owner = ownerOf(v), who = drawnRider(v, owner), actor = owner?.actor?.(v);
    const x0 = p.x, z0 = p.z;
    riderPoint(v, who, actor, 'body', p);
    p.y = v.position.y;
    if (who && who !== v.rider && who.object.parent !== v.object) p.y = Math.min(p.y, who.object.matrixWorld.elements[13] + 0.3);
    const fx = -Math.sin(v.yaw) * v.speed, fz = -Math.cos(v.yaw) * v.speed;
    if (this.fresh) { this.vx = fx; this.vz = fz; this.fresh = false; return; }
    if (dt <= 0) return;
    const vx = (p.x - x0) / dt, vz = (p.z - z0) / dt;
    if (Math.hypot(vx, vz) > 30) { this.vx = fx; this.vz = fz; return; }
    const k = Math.min(1, dt * 15);
    this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k;
  }

  react(h: MeleePunch): MeleeReply {
    if (!this.open()) return 'miss';
    const v = this.frame, actor = ownerOf(v)?.actor?.(v);
    const d = Math.hypot(h.dirX, h.dirZ) || 1;
    const ok = knockOff(this.ctx, v, {
      dirX: h.dirX / d, dirZ: h.dirZ / d, move: h.move, heavy: h.heavy, damage: h.damage, zone: h.zone, x: h.x, y: h.y, z: h.z,
      mover: ownerOf(v)?.mover?.(v) ?? riderId(v),
      ...(actor ? { actor } : {}),
    });
    if (!ok) return 'miss';
    this.knocked(v);
    return 'knockdown';
  }
}

export class RiderOffers {
  private live = new Map<Car, RiderOffer>();
  private rest = new Map<Car, number>();
  private ctx: Ctx | null = null;
  private melee: MeleeService | null = null;
  private tick = 0;

  get size() { return this.live.size; }

  private knocked = (v: Car) => { this.withdraw(v); this.rest.set(v, AGAIN); };
  private withdraw(v: Car) {
    const o = this.live.get(v);
    if (!o) return;
    this.live.delete(v);
    o.off?.();
    o.off = null;
  }
  private clear() { for (const v of this.live.keys()) this.withdraw(v); }

  step = (ctx: Ctx, all: readonly Car[], dt: number) => {
    const P = ctx.services.player, melee = P?.melee ?? null;
    if (ctx !== this.ctx || melee !== this.melee) { this.clear(); this.rest.clear(); this.ctx = ctx; this.melee = melee; }
    if (!ridersMayBeHit() || !P || !melee?.offer || P.mode !== 'foot' || P.dead) { if (this.live.size) this.clear(); return; }
    if (this.rest.size) for (const [v, t] of this.rest) { if (t <= dt) this.rest.delete(v); else this.rest.set(v, t - dt); }
    const me = P.position, n = ++this.tick;
    for (let i = 0; i < all.length; i++) {
      const v = all[i];
      if (!v.spec?.two) continue;
      const dx = v.position.x - me.x, dz = v.position.z - me.z;
      if (dx > FAR || dx < -FAR || dz > FAR || dz < -FAR) continue;
      let o = this.live.get(v);
      const r = o ? FAR : NEAR;
      if (dx * dx + dz * dz > r * r || Math.abs(v.position.y - me.y) > RISE) continue;
      if ((this.rest.size && this.rest.has(v)) || !punchable(ctx, v)) continue;
      if (!o) {
        o = new RiderOffer(ctx, v, this.knocked);
        o.update(0);
        o.off = melee.offer(o, ownerOf(v)?.crime?.(ctx, v) === false ? LAWFUL : OPTS);
        this.live.set(v, o);
      } else o.update(dt);
      o.seen = n;
    }
    if (this.live.size) for (const [v, o] of this.live) if (o.seen !== n) this.withdraw(v);
  };
}
