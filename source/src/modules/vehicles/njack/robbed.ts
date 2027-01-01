import type { Actor } from '../../pedestrians/api.ts';
import type { Car } from '../vehicle.ts';
import { coverRobbed } from '../peaceful-cover/off.ts';

interface Beat { dur: number; until?: () => boolean }
interface Owner { of: Car; a: Actor | null; rattled: boolean }

const NOTICE = 35;

export function* untilRobbed(d: Owner, look: Generator<Beat>, protest: () => Generator<Beat>): Generator<Beat> {
  const robbed = () => {
    const p = d.a?.position, v = d.of;
    return !!p && !d.rattled && v.alive && coverRobbed(v) && Math.hypot(p.x - v.position.x, p.z - v.position.z) < NOTICE;
  };
  for (let s = look.next(); !s.done; s = look.next()) {
    const { dur, until } = s.value;
    yield { dur, until: () => robbed() || !!until?.() };
    if (robbed()) { d.a!.stop(); yield* protest(); return; }
  }
}
