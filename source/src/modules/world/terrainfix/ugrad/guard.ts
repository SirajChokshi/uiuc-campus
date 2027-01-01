
import { GROUP, RAPIER } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../interiors/api.ts';
import type {} from '../../../player/api.ts';
import type { Cuts } from '../../cuts/plan.ts';
import { BOX, CENTRE, COURT, FLOOR, MEET, RAIL, RIM, SITE } from './site.ts';

const NEARBY = 80;
const KEEP = 4;

export function guardCourt(ctx: Pick<Ctx, 'physics' | 'events' | 'services'>, C: Cuts | undefined) {
  if (!C?.list.some((c) => c.id === COURT)) return;
  const ph = ctx.physics, ev = ctx.events, [x0, z0, x1, z1] = BOX, [x, z] = CENTRE, w = x1 - x0, d = z1 - z0, t = 0.2;
  const floor = new Float32Array([x0, FLOOR, z0, x0, FLOOR, z1, x1, FLOOR, z1, x1, FLOOR, z0]);
  const all: RAPIER.Collider[] = [ph.addTrimesh(floor, new Uint32Array([0, 1, 2, 0, 2, 3]), { kind: 'ground', id: SITE }, GROUP.ground)];
  const ring = (lo: number, hi: number, group: number) => {
    const wall = (cx: number, cz: number, sx: number, sz: number) => all.push(ph.addStatic(RAPIER.ColliderDesc.cuboid(sx / 2, (hi - lo) / 2, sz / 2).setTranslation(cx, (lo + hi) / 2, cz), { kind: 'railing', id: SITE }, group));
    wall(x, z0 - t / 2, w + 2 * t, t); wall(x, z1 + t / 2, w + 2 * t, t);
    wall(x0 - t / 2, z, t, d); wall(x1 + t / 2, z, t, d);
  };
  ring(FLOOR - 0.1, RIM + RAIL, GROUP.static);
  ring(RIM + RAIL, RIM + KEEP, GROUP.prop);

  let on = true, moving = false;
  const set = (v: boolean) => { on = v; for (const c of all) c.setEnabled(v); };
  const lift = () => {
    const P = ctx.services.player;
    if (!on || moving || !P || ctx.services.interiors?.inside) return;
    const p = P.position;
    if (p.y > RIM - 1 || p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1) return;
    moving = true;
    void Promise.resolve().then(() => P.teleport(MEET[0], MEET[1], Math.PI)).finally(() => { moving = false; });
  };
  ev.on('interior:enter', ({ building }) => { const p = building.polygon?.[0]?.[0]; if (p && Math.hypot(p[0] - x, p[1] - z) < NEARBY) set(false); });
  ev.on('interior:exit', () => { set(true); lift(); });
  for (const e of ['game:ready', 'player:teleport', 'player:respawn', 'player:land', 'player:step'] as const) ev.on(e, lift);
}
