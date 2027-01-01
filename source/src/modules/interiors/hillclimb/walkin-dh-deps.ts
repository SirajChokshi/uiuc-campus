import type { HeroSpec } from '../hero-spec.ts';
import { movedBy } from './walkin-dh-deps-hook.ts';
import { levelOff } from './walkin-dh-seat2-hook.ts';

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function shiftOf(spec: Pick<HeroSpec, 'lift'> | null | undefined, raw?: unknown): number {
  if (!spec) return 0;
  const noted = movedBy(spec);
  if (noted) return noted;
  const pinned = (raw as { lift?: unknown } | null | undefined)?.lift;
  const d = fin(pinned) && fin(spec.lift) ? spec.lift - pinned : 0;
  return Math.abs(d) > 1e-4 ? d : 0;
}

export const shiftOn = (spec: Pick<HeroSpec, 'lift' | 'origin'> | null | undefined, level: number | undefined, raw?: unknown): number => shiftOf(spec, raw) + levelOff(spec?.origin, level);

export function declaredY(given: number, y: number, lift: number, shift: number): number {
  const was = y - shift, old = lift - shift;
  return (old && Math.abs(given - (was - old)) < Math.abs(given - was) - 0.02 ? given + old : given) + shift;
}
