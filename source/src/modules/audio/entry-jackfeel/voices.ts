import type { Ctx } from '../../../core/types.ts';
import type { Grunts } from '../action/fights.ts';
import type { Part } from '../action/stage.ts';
import type { Shot } from '../action/voicing.ts';
import type { PlayOpts } from '../mixer.ts';
import { coverTheftOff } from '../../vehicles/peaceful-cover/off.ts';

type Register = 'low' | 'high';
interface Who { voice: Register; pitch: number }
interface Told { vehicle?: { id?: number }; beat?: string }

const LONGEST = 8;

export function jackVoices(ctx: Ctx, grunts: Grunts, shot: Shot, on: unknown, hero: () => Register, speaker: (id: number) => Who) {
  let until = -1, driver: Who = { voice: 'low', pitch: 1 }, mine: Register = 'low';
  (on as (k: string, f: (e: Told) => void) => void)('vehicle:carjack', (e) => {
    if (coverTheftOff()) return;
    if (e.beat === 'end' || e.beat === 'seated') { until = -1; return; }
    if (e.beat !== 'start') return;
    until = ctx.time + LONGEST;
    driver = speaker(Number(e.vehicle?.id) || 0);
    mine = hero();
    void grunts.load();
  });
  return (name: string, o: PlayOpts) => {
    if (ctx.time > until || (name !== 'grunt' && name !== 'grunt_effort' && name !== 'grunt_heavy')) return false;
    const who = o.at ? driver : { voice: mine, pitch: 1 };
    const p: PlayOpts = { ...o, pitch: (o.pitch ?? 1) * who.pitch, voice: who.voice };
    if (name !== 'grunt' && grunts.say(name, who.voice, p)) return true;
    shot('grunt', p);
    return true;
  };
}

export function firstRefusal(mine: (name: string, o: PlayOpts) => boolean, part: Part): Part {
  const next = part.request;
  part.request = (def, o) => mine(def.name, o) || !!next?.(def, o);
  return part;
}
