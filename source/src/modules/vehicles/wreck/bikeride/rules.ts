import type { Spec } from '../../specs.ts';
import { clamp, smooth } from '../../twowheel/model.ts';
import type { Blow, DamageReport } from '../api.ts';

type Hit = Pick<Blow, 'x' | 'z' | 'nx' | 'nz' | 'spread' | 'amount' | 'cost' | 'by'>;
type Frame = Pick<Spec, 'w' | 'l' | 'r' | 'axles'>;

export const unit = (x: number) => (x > 0 ? Math.min(1, x) : 0);
const ramp = (x: number, a: number, b: number) => unit((x - a) / (b - a));

export interface Harm { front: number; rear: number; flatF: number; flatR: number; frame: number; side: number }
export const noHarm = (): Harm => ({ front: 0, rear: 0, flatF: 0, flatR: 0, frame: 0, side: 1 });

const axle = (a: ArrayLike<number> | undefined, i: number) => (a ? Math.max(unit(a[i * 2]), unit(a[i * 2 + 1])) : 0);

export function strength(b: Pick<Blow, 'amount' | 'cost'>) {
  const a = unit(b.amount);
  if (!(b.cost > 0)) return a;
  return Math.min(1, Math.max(a, Math.min(1.6 * a, 0.5 * a + 0.5 * Math.sqrt(unit(b.cost / 40)))));
}

export function reach(s: Frame, b: Hit, i: number) {
  const z = i ? s.axles[s.axles.length - 1] : s.axles[0], out = i ? 1 : -1, r = Math.max(0.22, s.r || 0.3);
  const end = smooth(0.35, 0.75, b.nz * out);
  const flank = smooth(0.35, 0.75, Math.abs(b.nx));
  if (flank <= 0) return end;
  const side = 1 - smooth(r * 0.5, r + 0.3, Math.abs(b.z - z) - Math.min(0.15, b.spread || 0));
  const broad = b.by && !((b.by as { spec?: Spec }).spec?.two) ? 0.85 : 0;
  return Math.max(end, flank * Math.max(side, broad));
}

export const bendOf = (a: number, i: number) => ramp(a, 0.24, 0.75) * (i ? 0.85 : 1);
export const gather = (had: number, more: number) => Math.min(1, Math.max(had, more) + 0.5 * Math.min(had, more));

function lean(s: Frame, b: Hit) {
  return Math.abs(b.nx) > 0.5 ? -Math.sign(b.nx) : clamp(-b.x / (s.w / 2), -1, 1);
}

const zone = (z: ArrayLike<number> | undefined, i: number) => (z ? unit(z[i]) : 0);
const endMark = (z: ArrayLike<number> | undefined, i: number) => Math.max(zone(z, i * 2), zone(z, i * 2 + 1), 0.8 * Math.max(zone(z, 4 + i), zone(z, 6 + i)));

export const frameFromHealth = (health: number) => ramp(health, 80, 20);

export function readHarm(r: DamageReport, s: Frame, health: number, id: number, out: Harm, recorded = false): Harm {
  const blows = r.blows ?? [], z = r.zones;
  out.flatF = axle(r.tyres, 0); out.flatR = axle(r.tyres, 1);
  out.front = axle(r.wheels, 0); out.rear = axle(r.wheels, 1);
  const infer = !recorded && out.front === 0 && out.rear === 0;
  let pull = 0, twist = 0;
  for (let k = 0; k < blows.length; k++) {
    const b = blows[k], a = strength(b), f = reach(s, b, 0), q = reach(s, b, 1);
    if (infer) { out.front = gather(out.front, bendOf(a * f, 0)); out.rear = gather(out.rear, bendOf(a * q, 1)); }
    pull += lean(s, b) * a * (0.3 + f + 0.6 * q);
    const mid = 1 - 0.5 * Math.max(f, q);
    twist = gather(twist, ramp(a, 0.4, 0.95) * mid);
  }
  if (!blows.length) {
    if (infer) { out.front = bendOf(endMark(z, 0), 0); out.rear = bendOf(endMark(z, 1), 1); }
    pull = zone(z, 0) + zone(z, 4) + 0.6 * (zone(z, 2) + zone(z, 5)) - zone(z, 1) - zone(z, 6) - 0.6 * (zone(z, 3) + zone(z, 7));
    twist = ramp(Math.max(zone(z, 4), zone(z, 5), zone(z, 6), zone(z, 7)), 0.45, 1);
  }
  out.side = Math.abs(pull) > 0.08 ? Math.sign(pull) : Math.abs(id) % 2 ? 1 : -1;
  out.frame = Math.max(frameFromHealth(health), 0.8 * twist, unit(r.engine));
  return out;
}
