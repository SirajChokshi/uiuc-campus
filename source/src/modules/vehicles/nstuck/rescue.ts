import { playBounds } from '../../../cutover/build-bounds.ts';
import { spawnGuard } from '../../../core/spawn-guard.ts';
import type { Ctx } from '../../../core/types.ts';
import { inset } from '../limits.ts';
import type { Car } from '../vehicle.ts';
import { buried, onDeck, raisedUnder, type DeckSpot, type DeckWorld, type Rider } from './deck.ts';

type Fits = (x: number, z: number, yaw: number) => boolean;

export function offDeck(ctx: Ctx, v: Car, x: number, y: number, z: number, yaw: number, margin: number, leave: boolean, ok: Fits): { stay: DeckSpot | null; ok: Fits } {
  const geo = ctx.geo, W = ctx.services.world, guard = spawnGuard(ctx), b = playBounds(ctx.data.manifest.bounds);
  const ground = (px: number, pz: number, near: number) => { const g = W?.groundY(px, pz, near); return g !== undefined && Number.isFinite(g) ? g : geo.height(px, pz); };
  const w: DeckWorld = {
    physics: ctx.physics, ground,
    allowed: (px, py, pz) => inset(b, px, pz) >= margin && !geo.buildingAt(px, pz) && W?.surfaceAt(px, pz, py) !== 'water',
    inside: (px, py, pz) => !!guard.inside(px, py, pz),
  };
  const r: Rider = { x, y, z, yaw, hw: v.spec.w / 2, hl: v.spec.l / 2, h: v.spec.h, body: v.body };
  if (v.spec.two) return { stay: null, ok };
  const level = raisedUnder(w, r);
  if (Number.isNaN(level)) return { stay: null, ok };
  return { stay: leave || v.trailer ? null : onDeck(w, r, level), ok: (px, pz, a) => ok(px, pz, a) && !buried(w, r, level, px, pz, a) };
}
