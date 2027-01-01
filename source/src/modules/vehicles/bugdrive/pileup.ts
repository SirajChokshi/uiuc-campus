import type { Vehicle } from '../api.ts';
import type { Blow } from '../impact/index.ts';

const LASTS = 3;
const FIRM = 1.8;

const knocked = new WeakMap<Vehicle, number>();
const due = new WeakSet<Vehicle>();

export const passOn = (v: Vehicle, now: number) => { knocked.set(v, now); };

export function pilesUp(B: Blow, now: number) {
  const { v, o, a, at } = B;
  if (o.owner !== 'traffic' || v.owner === 'activities' || !(now - (knocked.get(v) ?? -Infinity) < LASTS)) return false;
  if (B.dvb < FIRM || -(a.vx * at.nx + a.vz * at.nz) < 3) return false;
  due.add(o);
  return true;
}

export const caughtInPileUp = (v: Vehicle) => due.delete(v);
