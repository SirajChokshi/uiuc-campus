import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Player } from '../player.ts';

export const CRAWL = 0.6, RISE = 0.85;

interface Crawler { yaw: number; faceYaw: number; rising: number; knocked: number; carryOn: number; dead: boolean; locked: boolean; position: V3 }

export function overturned(v: Vehicle) {
  if (v.kind === 'bike' || v.kind === 'scooter') return false;
  const q = v.object?.quaternion;
  return !!q && 1 - 2 * (q.x * q.x + q.z * q.z) < 0.5;
}

export class Crawl {
  private ctx: Ctx;
  private c: Character;
  private p: Crawler;
  private t = -1;
  private up = false;
  private from = { x: 0, z: 0 };

  constructor(ctx: Ctx, c: Character, p: Crawler) { this.ctx = ctx; this.c = c; this.p = p; }
  static of(ctx: Ctx, c: Character, p: Player) { return new Crawl(ctx, c, p as unknown as Crawler); }

  start(v: Vehicle) {
    this.t = -1;
    const S = this.ctx.services, at = this.p.position;
    if (!overturned(v) || Math.abs(v.speed) > 4 || (S.vehicles?.status?.(v)?.water ?? 0) > 0.3) return false;
    if (!S.characters?.clipInfo?.('tumble_forward') || !S.characters.clipInfo('tumble_forward_up')) return false;
    const [fx, fz] = yawForward(v.yaw), dx = at.x - v.position.x, dz = at.z - v.position.z, half = v.size.z / 2 - 0.6;
    const along = Math.max(-half, Math.min(half, dx * fx + dz * fz));
    const ox = dx - fx * along, oz = dz - fz * along, d = Math.hypot(ox, oz);
    if (d < 0.3 || d > 4.5) return false;
    const reach = Math.min(d * 0.8, 1.1) / d;
    this.from.x = -ox * reach; this.from.z = -oz * reach;
    this.p.yaw = this.p.faceYaw = yawFromDir(ox, oz);
    this.p.rising = CRAWL + RISE + 0.1;
    this.t = 0; this.up = false;
    this.c.oneShot?.(null);
    this.c.play('tumble_forward'); this.c.update(1);
    return true;
  }

  private held() {
    const p = this.p;
    if (this.t >= 0 && (p.rising <= 0 || p.knocked > 0 || p.carryOn > 0 || p.dead || p.locked)) this.t = -1;
    return this.t >= 0;
  }

  show(dt: number) {
    if (!this.held()) return false;
    this.t += dt;
    if (!this.up && this.t >= CRAWL) { this.up = true; this.c.play('tumble_forward_up'); }
    return true;
  }

  place() {
    if (this.t < 0 || !this.held() || this.t >= CRAWL) return;
    const u = this.t / CRAWL, k = 1 - u * (1.4 - 0.4 * u), o = this.c.object;
    o.position.x += this.from.x * k; o.position.z += this.from.z * k;
  }
}
