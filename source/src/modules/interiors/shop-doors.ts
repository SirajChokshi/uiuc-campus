import { levelOff } from './hillclimb/walkin-dh-seat2-hook.ts';
import type { Ctx } from '../../core/types.ts';
import type { WayIn } from '../signage/api.ts';
import { fittingOf, ownerOf } from './hero-site.ts';
import type { HeroSpec } from './hero-spec.ts';
import { wayThrough } from './hillclimb/walkin-lineup-shops.ts';
import { doorY } from './threshold.ts';

export function shopWays(spec: HeroSpec, walked = false): { name: string; ways: WayIn[] } | undefined {
  const F = fittingOf(spec);
  if (!F?.name) return;
  const ways = spec.exits.filter((x) => x.matched && x.door?.at && !x.serves && doorY(x.door) === undefined && (ownerOf(spec, x.door) ?? spec.b.id) === spec.b.id)
    .map((x): WayIn => walked ? wayThrough(spec, x) : ({ at: x.door.at, yaw: x.door.yaw, y: x.at.y - spec.lift - levelOff(spec.origin, x.at.level), width: x.width }));
  return ways.length ? { name: F.name, ways } : undefined;
}

export function showShopDoors(ctx: Ctx, specs: HeroSpec[]) {
  const S = ctx.services?.signage;
  if (!S?.meetDoor) return;
  for (const spec of [...specs].sort((a, b) => +!fittingOf(a)?.only - +!fittingOf(b)?.only)) {
    const q = shopWays(spec, !!ctx.config && !ctx.config.capture);
    if (q) try { S.meetDoor(spec.b.id, q.name, q.ways); } catch (err) { console.warn(`[interiors] ${spec.id}: could not line up the shop door`, err); }
  }
}
