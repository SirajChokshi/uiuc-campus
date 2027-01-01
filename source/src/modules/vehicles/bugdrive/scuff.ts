import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Dents, Watch } from '../dents.ts';
import { clamp, local, type Slab } from '../impact/boxes.ts';
import type { Brush } from '../impact/glance.ts';
import type { Car } from '../vehicle.ts';

interface Host { view?: { dents?: { of(v: Car): Dents; watch?: Watch | null } }; life?: { hurt(v: Car, loss: number): void } }

export const clipToll = (G: Brush, o: Car | null) => (o && !G.corner && G.gap > 0.25 && G.bite > 0.5 ? 0.08 * clamp((G.gap - 0.25) / 0.25, 0, 1) * clamp((G.bite - 0.5) / 0.2, 0, 1) : 0);

export function scuff(ctx: Ctx, v: Car, o: Car, a: Slab, b: Slab, G: Brush, speed: number) {
  if (G.gap < 0.25 || speed < 8) return;
  const ahead = (b.x - a.x) * G.tx + (b.z - a.z) * G.tz;
  if (ahead < a.hl) return;
  const S = ctx.services, k = clamp((G.gap - 0.2) / 0.3, 0, 1) * clamp((speed - 6) / 14, 0.3, 1);
  const side = a.hw - G.gap / 2, fore = a.hl * 0.95;
  const x = a.x + G.tx * fore - G.nx * side, z = a.z + G.tz * fore - G.nz * side;
  const at = { x, y: v.cur.y + 0.6, z }, velocity = { x: G.tx * speed * 0.5, y: 0, z: G.tz * speed * 0.5 };
  S.fx?.burst('debris', at, { count: Math.round(4 + 8 * k), dir: { x: -G.nx, y: 0.4, z: -G.nz }, velocity, color: 0x2a2a2c, scale: 0.8 });
  S.fx?.burst('sparks', at, { count: Math.round(6 + 10 * k), dir: { x: G.tx, y: 0.4, z: G.tz }, velocity });
  if (o.owner === 'activities' || o.owner === 'police' || (o as Vehicle).giveWay || o.driver === 'player') return;
  const H = S.vehicles as unknown as Host, book = H.view?.dents;
  if (!book || !H.life) return;
  const d = book.of(o);
  d.follow(o.health, !o.depth);
  const was = o.health;
  H.life.hurt(o, (1 + 3 * k) * o.spec.tough);
  if (o.health >= was || o.health >= 99.5) return;
  const L = local(b, x, z, -G.tx, -G.tz);
  const amount = 0.12 + 0.3 * k * Math.sqrt(o.spec.tough);
  d.hit(L.x, L.z, L.nx, L.nz, 0.3, amount, o.spec.w, o.spec.l);
  book.watch?.hit(o, d, v, { force: 4 + 40 * amount * amount, ...at }, amount, was - o.health, L.x, L.z, L.nx, L.nz, 0.3);
  d.follow(o.health);
}
