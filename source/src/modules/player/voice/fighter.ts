import { voiceOf, type Appearance, type Character, type CharactersService, type Gender, type GenderVoice } from '../../characters/api.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { genderAt, knownGender, knownVoice, seedOf, type World } from './gender.ts';

type Cast = Partial<CharactersService> | undefined;
interface Shown { character?(): Character | null | undefined; appearance?: Appearance; look?: Appearance; ped?: Shown }

export function carrying(ped: Ped, of: () => object | null | undefined, c?: Cast): Ped {
  const shown = () => {
    const o = of() as (Shown & { body?(): unknown }) | null | undefined, b = o?.body?.();
    return b && typeof b === 'object' ? b as Shown : o;
  };
  let reading = false;
  const once = <T>(f: () => T | undefined): T | undefined => {
    if (reading) return undefined;
    reading = true;
    try { return f(); } catch { return undefined; } finally { reading = false; }
  };
  const look = () => once(() => {
    for (const o of [shown(), of() as Shown | null | undefined]) {
      const a = o?.character?.()?.appearance ?? o?.appearance ?? o?.look ?? o?.ped?.look;
      if (a?.gender) return a;
    }
    return undefined;
  });
  return Object.defineProperties(ped, {
    appearance: { configurable: true, get: look },
    look: { configurable: true, get: look },
    gender: { configurable: true, get: (): Gender | undefined => once(() => knownGender(shown(), c) ?? knownGender(of(), c) ?? undefined) },
    voice: { configurable: true, get: (): GenderVoice | undefined => { const g = ped.gender; return g ? once(() => knownVoice(shown(), g) ?? knownVoice(of(), g) ?? voiceOf(g, look()?.seed ?? ped.id)) : undefined; } },
  });
}

export function fighterGender(s: World | undefined, f: { position: { x: number; y: number; z: number }; ped?: Ped } | null | undefined, ped?: Ped): Gender {
  const q = ped ?? f?.ped;
  return genderAt(s, { fighter: f ?? undefined, ped: q }, f?.position ?? q?.position, q?.id);
}

export function fighterSaid(s: World | undefined, f: { position: { x: number; y: number; z: number }; ped?: Ped } | null | undefined, ped?: Ped): { gender: Gender; voice: GenderVoice } {
  const q = ped ?? f?.ped, gender = fighterGender(s, f, q), who = { fighter: f ?? undefined, ped: q };
  return { gender, voice: knownVoice(who, gender) ?? voiceOf(gender, seedOf(who) ?? q?.id ?? 0) };
}
