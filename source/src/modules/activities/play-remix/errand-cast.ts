import { type Appearance, type CharactersService, type Gender, pickModel, roleGender } from '../../characters/api.ts';
import { errandRegular } from '../missions/regulars.ts';
import { castLook, type CastLook, keepLook, keptFits, knownModels, recurringLook, stampLook } from './persona.ts';

export function errandLook(seed: number, name: string, role: string, age: 'young' | 'grown', gender?: unknown, C?: CharactersService): CastLook {
  const want = castLook({ seed, outfit: age === 'young' ? 'student' : 'casual', backpack: age === 'young' }, { role, name, gender });
  const fits = age === 'young' ? /^(student|grad_student|casual|fan)?$/ : /^(professor|researcher|clerk|receptionist|casual)$/;
  const list = knownModels(C?.models?.() ?? []).filter((m) => !m.onCall && m.outfit !== 'player' && m.outfit !== 'police' && fits.test(m.occupation ?? '') && !/winter/i.test(m.season)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const m = pickModel(list, want.gender, seed, (q) => age === 'young' || q.occupation !== 'casual');
  const look = m ? { ...want, outfit: m.outfit, model: m.id, backpack: m.backpack } : want;
  const regular = errandRegular(C, seed);
  if (regular && regular.gender === want.gender) return castLook(regular, { role: roleGender(want.role) ? want.role : regular.role || role, name, gender: want.gender }, C);
  return recurringLook(C, { name, id: `errands:${name}`, gender: want.gender, age: age === 'grown' ? 'adult' : 'young', outfit: age === 'grown' ? 'staff' : 'student', backpack: age === 'young' }, look, role);
}

interface Kept { look: Appearance; a: { gender?: Gender; remove(): void } }
interface World { sc?: { get<T>(id: string): T | undefined }; host?: unknown }

export function clearErrand(world: World | null | undefined, name: string, look: CastLook, first: boolean, C?: CharactersService) {
  for (const id of ['host', `who:${name}`]) {
    const m = world?.sc?.get<Kept>(id);
    if (!m?.look || (id === 'host' && (!first || m !== world?.host))) continue;
    if ((m.a.gender ?? null) === look.gender || (!m.a.gender && keptFits(m.look, look, C))) m.look = stampLook(m.look, { role: look.role, name, gender: look.gender }, C);
    else m.a.remove();
  }
}

export const errandWearer = (name: string, look: Appearance, C?: CharactersService) => keepLook(look, { role: 'errand contact', name }, C);
