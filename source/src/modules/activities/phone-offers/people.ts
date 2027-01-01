import type { Ctx } from '../../../core/types.ts';
import { decideGender, genderOf, modelGender, personaOf, roleGender, savedGender, type Appearance, type CharactersService, type Gender, type Recurring } from '../../characters/api.ts';
import { BOUTS, COACH } from '../bugwalk/ladder.ts';
import { DRUMLINE, errandRegular, hostOf } from '../missions/regulars.ts';
import { DRIVERS, RIDERS, seatRival } from '../packs/racing/roster.ts';
import { CAST, extra } from '../packs/story/cast.ts';
import { HOSTS } from '../play-world/explore/outings.ts';
import { looks } from '../play-world/orient/course.ts';

export interface WorldPerson { name: string; gender: Gender; role?: string; seed?: string | number;   label?: boolean;   cast?: string }

interface Tie {
  key?: string;
  name: string;
  at?: RegExp;
  hosts?: boolean;
  label?: boolean;
  inline?: Gender;
}

const tour = (i: number): Tie => ({ key: `tour:${i}`, name: 'Tour guide', at: new RegExp(`^tour-${i}$`), label: true });
const racer = (name: string): Tie => ({ key: `racing:${name}`, name, at: /race|racing/ });
const TIES: Record<string, Tie> = {
  'roam.odette': { key: 'orient-Odette', name: 'Odette', at: /^explore-hunt/ },
  'roam.mikko': { key: 'orient-Mikko', name: 'Mikko', at: /^explore-compass/ },
  'roam.renata': { key: 'explore-guide', name: 'Renata', at: /^explore-guide/ },
  'roam.luz': { key: 'explore-lantern', name: 'Luz', at: /^explore-lantern/ },
  'roam.amadi': { name: 'Professor Amadi', at: /^explore-treasure/ },
  'roam.frankie': tour(0), 'roam.robin': tour(1), 'roam.sam': tour(2),
  'jobs.odalys': { key: 'errands:Odalys', name: 'Odalys', at: /^errands-mail/ },
  'jobs.ines': { key: 'errands:Ines', name: 'Ines', at: /^errands-rover/ },
  'jobs.pip': { key: 'errands:Pip', name: 'Pip', at: /^errands-party/ },
  'jobs.robin': { key: 'veo:Robin', name: 'Robin', at: /veo/, inline: 'female' },
  'jobs.odessa': { name: 'Nurse Odessa', at: /medic/ },
  'jobs.moss': { name: 'Sergeant Moss', at: /pursuit|chase/ },
  'jobs.okafor': { name: 'Chief Okafor', at: /fire/ },
  'jobs.juniper': { name: 'Marshal Juniper', at: /parade/ },
  'jobs.dez': { name: 'Dez', at: /repo|pickup|show|garage/ },
  'play.brandt': { key: 'sparring:coach', name: 'Coach Brandt', at: /sparring/ },
  'play.deja': { key: 'drumline:0', name: 'Captain Deja', at: /drums/ },
  'play.theo': { key: 'fair:Theo', name: 'Theo', at: /fair/ },
  'play.darius': { name: 'Darius', at: /^pastimes-hoops/, hosts: true, inline: 'male' },
  'play.imani': { name: 'Imani', at: /^pastimes-disc/, hosts: true, inline: 'female' },
  'play.reyes': { name: 'Coach Reyes', at: /^pastimes-kicks/, hosts: true, inline: 'male' },
  'play.marisol': { name: 'Marisol', at: /^pastimes-volley/, hosts: true, inline: 'female' },
  'play.rory': { name: 'Rory', at: /^skate-calls/, hosts: true },
  'play.tess': { name: 'Tess', at: /^skate-jam/, hosts: true },
  'play.gus': { name: 'Gus', at: /^insideunion/ },
  'race.trent': racer('Trent'), 'race.ozzie': racer('Ozzie'), 'race.brick': racer('Brick'),
  'race.nell': racer('Auntie Nell'), 'race.kota': racer('Kota'), 'race.bo': racer('Big Bo'),
  'race.maren': { key: 'Study buddy', name: 'Study buddy', at: /^dash/, label: true },
  'race.vega': { name: 'Coach Vega', at: /parking/, hosts: true, inline: 'female' },
  'race.okafor': { name: 'Mr. Okafor', at: /exam/, hosts: true, inline: 'male' },
  'world.zip': { key: 'Zip', name: 'Zip' },
  'world.casey': { key: 'Casey', name: 'Casey', at: /^intro/ },
  'world.hollis': { key: 'errands:Hollis', name: 'Hollis', at: /^errands-rover/ },
  'world.malik': { key: 'sparring:Malik', name: 'Malik', at: /sparring/ },
  'world.marisol': { name: 'Marisol', at: /^insideunion/ },
  'world.mo': { key: 'story:mo', name: 'Mo', at: /^story/ },
  'world.kofi': { key: 'story:kofi', name: 'Kofi', at: /^story/ },
};
for (const [id, w] of Object.entries(CAST)) TIES[`story.${id}`] = { key: `story:${id}`, name: w.name, at: /^(story|intro)/ };

interface Cast { name: string; gender?: Gender | null; sex?: Gender | null; role?: string; seed?: string | number }

const of = (c: Cast, seed: string | number): WorldPerson => {
  const p = personaOf({ gender: genderOf(c), role: c.role, name: c.name, seed: c.seed ?? seed });
  return { name: p.name, gender: p.gender, ...(c.role && { role: c.role }), seed: c.seed ?? seed };
};

let cast: Map<string, WorldPerson> | null = null;
function casters() {
  if (cast) return cast;
  const out = new Map<string, WorldPerson>();
  const note = (w: Recurring) => { out.set(w.id ?? w.name, of(w, w.id ?? w.name)); };
  const C = {
    castFor(w: Recurring) { note(w); return { gender: out.get(w.id ?? w.name)!.gender }; },
    setDriver() {},
    models: () => [],
  } as unknown as CharactersService;
  const run = (f: () => void) => { try { f(); } catch (e) { console.warn('[phone] people', e); } };
  run(() => {
    for (const [seed, shirt] of [[4127, '#ff5f05'], [900, '#13294b'], [901, '#13294b'], [902, '#13294b'], [5150, '#7b4fd6'], [9077, '#d8264f']] as const) {
      const w = hostOf({ seed, shirt });
      if (w) note(w);
    }
    for (const seed of [51, 17, 26, 61]) errandRegular(C, seed);
    note(DRUMLINE[0]);
    note(COACH);
    for (const b of BOUTS) for (const x of b.boxers) note(x.who);
  });
  run(() => { for (const r of [...RIDERS, ...DRIVERS]) seatRival(C, {}, r); });
  run(() => {
    const ctx = { services: { characters: C } } as unknown as Ctx;
    looks.odette(ctx); looks.mikko(ctx);
  });
  run(() => { for (const [id, w] of Object.entries(HOSTS)) out.set(id, of({ ...w.look, name: w.name }, w.look.seed ?? id)); });
  run(() => {
    for (const [id, w] of Object.entries(CAST)) out.set(`story:${id}`, of({ ...w, seed: w.look.seed }, id));
    const mo = extra('Mo', 4470, 'male'), kofi = extra('Kofi', 3118, 'male');
    out.set('story:mo', of({ ...mo, seed: 4470 }, 4470));
    out.set('story:kofi', of({ ...kofi, seed: 3118 }, 3118));
  });
  return (cast = out);
}

interface Body { gender?: Gender; role?: string; name?: string; appearance?: Appearance }
export function bodyGender(b: Body | null | undefined, C?: CharactersService): Gender | null {
  if (!b) return null;
  const g = roleGender(b.role ?? b.appearance?.role) ?? genderOf(b);
  if (g) return g;
  const a = b.appearance;
  if (!a) return null;
  const told = C?.genderOf?.(a);
  if (told) return told;
  const m = a.model ? C?.models?.().find((k) => k.id === a.model) : undefined;
  return savedGender(a.identity) ?? (m ? modelGender(m) : a.model ? modelGender({ id: a.model }) : null);
}

interface Live { name?: string; role?: string; source?: string; alive?: boolean; look?: Appearance; actor?: Body | null; ped?: Body | null; body?: Body | null; activity?: { id: string } | null; position?: { x: number; z: number } }

function waiting(ctx: Ctx, t: Tie, p: Live) {
  if (p.activity || p.source !== 'hosts' || p.role !== 'host' || !p.position || !t.at) return false;
  const A = ctx.services.activities as { acts?: readonly { id: string; at: readonly number[] }[]; list?: readonly { id: string; at: readonly number[] }[] } | undefined;
  return (A?.acts ?? A?.list ?? []).some((a) => t.at!.test(a.id) && Math.hypot(a.at[0] - p.position!.x, a.at[1] - p.position!.z) < 15);
}
const liveGender = (p: Live, C?: CharactersService) => bodyGender(p.actor, C) ?? bodyGender(p.ped, C) ?? bodyGender(p.body, C) ?? bodyGender(p.look ? { appearance: p.look } : null, C);

function live(ctx: Ctx, t: Tie): WorldPerson | null {
  const list = (ctx.services.real?.people ?? []) as readonly Live[];
  let host: WorldPerson | null = null;
  for (const p of list) {
    if (p.alive === false) continue;
    const named = !!p.name && (p.name === t.name || p.actor?.name === t.name), id = p.activity?.id ?? '';
    const here = !!t.at?.test(id) || named && waiting(ctx, t, p);
    if (t.at && !here && !(t.key?.startsWith('story:') && p.source === 'story')) continue;
    if (!named && !(t.hosts && here && !p.name && (p.role === 'host' || p.role === 'ally') && p.source !== 'hosts')) continue;
    const gender = liveGender(p, ctx.services.characters);
    if (!gender) continue;
    const role = p.actor?.role ?? p.look?.role;
    const who = { name: p.actor?.name || p.name || t.name, gender, ...(role && { role }), ...(t.label && { label: true }) };
    if (named) return who;
    host ??= who;
  }
  return host;
}

function saved(ctx: Ctx, key: string): string | null {
  const raw = ctx.state?.flags?.['characters.regulars'];
  if (typeof raw !== 'string') return null;
  try { const v = (JSON.parse(raw) as Record<string, unknown>)[key]; return typeof v === 'string' ? v : null; } catch { return null; }
}

export function worldPerson(id: string, ctx?: Ctx | null): WorldPerson | null {
  const t = Object.hasOwn(TIES, id) ? TIES[id] : null;
  if (!t) return null;
  const now = ctx ? live(ctx, t) : null;
  if (now) return { ...now, cast: t.name };
  const c = t.key ? casters().get(t.key) : undefined;
  if (c) return { ...c, cast: t.name, ...(t.label && { label: true }) };
  const model = ctx && t.key ? savedGender(saved(ctx, t.key)) : null;
  if (!model && !t.inline) return null;
  const seed = t.key ?? id;
  return { name: t.name, gender: decideGender({ gender: model ?? t.inline, name: t.name, seed }), seed };
}

export function hostIn(ctx: Ctx | null | undefined, id: string): WorldPerson | null {
  if (!ctx) return null;
  for (const p of (ctx.services.real?.people ?? []) as readonly Live[]) {
    if (p.alive === false || p.role !== 'host' || p.activity?.id !== id || p.source === 'hosts') continue;
    const gender = liveGender(p, ctx.services.characters), name = p.actor?.name || p.name || '';
    if (gender) return { name, gender };
  }
  return null;
}

export const hostsActivity = (id: string, activity: string) => Object.hasOwn(TIES, id) && !!TIES[id].at?.test(activity);

export function contactNamed(name: string, activity = '') {
  let any: string | null = null;
  for (const [id, t] of Object.entries(TIES)) {
    if (t.name !== name) continue;
    if (activity && t.at?.test(activity)) return id;
    if (!t.label) any ??= id;
  }
  return any;
}
