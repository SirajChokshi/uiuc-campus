import type { Appearance } from '../../../characters/api.ts';
import { looks } from '../../play-world/orient/course.ts';
import { castLook, keepLook, type CastLook } from '../persona.ts';
import { lookFor, runnerNamed, RUNNERS as ROSTER } from './roster.ts';

export { lookFor, runnerNamed, runnerOf, type Runner } from './roster.ts';

type Ctx = Parameters<typeof looks.mikko>[0];
type Plain = Appearance & { outfit: 'athlete' | 'student' | 'casual' };
type Key = keyof typeof ROSTER;

const of = (k: Key, plain: Plain) => {
  const { name, role, gender } = ROSTER[k];
  return { ...ROSTER[k], look: castLook(plain, { role, name, gender }) as CastLook & Plain };
};

export const RUNNERS: Record<Key, { name: string; role: string; gender: CastLook['gender']; id: string; look: CastLook & Plain }> = {
  mikko: of('mikko', { seed: 7781, outfit: 'athlete' }),
  sven: of('sven', { seed: 4417, outfit: 'athlete', shirt: '#1f6fd1' }),
  pip: of('pip', { seed: 9120, outfit: 'student', backpack: true }),
  odette: of('odette', { seed: 3121, outfit: 'casual', backpack: true }),
};

const runner = (k: Key) => (ctx: Ctx) => keepLook(looks[k](ctx), { role: ROSTER[k].role, name: ROSTER[k].name, gender: ROSTER[k].gender }, ctx.services.characters);

export const runners = { mikko: runner('mikko'), sven: runner('sven'), pip: runner('pip'), odette: runner('odette') };

export const runnerRole = (name: string) => runnerNamed(name).role;
export const runnerWearer = (name: string, look: Appearance, C?: Ctx['services']['characters']) => lookFor(name, look, C);
