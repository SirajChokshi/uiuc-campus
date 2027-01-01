import { holds } from '../cabinfit/room.ts';
import { drawModel, type Model } from '../model.ts';
import { SPECS, type Spec } from '../specs.ts';
import { looksOf } from './retired.ts';

const REAR = { rear: true };
const chosen = new WeakMap<readonly Model[], readonly Model[]>();

function narrow(all: readonly Model[], wants: ((m: Model) => boolean)[]) {
  for (const want of wants) { const some = all.filter(want); if (some.length) return some; }
  return all;
}

export function borrow(sedans: readonly Model[], r: number): Model {
  let fit = chosen.get(sedans);
  if (!fit) {
    const plain = (m: Model) => !m.rare && !m.utility && !m.work, roomy = (m: Model) => holds(m, REAR), painted = (m: Model) => !!m.palette?.length;
    chosen.set(sedans, (fit = narrow(sedans, [(m) => plain(m) && roomy(m) && painted(m), (m) => plain(m) && roomy(m), roomy, plain])));
  }
  return drawModel(fit, r);
}

const tuned = new WeakMap<Spec, Spec>();

export function specFor(kind: string, s: Spec): Spec {
  if (looksOf(kind) === kind || s.tune !== SPECS.sedan.tune) return s;
  let t = tuned.get(s);
  if (!t) {
    const { name, accel, top, brake, grip, tough, tune } = SPECS.taxi;
    tuned.set(s, (t = { ...s, name, accel, top, brake, grip, tough, tune }));
  }
  return t;
}
