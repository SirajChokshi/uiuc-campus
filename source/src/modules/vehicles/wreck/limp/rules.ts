import { ramp } from '../../drive/tune.ts';
import { halfTrack, type Spec } from '../../specs.ts';
import type { Blow } from '../api.ts';

const smooth = (a: number, b: number, x: number) => { const t = ramp(x, a, b); return t * t * (3 - 2 * t); };

export const heft = (s: Spec) => ramp(s.mass ?? 1500, 3500, 9000);

export const hubX = (s: Spec, i: number) => (i & 1 ? 1 : -1) * halfTrack(s);
export const hubZ = (s: Spec, i: number) => (i < 2 ? s.axles[0] : s.axles[s.axles.length - 1]);

type Hit = Pick<Blow, 'x' | 'z' | 'nx' | 'nz' | 'spread' | 'amount' | 'y'>;

export function reach(s: Spec, b: Hit, i: number) {
  const z = hubZ(s, i), r = s.r, side = i & 1 ? 1 : -1, fore = i < 2 ? -1 : 1;
  const wide = Math.min(b.spread, 1.5);
  let out = 0;
  const flank = smooth(0.35, 0.75, b.nx * side);
  if (flank > 0) out = flank * (1 - smooth(r * 0.6, r + 0.75, Math.abs(b.z - z) - Math.min(wide, 0.6)));
  const end = smooth(0.35, 0.75, b.nz * fore);
  if (end > 0) {
    const over = Math.max(0, s.l / 2 - Math.abs(z));

    const off = (b.x * side) / (s.w / 2), narrow = 1 - smooth(0.3, 0.7, b.spread / (s.w / 2));
    const aim = smooth(0.12, 0.45 - 0.15 * narrow, Math.abs(off));
    const aimed = off > 0 ? 0.72 + 0.28 * aim : 0.72 * (1 - aim);
    out = Math.max(out, end * aimed * (1 - 0.5 * smooth(1.3, 3.2, over)));
  }
  return out * (1 - 0.7 * smooth(r * 2 + 0.6, r * 2 + 1.4, b.y ?? 0.6));
}

export function strength(b: Pick<Blow, 'amount' | 'cost'>) {
  if (!(b.cost > 0)) return b.amount;
  const paid = Math.sqrt(Math.min(1, b.cost / 46));
  return Math.min(b.amount + 0.12, Math.max(0.75 * b.amount, 0.4 * b.amount + 0.6 * paid));
}

export const bendOf = (a: number, s: Spec) => ramp(a, 0.45 + 0.08 * heft(s), 0.95) * (1 - 0.4 * heft(s));

export const gather = (had: number, more: number) => Math.min(1, Math.max(had, more) + 0.55 * Math.min(had, more));

export function bursts(s: Spec, a: number, share: number, had: number, mine: boolean) {
  if (share < 0.8 || heft(s) > 0.5) return false;
  const need = mine ? 0.8 : 0.72;
  return a >= need || (had >= 0.5 && a >= need - 0.16);
}

export function bendFromZones(z: ArrayLike<number>, i: number, health: number) {
  const end = z[i], flank = z[i & 1 ? 6 + (i >> 1) : 4 + (i >> 1)], other = z[i ^ 1];
  const lead = 0.55 + 0.45 * smooth(-0.05, 0.2, end - other);
  const k = Math.max(end * lead, flank * 0.8);
  return ramp(k, 0.3, 0.85) * ramp(health, 85, 50) * (i < 2 ? 1 : 0.8);
}

export function engineReach(s: Spec, b: Hit) {
  const hl = s.l / 2;
  if (b.nz < -0.5) return 1;
  if (b.nz > 0.5) return 0.6;
  return 0.6 + 0.25 * (1 - smooth(-hl * 0.6, 0, b.z));
}

export const engineFelt = (health: number) => ramp(health, 65, 5);

export const powerLeft = (e: number) => 1 - 0.42 * e * (0.6 + 0.4 * e);
export const topLeft = (e: number) => 1 - 0.32 * e * (0.6 + 0.4 * e);
