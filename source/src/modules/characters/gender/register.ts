import { familyGender, idGender } from './body.ts';
import { GENDERS, isGender, type Gender } from './core.ts';
import { GENDERED_ROLES, roleGender } from './roles.ts';

export interface BodyEntry { id: string; category?: string; subcategory?: string; path?: string; tags?: string[]; extra?: Record<string, unknown>; lods?: { level?: number; gender?: unknown }[] }
export interface BodyDeclaration {
  gender: Gender;
  roles: string[];
  for?: string;
}

const OUTFITS = ['casual', 'student', 'police', 'staff', 'athlete', 'player'];
const EVERYDAY = ['grad_student', 'visitor', 'fan'];
const TEAMS = /team|softball|football|baseball|hockey|wrestling|volleyball|soccer|quarterback|linebacker/;
const norm = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, '_');
const kitFamily = (e: BodyEntry) => (e.extra?.crowd_kit as { family?: unknown } | undefined)?.family;
const kitUniforms = (e: BodyEntry) => Object.keys((e.extra?.crowd_kit as { uniforms?: object } | undefined)?.uniforms ?? {});

export const isBody = (e: BodyEntry) => e.category === 'characters' && /\.(glb|gltf)$/i.test(e.path ?? '') && !/arm|hand/.test(e.subcategory ?? '')
  && (e.extra?.gender !== undefined || e.extra?.sex !== undefined || e.extra?.roles !== undefined || e.extra?.role !== undefined || e.extra?.crowd_kit !== undefined
    || OUTFITS.includes(e.subcategory ?? '') || (e.tags ?? []).some((t) => OUTFITS.includes(t)));

export function bodyOf(e: BodyEntry): { gender: Gender | null; roles: string[]; for?: string } {
  const x = e.extra ?? {}, gender = isGender(x.gender) ? x.gender : isGender(x.sex) ? x.sex : familyGender(kitFamily(e));
  const said = Array.isArray(x.roles) ? x.roles : [x.role ?? e.subcategory, x.occupation, ...kitUniforms(e)];
  const roles = [...new Set(said.filter((r): r is string => typeof r === 'string' && !!r.trim()).map(norm))];
  return { gender, roles, ...(typeof x.for === 'string' && x.for ? { for: x.for } : {}) };
}

export function bodyFaults(e: BodyEntry): string[] {
  const x = e.extra ?? {}, b = bodyOf(e), out: string[] = [];
  if (!b.gender) out.push('declares no gender');
  for (const k of ['gender', 'sex']) if (x[k] !== undefined && !isGender(x[k])) out.push(`extra.${k} is ${String(x[k])}, not female or male`);
  if (isGender(x.gender) && isGender(x.sex) && x.gender !== x.sex) out.push(`gender ${x.gender} disagrees with sex ${x.sex}`);
  if (x.roles !== undefined && (!Array.isArray(x.roles) || x.roles.some((r) => typeof r !== 'string' || !r.trim()))) out.push('extra.roles is not a list of roles');
  if (!b.roles.length) out.push('declares no roles');
  if (!b.gender) return out;
  const kit = familyGender(kitFamily(e)), id = idGender(e.id);
  if (kit && kit !== b.gender) out.push(`kit family is ${kit}, not ${b.gender}`);
  if (id && id !== b.gender) out.push(`id says ${id}, not ${b.gender}`);
  for (const r of b.roles) { const g = roleGender(r); if (g && g !== b.gender) out.push(`role ${r} needs ${g}, not ${b.gender}`); }
  for (const l of e.lods ?? []) if (l.gender !== undefined && l.gender !== b.gender) out.push(`a level of detail is ${String(l.gender)}, not ${b.gender}`);
  return out;
}

export const bodyListFaults = (list: readonly BodyEntry[]) => list.filter(isBody).flatMap((e) => bodyFaults(e).map((f) => `${e.id}: ${f}`));

export function bodyGaps(list: readonly BodyEntry[]): { role: string; needs: Gender }[] {
  const has = new Map<string, Set<Gender>>();
  for (const e of list.filter(isBody)) {
    const b = bodyOf(e);
    if (!b.gender || b.for) continue;
    for (const r of b.roles) if (!roleGender(r)) has.set(r, (has.get(r) ?? new Set()).add(b.gender));
  }
  return [...has].filter(([, g]) => g.size === 1).flatMap(([role, g]) => GENDERS.filter((k) => !g.has(k)).map((needs) => ({ role, needs })));
}

const gendered = (r: string) => Object.hasOwn(GENDERED_ROLES, r) || !!roleGender(r);
const outfitFor = (roles: string[]) => roles.find((r) => OUTFITS.includes(r)) ?? (roles.some((r) => TEAMS.test(r)) ? 'athlete'
  : roles.some((r) => !gendered(r) && !EVERYDAY.includes(r)) ? 'staff' : 'student');

export function declaredBody<T extends BodyEntry>(e: T): T {
  const x = e.extra ?? {};
  if (x.gender === undefined && x.roles === undefined && x.for === undefined) return e;
  const b = bodyOf(e), outfit = outfitFor(b.roles), job = b.roles.find((r) => !OUTFITS.includes(r) && !gendered(r));
  return { ...e, tags: [...new Set([...(e.tags ?? []), ...b.roles.filter((r) => !gendered(r))])],
    extra: { ...x, ...(b.gender && { sex: b.gender }), role: x.role ?? outfit, occupation: x.occupation ?? job ?? outfit } };
}

export function reservedBody(e: BodyEntry) {
  const b = bodyOf(e);
  return !!b.for || (Array.isArray(e.extra?.roles) && b.roles.length > 0 && b.roles.every(gendered));
}

export function bodyFitsRole(roles: readonly string[], role: string | null | undefined) {
  if (!role) return false;
  const want = norm(role), words = ` ${want.replace(/_/g, ' ')} `;
  return roles.some((r) => r === want || (gendered(r) && (words.includes(` ${r.replace(/_/g, ' ')} `) || (r === 'wcs' && /women in comp/.test(words)))));
}
