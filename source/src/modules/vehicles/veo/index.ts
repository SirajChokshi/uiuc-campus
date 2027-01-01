import type { ShareKit, SpawnOpts } from '../api.ts';
import type { Model } from '../model.ts';
import type { Pose } from '../parking.ts';
import type { Car } from '../vehicle.ts';

type TwoKind = 'bike' | 'scooter';

const lent = new WeakSet<Car>();

export const isVeoModel = (m: Pick<Model, 'key' | 'shared'>) => !!m.shared || /(^|_)veo(_|$)/i.test(m.key) || m.key === 'bike' || m.key === 'scooter';

export const isVeo = (v: Car) => !!v.spec?.two && (lent.has(v) || isVeoModel(v.model));

export function nameVeo(v: Car) { if (isVeo(v)) v.name = 'Veo'; }

interface Maker {
  has(k: TwoKind): boolean;
  make(k: TwoKind, x: number, z: number, yaw: number, o: SpawnOpts): Car;
  ride(x: number, z: number, yaw: number): Pose | null;
}

export function shareKit(m: Maker): ShareKit {
  return {
    is: (v) => { const c = v as Car | null; return !!c?.alive && isVeo(c); },
    spawn: (x, z, yaw, o = {}) => {
      const v = m.make(!m.has('bike') && m.has('scooter') ? 'scooter' : 'bike', x, z, yaw, o);
      lent.add(v); nameVeo(v);
      return v;
    },
    spot: (x, z, yaw) => m.ride(x, z, yaw),
  };
}
