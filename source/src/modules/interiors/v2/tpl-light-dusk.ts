import type { EnvService } from '../../render/api.ts';
import type { LitRoom } from '../lightmap.ts';
import type { Plan, PRoom } from '../plan.ts';
import { shared } from './adopt-on.ts';
import { anyStyled, styledBy } from './claimed.ts';
import { afterDusk as plainDusk } from './light-dusk.ts';
import type { Glow, Layout, Shape } from './light-field.ts';
import { chosenLight, presetFor, type LightPreset } from './light-presets.ts';

export const tended = new (class extends WeakMap<PRoom, Shape> {
  add(r: PRoom) { if (!this.has(r)) this.set(r, shapeOf(chosenLight(r)?.preset ?? presetFor(r.kind))); return this; }
})();

export function shapeOf(p: LightPreset, refl = 0.5): Shape {
  const hold = Math.min(1, Math.max(0, (refl - 0.3) / 0.25)), part = (v: number) => (v < 1 ? 1 + (v - 1) * hold : v);
  return { pool: p.pool, ease: p.ease, floor: p.least, sun: p.sun, exposure: part(p.exposure), ground: part(p.floor), lid: part(p.ceiling), daylight: p.daylight, direction: p.direction, shade: p.shade };
}

export function afterDusk(r: PRoom, lit: LitRoom): LitRoom {
  const own = chosenLight(r);
  const shape = tended.get(r) ?? (own && shapeOf(own.preset));
  if (!shape) return lit;
  if (lit.skylit) return { ...lit, shape, dusk: 1 / 0.75 };
  return r.windows.length ? { ...lit, shape, dusk: 1.06 } : { ...lit, shape };
}

export const duskOf = (plan: Plan, r: PRoom, lit: LitRoom): LitRoom => (shared('cut4-light') || styledBy(plan, r.i) ? afterDusk(r, lit) : plainDusk(r, lit));
export const shapes = (plan: Plan) => shared('cut4-light') || anyStyled(plan);

const LAMP = /(^|[_ -]|desk|table|floor|bedside|reading|wall)(lamp|sconce)s?($|[_ -])/i;

export function layoutOf(plan: Plan, low: boolean, env?: EnvService): Layout | undefined {
  if (!plan.rooms.some((r) => tended.has(r) || chosenLight(r))) return undefined;
  return {
    sills: plan.windows.map((w) => {
      const t = (w.at[0] - w.wall.a[0]) * w.wall.dx + (w.at[1] - w.wall.a[1]) * w.wall.dz;
      return w.wall.cuts.find((c) => c.kind === 'window' && t > c.t0 && t < c.t1)?.y0 ?? 0.8;
    }),
    sky: env && !low && plan.windows.length ? { env, frame: plan.frame } : undefined,
    fine: !low,
    doors: plan.doors.filter((d) => d.a >= 0 && d.b >= 0 && d.kind !== 'window').map((d) => ({ at: d.at, n: d.n, w: d.w, gap: Math.max(0, d.gap), open: d.kind === 'open' })),
    glows: plan.items.filter((it) => !it.ownLamp && it.y < 2.2 && (it.kind === 'lamp' || LAMP.test(it.src ?? ''))).map((it): Glow => ({ x: it.x, z: it.z, room: it.room }))
      .concat(plan.rooms.flatMap((r) => (chosenLight(r)?.accents ?? []).map((a) => ({ x: a.x, z: a.z, room: r.i, r: a.radius, k: a.strength })))),
  };
}
