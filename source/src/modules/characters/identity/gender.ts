import type { Appearance } from '../api.ts';
import { authoredGender, bodyFitsRole, decideGender, isGender, nameGender, readGender, roleGender, type Gender } from '../gender/index.ts';

interface Authored { id: string; name?: string; female?: boolean; tags?: readonly string[]; kit?: { family?: string } | null; extra?: { gender?: unknown; sex?: unknown } | null }
type Old = Appearance & { sex?: unknown; female?: unknown; name?: unknown };

export const shownBy = (m: Authored): Gender | null => authoredGender(m);

let loose = false;
export function allowing<T>(unstated: boolean, f: () => T): T {
  const was = loose;
  loose = unstated;
  try { return f(); } finally { loose = was; }
}

export function wears(m: Authored | null | undefined, gender: Gender | null | undefined, unstated = loose) {
  if (!m || !gender) return true;
  const g = shownBy(m);
  return g ? g === gender : unstated;
}

export const wearable = <T extends Authored>(list: T[], gender: Gender | null | undefined, unstated = loose): T[] =>
  (gender ? list.filter((m) => wears(m, gender, unstated)) : list);

export function askedGender(a: Appearance): Gender | null {
  const o = a as Old;
  return roleGender(a.role) ?? roleGender(a.occupation) ?? readGender(a.gender) ?? readGender(o.sex) ?? (typeof o.female === 'boolean' ? (o.female ? 'female' : 'male') : null);
}

export function wantedGender(a: Appearance): Gender | null {
  const name = (a as Old).name, named = typeof name === 'string' ? nameGender(name) : null;
  return askedGender(a) ?? (isGender(named) ? named : null);
}

export function appearanceGender(a: Appearance, seed: number, model?: Gender | null, share?: number): Gender {
  const o = a as Old;
  return decideGender({ gender: askedGender(a), role: a.role, name: typeof o.name === 'string' ? o.name : null, model, seed, share });
}

export function unasked(a: Appearance): Appearance {
  const { gender: _g, role: _r, sex: _s, female: _f, name: _n, ...rest } = a as Old;
  return rest;
}

const open = new WeakSet<object>();
export const allowUnstated = (o: object) => { open.add(o); };
export const takesUnstated = (o: object | null | undefined) => !!o && open.has(o);

const OFFICER = /^(police|police_?officer|officer|cop|patrol|patrol_?officer|patrolman|patrolwoman|policeman|policewoman|sheriff|deputy|trooper|sergeant|police_sergeant|campus_police)$/;
export const isOfficer = (job: string | null | undefined) => !!job && OFFICER.test(job.toLowerCase().trim().replace(/[\s-]+/g, '_'));

export function bodyForRole<T extends Authored & { roles?: string[]; for?: string }>(w: { models: T[]; reserved?: T[] }, role: string | undefined, gender: Gender | null, r: number): T | null {
  if (!role) return null;
  const list = wearable([...(w.reserved ?? []), ...w.models], gender).filter((m) => !m.for && !!m.roles && bodyFitsRole(m.roles, role));
  return list.length ? list[Math.floor(r * list.length) % list.length] : null;
}
