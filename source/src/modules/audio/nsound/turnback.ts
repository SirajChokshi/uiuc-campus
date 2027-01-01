import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { calledOff, watchIgnition } from '../../vehicles/nsound/ignition.ts';
import type { Engines } from '../engines.ts';
import type { SoundDef } from '../library.ts';
import type { PlayOpts } from '../mixer.ts';

interface Queued { def: SoundDef; o: PlayOpts }

const leaving = ({ def: { name: n }, o }: Queued) => !o.at && (
  /^engine_st(op|art)/.test(n) || n === 'car_door_open' || n === 'car_door'
  || (n === 'body_rustle' && (o.delay === 0.15 || o.delay === 0.25)) || (n.startsWith('step_') && o.delay === 0.35));

export { watchIgnition as watchTurnBack };

export function turnedBack(ctx: Ctx, v: Vehicle | undefined, queue: Queued[], engines: Engines) {
  const off = v && calledOff(ctx, v);
  if (!off) return false;
  for (let i = queue.length - 1; i >= 0; i--) if (leaving(queue[i]) && !(off.opened && queue[i].def.name === 'car_door')) queue.splice(i, 1);
  if (off.cold) {
    const t = engines.tracks?.get(v);
    if (t?.engine?.mine) { t.engine.stop(); t.engine = null; }
  }
  return true;
}
