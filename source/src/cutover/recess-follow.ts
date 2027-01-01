import { refreshQueries } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import { vacancyOf } from '../core/vacancy.ts';
import { cut, type Any } from './api.ts';
import { collide } from './collide.ts';
import { FIXED, Fitter, type Held } from './recess-fit.ts';
import { thingsData } from './things-kit.ts';

const EVERY = 0.5, IDLE = 3;

let fitter: Fitter | null = null, of: Any = null, models: Map<string, string> | null = null, due = 0, made = -1, last = { x: Infinity, z: Infinity }, quiet = 0;

export async function openFit(ctx: Ctx) {
  const items: Any[] = (await thingsData(ctx)).streetlife?.items ?? [];
  models = new Map(items.filter((i) => i.model && FIXED.has(i.kind)).map((i) => [i.model, i.kind]));
}

function fit(ctx: Ctx, x: number, z: number): boolean {
  const E: Any = cut.engine;
  if (!models || !E) return true;
  if (!collide.stands(x, z)) return false;
  try {
    if (E !== of) {
      const held: Held | null = E.app?.loader?.probe?.() ?? null;
      if (!held) return true;
      const V = vacancyOf(ctx);
      of = E;
      fitter = new Fitter(E.app.layers ?? [], held, ctx.physics, models, (px, py, pz) => !V.holds(px, py, pz, 1));
      cut.notes.recessFit = fitter.stats;
    }
    if (fitter!.fit(x, z)) { refreshQueries(ctx.physics); quiet = 0; }
  } catch (e) {
    console.warn('[recess] colliders stay where they were baked', e);
    models = null;
  }
  return true;
}

export function settleFit(ctx: Ctx, x: number, z: number) { due = 0; quiet = 0; fit(ctx, x, z); }

export function followFit(dt: number, ctx: Ctx) {
  if ((due -= dt) > 0) return;
  due = EVERY;
  const p = ctx.services.player?.position;
  if (!p) return;
  const now = cut.notes.collide?.made ?? 0;
  if (now !== made || Math.hypot(p.x - last.x, p.z - last.z) > 6) { made = now; last = { x: p.x, z: p.z }; quiet = 0; }
  if (quiet++ > 12 && quiet % (IDLE / EVERY)) return;
  if (!fit(ctx, p.x, p.z)) quiet = 0;
}
