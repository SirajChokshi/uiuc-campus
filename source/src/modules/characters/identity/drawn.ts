import { familyGender, type DrawnGenders, type Gender } from '../gender/index.ts';
import type { Model } from '../authored.ts';
import { kitLevel } from '../kit/assemble.ts';
import { bit, type Look } from '../looks.ts';
import type { Member, Roster } from '../roster.ts';
import { shownBy } from './gender.ts';

const made = new WeakMap<object, Gender | null>();
const HAIR = bit('hairCrop') | bit('hairLong') | bit('hairBob') | bit('hairPony') | bit('hairBun') | bit('hairQuiff') | bit('hairAfro') | bit('hairCurly');

export function madeFrom<T extends object>(o: T, m: Model, family?: string): T {
  made.set(o, familyGender(family) ?? shownBy(m));
  return o;
}
export function madeOf<T extends { geometry: object }[]>(list: T, m: Model, pieces?: Parameters<typeof kitLevel>[0]): T {
  const family = kitLevel(pieces)?.kit.family;
  for (const d of list) madeFrom(d.geometry, m, family);
  return list;
}
const batches = new WeakMap<object, object>();
export const noteBatch = (m: object, e: object) => { batches.set(m, e); };
export const batchOf = (m: object) => batches.get(m);
export function copied(from: object, to: object) { if (made.has(from)) made.set(to, made.get(from)!); }
export const madeGender = (o: object | null | undefined) => (o ? made.get(o) : undefined);

export const genderDrawn = (R: Roster, m: Member, model: Model | null): Gender => (model && shownBy(model)) ?? R.rowGender(m.slot);
export const genderOfMade = (R: Roster, m: Member, o: object | null | undefined): Gender => madeGender(o) ?? R.rowGender(m.slot);

export function drawnGenders(R: Roster, m: Member, now: Gender | null, levels: (Gender | null)[], batched: boolean): DrawnGenders {
  const row = R.rowGender(m.slot), model = m.model;
  if (!model) return { now: now ?? row, near: levels[0] ?? row, mid: levels[1] ?? row, far: row, impostor: row, levels: levels.length ? levels : [row, row] };
  const own = genderDrawn(R, m, model), all = levels.length ? levels : model.levels.map((l) => familyGender(kitLevel(model.lods.get(l))?.kit.family) ?? own);
  return { now: now ?? own, near: all[0], mid: all[Math.min(1, all.length - 1)], far: batched || !m.proxy ? all[all.length - 1] : row, impostor: row, levels: all };
}

export function standInFor(look: Look, p: Partial<Look> | null | undefined): Look {
  if (!p) return look;
  if (p.female === look.female && (p.fem === undefined || (p.fem > 0.5) === look.female)) return { ...look, ...p };
  return { ...look, ...p, female: look.female, fem: look.fem, beard: 0, parts: ((p.parts ?? 0) & ~HAIR) | bit(look.female ? 'hairLong' : 'hairCrop') };
}
