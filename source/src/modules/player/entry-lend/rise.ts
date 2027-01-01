import type { V3 } from '../../../core/physics.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { MeleeBody } from '../melee/api.ts';
import type { Foe } from '../melee/foe.ts';
import { Footing, type Ground } from '../melee/footing.ts';

export interface Riser { riseTo?: V3; person?: Ped; walker?: Actor }

const SECONDS = 0.4;
const put = (p: V3, q: V3) => { p.x = q.x; p.y = q.y; p.z = q.z; };

export function rise(f: Foe, G: Ground) {
  const b = f.body as MeleeBody & Riser, to = b.riseTo;
  if (!to) return;
  b.riseTo = undefined;
  const p = b.position, from = { x: p.x, y: p.y, z: p.z }, kept = !!f['feet'], move = b.move, back = b.back, hit = f.hit;
  let t = 0;
  put(p, to);
  const feet = kept ? new Footing(G, b, true) : null;
  put(p, from);
  const done = () => {
    put(p, to);
    b.move = move; b.back = back;
    delete (f as Partial<Foe>).hit;
    f['feet'] = feet;
  };
  f['feet'] = null;
  f.hit = (...args) => {
    put(p, to); f['feet'] = feet;
    try { return hit.apply(f, args); } finally { if (f['feet'] === feet && b.move !== move) { put(p, from); f['feet'] = null; } }
  };
  b.back = (why) => { done(); back?.call(b, why); };
  b.move = (_vx, _vz, dt) => {
    t = Math.min(1, t + dt / SECONDS);
    if (t >= 1) { done(); return; }
    const k = t * t * (3 - 2 * t);
    p.x = from.x + (to.x - from.x) * k; p.y = from.y + (to.y - from.y) * k; p.z = from.z + (to.z - from.z) * k;
  };
}
