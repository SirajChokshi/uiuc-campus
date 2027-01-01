import { decideGender, firstName, genderOf, isGender, roleGender, type Appearance, type Gender, type Recurring } from '../../../characters/api.ts';
import { roleAmong } from '../../persona.ts';
import { fits, keptGender, namedGender, part, restore, roleAt, seedFor, wear, type Look, type Part } from '../../packs/jobs/people.ts';
import type { Call, Place, Recipe, VictimSpec } from './api.ts';

const LIVES = /resident|freshman|sophomore|junior|senior|student|tenant|roommate|homeowner|night owl|cramming|member|pledge|player|athlete|tutor|\bRA\b/i;
const WORKS = /teaching assistant|cook|chef|baker|driver|tech|worker|professor|neighbou?r|commuter|fan|alum|visit|bystander|passerby|band/i;
const DOORSTEP = /neighbou?r|jogger|victim|homeowner|tenant/i;

export const fireRole = (role: string, ...place: (string | undefined)[]) => (LIVES.test(role) && !WORKS.test(role) ? roleAt(role, ...place) : role);
const homes = (p: Place) => [p.name, p.facade?.building?.name, p.stop?.name, roleGender(p.setting) ? p.setting : undefined];
export const fireRoleAt = (role: string, p: Place) => fireRole(role, ...homes(p));
export const trappedRole = (role: string, p: Place, how?: VictimSpec['how']) =>
  how === 'car' || how === 'roof' ? role : how === 'door' && DOORSTEP.test(role) ? roleAt(role, ...homes(p)) : fireRoleAt(role, p);

type Cast = Parameters<typeof keptGender>[0];
type Trapped = Pick<VictimSpec, 'name' | 'role' | 'gender' | 'extra'> & { how?: VictimSpec['how']; at?: VictimSpec['at'] };

export function victimPart(v: Trapped, p?: Place, more: Partial<Recurring> = {}, C?: Cast): Part {
  const role = v.role || 'resident', kept = v.extra?.part as string | undefined, home = v.extra?.home as string | undefined;
  const now = p ? (home !== undefined ? fireRole(role, home) : trappedRole(role, p, v.how)) : kept || role;
  const own = more.role !== kept ? more.role : undefined, r = roleAmong(now, role, own, p ? undefined : kept) ?? role;
  const who: Recurring = { id: `fire-${v.name}-${v.role}`, backpack: false, outfit: 'student', ...more, name: v.name, role: r };
  const given = isGender(v.gender) ? v.gender : genderOf(more), open = !roleGender(r) && !namedGender(v.name);
  const saved = open && (!given || v.extra?.drawn) ? keptGender(C, who.id!) : null;
  const back = restore({}, { gender: namedGender(v.name) ?? saved ?? given, role: r, name: v.name, seed: who.id });
  const out = part({ ...who, name: back.name, gender: back.look.gender }, r);
  return !namedGender(out.name) && roleGender(r) ? { ...out, id: `${out.id!.split(':').filter((k) => !isGender(k)).join(':')}:${out.gender}` } : out;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function rename(o: unknown, names: ReadonlyMap<string, string>, keep: string, seen = new Set<unknown>()) {
  if (!names.size || !o || typeof o !== 'object' || seen.has(o)) return;
  seen.add(o);
  const r = o as Record<string, unknown>;
  const k = new RegExp(`(?<![\\p{L}\\p{N}])(${[...names.keys()].sort((a, b) => b.length - a.length).map(escape).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const swap = (s: string) => {
    const one = (t: string) => t.replace(k, (n) => names.get(n)!);
    return keep ? s.split(keep).map(one).join(keep) : one(s);
  };
  for (const key of Object.keys(r)) {
    if (key === 'id' || key === 'part' || key === 'home' || key === 'was' || key === 'model' || key === 'role') continue;
    const v = r[key];
    if (typeof v === 'string') r[key] = swap(v);
    else rename(v, names, keep, seen);
  }
}

const calls = new WeakMap<object, Call>();
export const callOf = (v: Trapped) => (v.extra ? calls.get(v.extra) : undefined);

export function settleVictims(all: readonly Trapped[], p?: Place, C?: Cast, more?: (v: Trapped) => Partial<Recurring> | undefined, recipe?: Recipe): Part[] {
  const call = all.map(callOf).find(Boolean), at = p ?? call?.place;
  const taken = new Set(all.map((v) => v.name)), names = new Map<string, string>();
  const out = all.map((v) => {
    const had = v.extra?.rescue?.cast as Recurring | undefined;
    const who = victimPart(v, at, had ?? more?.(v), C);
    let name = who.name;
    if (name !== v.name) {
      for (let i = 1; taken.has(name) && i < 40; i++) name = firstName(who.gender, `${v.name}:${i}`);
      taken.add(name);
      who.id = who.id?.replace(v.name, name);
      who.name = name;
    }
    const was = new Set([...(v.extra?.was as string[] | undefined ?? []), v.name, had?.name].filter((n): n is string => !!n && n !== name));
    for (const n of was) names.set(n, name);
    if (was.size && /neighbou?r|jogger/i.test(v.role) && roleGender(who.role)) v.role = 'Resident';
    const drawn = !C && !isGender(v.gender) && !genderOf(had) && !namedGender(name);
    v.name = name;
    v.gender = who.gender;
    v.extra = Object.assign(v.extra ?? {}, { part: who.role, ...(was.size ? { was: [...was] } : {}), ...(drawn ? { drawn: true } : {}) });
    if (C) delete v.extra.drawn;
    if (had) { delete had.sex; Object.assign(had, { id: who.id, name, gender: who.gender, role: who.role }); }
    return who;
  });
  for (const v of all) names.delete(v.name);
  const r = call?.recipe ?? recipe;
  rename([call?.lines, call?.extra, r?.extra, r?.spots, r?.stakes, all.map((v) => v.extra)], names, at?.name ?? '');
  if (call) for (const v of all) {
    const twin = call.recipe.victims?.find((o) => o !== v && !!v.at && o.at === v.at);
    if (twin) Object.assign(twin, { name: v.name, gender: v.gender, role: v.role, extra: v.extra });
    calls.set(v.extra!, call);
  }
  return out;
}

export function watcher(call: Pick<Call, 'place' | 'recipe'>, look: Appearance | undefined, who: string, key: string | number = 0): Look {
  const seed = look?.seed ?? seedFor(`${call.place.name}:${who}:${key}`);
  const known = call.recipe.victims?.find((v) => v.name === who);
  if (known) { const w = victimPart(known, call.place); return wear({ ...look, seed }, { role: w.role, name: who, gender: w.gender }); }
  return wear({ ...look, seed }, { role: fireRoleAt(who || 'bystander', call.place), name: who });
}

export const bystander = (call: Pick<Call, 'place' | 'recipe'>, at: readonly [number, number]): Look => watcher(call, { seed: seedFor(`bystander:${at[0]}:${at[1]}`) }, 'bystander');

export function settleCall(call: Call, C?: Cast, live?: readonly Trapped[]) {
  const all = call.recipe?.victims ?? [];
  for (const v of all) { v.extra ??= {}; calls.set(v.extra, call); }
  const said = call.kind === 'rescue' ? call.lines?.who : undefined;
  if (said && all[0] && !all.some((v) => v.name === said)) all[0].extra!.was = [...(all[0].extra!.was as string[] | undefined ?? []), said];
  settleVictims(all, call.place, C);
  live?.forEach((v, i) => {
    const o = all[i];
    if (o && o !== v) Object.assign(v, { name: o.name, gender: o.gender, role: o.role, extra: o.extra });
  });
  const cast = (call.extra?.vehicle as { cast?: { look?: Appearance; lead?: boolean }[] } | undefined)?.cast ?? [];
  cast.forEach((c, i) => { c.look = watcher(call, c.look, c.lead ? call.lines.who : c.look?.occupation ?? 'bystander', i); });
  return call;
}

export function victimName(seed: string | number, role: string, names: readonly string[], taken: readonly string[] = []): { name: string; gender: Gender } {
  const gender = decideGender({ role, seed });
  return { gender, name: firstName(gender, seed, names.filter((n) => !taken.includes(n))) };
}

export function recurringNames(cast: readonly (readonly [string, string, Partial<Recurring>?])[], gender: Gender, idOf: (name: string, role: string) => string, roleOf: (role: string) => string) {
  const usual = cast.filter(([name, role, more]) => {
    const g = decideGender({ gender: more?.gender, role, name, seed: idOf(name, role) });
    return g === (roleGender(roleOf(role)) ?? gender) && fits(name, gender);
  });
  return (usual.length ? usual : cast).map(([name]) => name);
}
