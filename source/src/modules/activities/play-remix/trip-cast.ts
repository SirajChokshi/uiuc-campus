import { type Appearance, type CharactersService, type ModelInfo, pickModel } from '../../characters/api.ts';
import { TRIP_CAST } from '../packs/roadtrips/voices.ts';
import { roleAmong } from '../persona.ts';
import type { Folk, TripWorld, Want } from '../play-world/trips/cast.ts';
import { type CastAsk, castLook, type CastLook, keepLook, keptFits, knownModels, recurringLook, spawning, stampLook } from './persona.ts';

type Ctx = { services: { characters?: CharactersService } };

export function tripLook(ctx: Ctx, plain: Appearance, ask: CastAsk, part?: RegExp): CastLook {
  const C = ctx.services.characters, want = castLook(plain, ask, C);
  const cast = knownModels(C?.models?.() ?? []).filter((m) => !m.onCall && m.outfit !== 'player' && m.outfit !== 'police' && !/winter/i.test(m.season)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const easy = (m: ModelInfo) => (m.outfit === 'casual' || m.outfit === 'student') && /^(student|grad_student|casual|visitor|fan)?$/.test(m.occupation ?? '') && !m.backpack;
  const fitsPart = (m: ModelInfo) => !!part && part.test(`${m.id} ${m.occupation ?? ''}`);
  const pool = cast.filter((m) => easy(m) || fitsPart(m)), suits = (m: ModelInfo) => (part ? fitsPart(m) : m.outfit === want.outfit);
  const m = pickModel(pool, want.gender, want.seed ?? 0, suits), { shirt, ...rest } = want;
  const fallback = castLook(m ? { ...rest, outfit: m.outfit, backpack: false, model: m.id, ...(m.tintable && shirt ? { shirt } : {}) } : want, { ...ask, role: want.role, gender: want.gender }, C);
  if (!ask.name) return fallback;
  const known = TRIP_CAST.find((t) => t.name === ask.name && t.id === `trip:${ask.name}`);
  if (known) return recurringLook(C, known, fallback, known.role, TRIP_CAST);
  return recurringLook(C, { name: ask.name, id: `trip:${ask.name}`, gender: want.gender, shirt: want.shirt, backpack: false, outfit: want.outfit === 'player' ? undefined : want.outfit, ...(part ? { likes: part.source.split('|') } : {}) }, fallback, want.role);
}

export function tripPerson(tw: TripWorld, id: string, who: string, w: Want, ask: CastAsk, C: CharactersService | undefined = tw.ctx?.services?.characters): Folk | null {
  const look = keepLook(w.look, ask, C), want = { ...w, look };
  const clear = (m: Folk | null | undefined) => keeps(m, look, ask.name, C);
  tw.forget?.(id);
  clear(tw.set?.get?.<Folk>(id));
  return keptFolk(tw, () => tw.person(id, who, want), clear);
}

export function keeps(m: Folk | null | undefined, look: CastLook, name?: string | null, C?: CharactersService) {
  if (!m?.look) return true;
  if (m.a?.gender ? m.a.gender === look.gender : keptFits(m.look, look, C)) { m.look = stampLook({ ...m.look, role: roleAmong(look.role, m.look.role) }, { role: look.role, name, gender: look.gender }, C); return true; }
  m.end();
  return false;
}

export function keptFolk(tw: TripWorld, make: () => Folk | null, ok: (m: Folk | null) => boolean): Folk | null {
  const spawn = () => spawning(tw.ctx?.services?.pedestrians, make);
  let m = spawn();
  for (let i = 0; i < 3; i++) { if (ok(m)) break; m = spawn(); }
  return m;
}
