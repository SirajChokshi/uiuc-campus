import type { Ctx } from '../../../core/types.ts';
import type { RAPIER } from '../../../core/physics.ts';
import type { Vehicle } from '../api.ts';
import { feelFor } from '../durable/feel.ts';
import { isRace } from '../impact/glance.ts';
import type { Blow } from '../impact/index.ts';
import { wallHit } from '../impact/touch.ts';
import { HEAVY } from '../impact/weight.ts';
import type { Car } from '../vehicle.ts';

const LEAST = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function sharedJolt(mine: number, closing: number, share: number) {
  const even = clamp((share - 0.15) / 0.3, 0, 1);
  return mine + Math.max(0, closing - mine) * 0.6 * even;
}

export type Jolt = { vehicle: Vehicle; jolt: number; nx: number; nz: number };
const ears = new WeakMap<object, (e: Jolt) => void>();
export function hearJolts(events: object, f: (e: Jolt) => void) { ears.set(events, f); }

export function tellJolt(ctx: Ctx, B: Blow | null, v: Car, o: Car | undefined, other: RAPIER.Collider, px: number, pz: number) {
  const first = v.driver === 'player', me = first ? v : o, them = first ? o : v, s = first ? 1 : -1;
  if (!me || me.driver !== 'player' || me.spec.two || !me.chassis || !ctx.events || B?.frame || them?.spec.two) return;
  const feel = feelFor(me), k = (feel ? feel.motion : 1) * (me.spec.mass > HEAVY ? 0.8 : 1);
  if (k < 0.05 || isRace(ctx.services.activities?.active?.kind)) return;
  const dv = Math.hypot(px, pz);
  let jolt: number, nx: number, nz: number;
  if (B) {
    const mine = first ? B.dva : B.dvb, share = them!.spec.mass / (them!.spec.mass + me.spec.mass);
    jolt = sharedJolt(mine, B.e.closing, share);
    nx = B.at.nx * s; nz = B.at.nz * s;
  } else {
    if (dv < LEAST) return;
    if (them) {
      const share = them.spec.mass / (them.spec.mass + me.spec.mass);
      jolt = dv * clamp(share / 0.4, 0.3, 1); nx = (px * s) / dv; nz = (pz * s) / dv;
    } else {
      if (!other.isValid()) return;
      const I = wallHit(ctx.physics, me, other, dv, px, pz);
      if (I.kind === 'ground') return;
      jolt = dv; nx = I.nx; nz = I.nz;
    }
  }
  jolt *= k;
  if (jolt >= LEAST) ears.get(ctx.events)?.({ vehicle: me as Vehicle, jolt, nx, nz });
}
