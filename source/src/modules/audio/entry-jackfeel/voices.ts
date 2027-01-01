import type { Ctx } from '../../../core/types.ts';
import type { Grunts } from '../action/fights.ts';
import type { Part } from '../action/stage.ts';
import type { Shot } from '../action/voicing.ts';
import type { PlayOpts } from '../mixer.ts';
import { coverTheftOff } from '../../vehicles/peaceful-cover/off.ts';
import { genderOfRegister, registerOf, type Register } from '../voice/register.ts';
import { driverSpeaker, heroSpeaker } from '../voice/speakers.ts';
import { driverSaid, statedGender } from '../../player/voice/gender.ts';

interface Who { voice: Register; pitch: number }
interface Told { vehicle?: { id?: number }; beat?: string }

const LONGEST = 8;

export function jackVoices(ctx: Ctx, grunts: Grunts, shot: Shot, on: unknown, hero: () => Register = () => heroSpeaker(ctx.services).voice, speaker?: (seed: number, driver?: object) => Who) {
  let until = -1, driver: Who | null = null;
  (on as (k: string, f: (e: Told) => void) => void)('vehicle:carjack', (e) => {
    if (coverTheftOff()) return;
    if (e.beat === 'end' || e.beat === 'seated') { until = -1; return; }
    if (e.beat !== 'start') return;
    until = ctx.time + LONGEST;
    const told = statedGender(e, ctx.services?.characters);
    const sent = told ? { gender: told, voice: (e as { voice?: unknown }).voice, appearance: (e as { appearance?: unknown }).appearance } : undefined;
    const own = driverSpeaker(ctx.services, e.vehicle, sent);
    if (speaker) {
      const d = driverSaid(ctx.services, e.vehicle), of = d && d.gender === own.gender ? d : { ...sent, gender: own.gender };
      driver = speaker(d?.appearance.seed ?? 0, of);
    } else driver = own;
    void grunts.load();
  });
  return (name: string, o: PlayOpts) => {
    if (!driver || ctx.time > until || (name !== 'grunt' && name !== 'grunt_effort' && name !== 'grunt_heavy')) return false;
    const who = o.at ? driver : { voice: hero(), pitch: 1 }, voice = o.gender ? registerOf(o.gender) : o.voice ?? who.voice;
    const p: PlayOpts = { ...o, pitch: (o.pitch ?? 1) * (o.gender ? 1 : who.pitch), voice, gender: genderOfRegister(voice) };
    if (name !== 'grunt' && grunts.say(name, voice, p)) return true;
    shot('grunt', p);
    return true;
  };
}

export function firstRefusal(mine: (name: string, o: PlayOpts) => boolean, part: Part): Part {
  const next = part.request;
  part.request = (def, o) => mine(def.name, o) || !!next?.(def, o);
  return part;
}
