import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { below } from '../../../interiors/hillclimb/walkin-dh-ground-body.ts';
import { sunk } from '../../../player/sunk-floor.ts';
import type { Contact, Ground } from '../../live.ts';
import type { RestGround } from './rest.ts';

const OVER = 0.05;
const REACH = 0.45;

export function drawnGround(ctx: Pick<Ctx, 'physics' | 'services' | 'geo'>, ground: () => Ground | null): RestGround {
  const from = { x: 0, y: 0, z: 0 }, down = { x: 0, y: -1, z: 0 };
  return (x, y, z, out: Contact, lawn: { on: boolean }) => {
    lawn.on = false;
    const g = ground();
    if (!g?.(x, y, z, out)) return false;
    const W = ctx.services.world, I = ctx.services.interiors, P = ctx.physics;
    if (!W?.groundY || !P || ctx.services.homes?.current || I?.clearance?.at(x, z) || ctx.geo?.buildingAt?.(x, z)) return true;
    if (sunk(P, x, y, z) || below(P, x, y, z)) return true;
    const drawn = W.groundY(x, z, out.y), over = drawn - out.y;
    if (!(over > -0.02 && over < OVER)) return true;
    from.x = x; from.y = y + REACH; from.z = z;
    if (P.raycast(from, down, REACH * 2, GROUP.ground | GROUP.static)?.tag?.kind !== 'ground') return true;
    out.y = Math.max(out.y, drawn);
    lawn.on = W.surfaceAt?.(x, z, drawn) === 'grass';
    return true;
  };
}
