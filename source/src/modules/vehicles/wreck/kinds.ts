import type { Car } from '../vehicle.ts';
import type { Drawn, Slice, Wreck } from './state.ts';

export const isHeavy = (v: Car) => !v.spec.two && (v.spec.l > 7 || (v.spec.mass ?? 1500) > 3200 || v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance');

export const live = (list: readonly Slice[]) => list.some((s) => Object.keys(s).length > 0);

export function only(fits: (v: Car) => boolean, s: Slice): Slice {
  const o: Slice = {};
  if (s.open) o.open = (st) => s.open!(st);
  if (s.blow) o.blow = (w: Wreck, b) => { if (fits(w.car)) s.blow!(w, b); };
  if (s.worn) o.worn = (w: Wreck, k) => { if (fits(w.car)) s.worn!(w, k); };
  if (s.mend) o.mend = (w: Wreck) => { if (fits(w.car)) s.mend!(w); };
  if (s.frame) o.frame = (dt, cars) => s.frame!(dt, cars);
  if (s.pack) o.pack = (f: Drawn) => { if (fits(f.w.car)) s.pack!(f); };
  if (s.draw) o.draw = (f: Drawn) => fits(f.w.car) && s.draw!(f);
  if (s.release) o.release = (p) => s.release!(p);
  return o;
}
