import type { V3 } from '../../../core/physics.ts';
import { decideGender, isGender, placeGender, voiceOf, type Appearance, type Gender, type GenderVoice } from '../../characters/api.ts';
import { deskOf } from '../../police/people-cops/persona.ts';
import { driverSaid, driverStandIn, fittingVoice, genderAt, genderNear, knownVoice, lineGender, lookGender, personGender, playerGender, riderLook, ridersOf, seedOf, sentGender, sharedGender, statedGender, type World } from '../../player/voice/gender.ts';
import type { SoundDef } from '../catalog.ts';
import type { PlayOpts } from '../mixer.ts';
import { registerOf, type Register } from './register.ts';

export interface Speaker { gender: Gender; voice: Register; pitch: number }

export function speaker(id: number | string, gender: Gender = decideGender({ seed: id }), own?: GenderVoice | null): Speaker {
  const v = own && own.gender === gender ? own : voiceOf(gender, id);
  return { gender, voice: registerOf(gender), pitch: 0.95 + Math.min(1, Math.max(0, v.variant)) * 0.1 };
}

export const heroSpeaker = (s: World | undefined): Speaker => speaker('player', playerGender(s));

export function speakerFor(id: number | string, who?: Gender | object | null): Speaker {
  return isGender(who) || !who ? speaker(id, who ?? undefined) : speakerOf(undefined, who, null, id);
}

export function speakerOf(s: World | undefined, who: unknown, at?: V3 | null, id?: number | string, look?: Gender): Speaker {
  const car = driverStandIn(s, who);
  if (car) return speaker(car.appearance.seed ?? 0, car.gender, car.voice);
  const g = statedGender(who, s?.characters) ?? (isGender(look) ? look : genderAt(s, who, at, id));
  return speaker(seedOf(who) ?? (who as { fighter?: { ped?: { id?: number } } } | null | undefined)?.fighter?.ped?.id ?? id ?? (who as { id?: number } | null | undefined)?.id ?? 0, g, knownVoice(who, g));
}

export function lineSpeaker(s: World | undefined, e: unknown, at?: V3 | null, id?: number | string): Speaker {
  const g = lineGender(e);
  if (!g) return speakerOf(s, e, at, id);
  const o = e as { voice?: unknown; ped?: { id?: number }; name?: string };
  return speaker(seedOf(e) ?? o.ped?.id ?? id ?? o.name ?? 0, g, fittingVoice(o.voice, g) ?? knownVoice(e, g));
}

export function driverSpeaker(s: World | undefined, v: object | null | undefined, sent?: unknown): Speaker {
  const d = driverSaid(s, v), told = statedGender(sent, s?.characters);
  if (told && d && told === d.gender) return speaker(d.appearance.seed ?? 0, told, knownVoice(sent, told) ?? d.voice);
  if (told) return speakerOf(s, sent);
  return speakerOf(s, d ?? sent);
}

export const unseenSpeaker = (seed: string | number, place?: Gender | null): Speaker => speaker(seed, place ?? decideGender({ seed }));

export function roomGender(s: object | undefined): Gender | null {
  const I = (s as { interiors?: { inside?: { room?: { id?: string; name?: string; kind?: string; tenant?: string }; building?: { name?: string }; interior?: { name?: string } } | null; room?(id: string): { name?: string; kind?: string; tenant?: string } | null | undefined } } | undefined)?.interiors;
  const ins = I?.inside;
  if (!ins) return null;
  const room = (ins.room?.id !== undefined ? I?.room?.(ins.room.id) : null) ?? ins.room;
  return placeGender(room?.name, room?.tenant, room?.kind, ins.interior?.name, ins.building?.name);
}

export const groupGender = (s: World | undefined, people: readonly { id: number }[]): Gender | null =>
  sharedGender(people.map((p) => personGender(p, s?.characters)));

export function unnamed(s: World | undefined, def: Pick<SoundDef, 'name'>, at: V3 | null | undefined): Gender {
  if (def.name === 'police_radio') return deskOf('Dispatch').gender;
  const me = (s?.player as { position?: V3 } | undefined)?.position;
  if (!at) return playerGender(s);
  const d = me ? Math.hypot(me.x - at.x, me.z - at.z) : Infinity;
  const g = genderNear(s, at, Math.min(2.5, Math.max(0.01, d)));
  if (g) return g;
  if (d < 2) return playerGender(s);
  return roomGender(s) ?? decideGender({ seed: `${Math.round(at.x)},${Math.round(at.z)}` });
}

export function asked(s: World | undefined, o: { gender?: Gender; who?: unknown; appearance?: Appearance; voice?: unknown; at?: V3 | null } | undefined): Pick<PlayOpts, 'gender' | 'voice' | 'pitch'> {
  if (!o) return {};
  const c = s?.characters;
  const g = statedGender(o.who, c) ?? (isGender(o.appearance?.gender) ? lookGender(o.appearance, c) : null) ?? (isGender(o.gender) ? o.gender : null) ?? sentGender(o.voice)
    ?? lookGender(o.appearance, c) ?? (o.who ? genderAt(s, o.who, o.at) : null);
  if (!g) return {};
  const own = knownVoice(o.who, g) ?? knownVoice({ voice: o.voice }, g), seed = seedOf(o.who) ?? o.appearance?.seed;
  const w = speaker(seed ?? 0, g, own);
  return own || seed !== undefined ? { gender: g, voice: w.voice, pitch: w.pitch } : { gender: g, voice: w.voice };
}

export function riderVoices(s: World | undefined, v: { id: number; object?: { id?: number } }): Speaker[] {
  const seen = ridersOf(s, v);
  if (seen.length > 1) return seen.map((b) => speakerOf(s, b));
  return [0, 1, 2, 3].map((k) => speakerOf(s, { appearance: riderLook(s, v, k) }));
}
