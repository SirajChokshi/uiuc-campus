
import type { Appearance, CharactersService, ModelInfo } from '../../characters/api.ts';
import { makeLook } from '../../characters/looks.ts';
import type { Hall, Place } from '../../indoorlife/rooms.ts';
import { wrongHere } from './rule-life-crowd.ts';

type Outfit = NonNullable<Appearance['outfit']>;
type Faces = Pick<CharactersService, 'resolve' | 'models'>;
interface Dressed { look: Appearance }
type Trade = 'office' | 'teach' | 'library' | 'medical' | 'research' | 'food' | 'retail' | 'works' | 'fire' | 'other';

const ALSO: Partial<Record<Outfit, Outfit[]>> = { student: ['casual'], casual: ['student'], athlete: ['student', 'casual'] };
const SPORTY = /sport|gym|jog|runn|athlet|shorts|tank|track|leggings|yoga|fitness|jersey/i;
const TOPS = ['#7c2f38', '#2f5a4e', '#d6d0c2', '#3b4a6b', '#b8923f', '#5b6840', '#665073', '#2e3034', '#a3b3c4', '#a85a44', '#c4969c', '#4f7396'];
const OFFICE = ['#e2e7ec', '#b9cde3', '#d9d2e6', '#e9e0d0', '#9fb0c4', '#5d6d7e', '#a7b8a0'];
const SHIRTS: Partial<Record<Trade, string[]>> = {
  medical: ['#3f7fa6', '#3f8f8a', '#6c7fb0', '#7a5c8a'],
  research: ['#eeeeea', '#dfe3e6', '#c9d3de', '#b7c9c4'],
  food: ['#2f3237', '#e6e6e3', '#7a3b32', '#3d5a4c'],
  retail: ['#3f5f8a', '#8a3f3a', '#4d6b52', '#5d6d7e'],
  fire: ['#1f2a44', '#26324d', '#2b3550', '#3a3f4b'],
  works: ['#4a5a6e', '#8a7658', '#3b4252', '#5c6b52'],
};
const JOBS: [Trade, RegExp][] = [
  ['fire', /fire_?fighter|fireman/],
  ['food', /food|cook|chef|barista|server|bartender|baker|apron/],
  ['medical', /nurse|doctor|medic|scrub|physician|clinician|dentist|surgeon|paramedic|veterinar/],
  ['research', /research|scientist|lab_?coat|chemist/],
  ['other', /driver|pilot|security|guard|soldier|tactical|military/],
  ['works', /(^|[ _])(worker|grounds)|maintenance|mechanic|facilities|construction|hi_?vis|custodian|janitor|hard_?hat/],
  ['retail', /clerk|cashier|shopkeeper|retail|sales/],
  ['library', /librarian/],
  ['teach', /professor|teacher|lecturer|instructor|faculty/],
  ['office', /office|desk|business|receptionist|administrator|teller|banker|lawyer|professional|blazer/],
];
const jobOf = (s: string): Trade | undefined => JOBS.find(([, re]) => re.test(s))?.[0];
const DUTY = new Set<Trade | undefined>(['fire', 'food', 'medical', 'research', 'other', 'works']);
const COLOURS = new Map<string, Trade>();
for (const [t, l] of [['medical', '#3f7fa6 #2f8a83 #34497a'], ['research', '#eeeeea #e6e9ec'], ['food', '#2b2b2e #7a2e2a #e8e6e0'], ['retail', '#2f5d50 #8c3b32'], ['works', '#4a5a6e #8a7658 #5c6650'], ['fire', '#1f2a44 #26324d'], ['office', '#dbe2ea #b8cbe0 #e4ddcc #5d6d7e'], ['teach', '#c9d6c2 #b9cde3 #d9d2e6']] as [Trade, string][]) for (const c of l.split(' ')) COLOURS.set(c, t);

const ROOMS: [Trade, RegExp][] = [
  ['food', /^(dining|dining_room|cafe|restaurant|kitchen_pro|bar|counter)$/], ['medical', /^clinic$/], ['research', /^lab$/], ['works', /^workshop$/],
  ['retail', /^(shop|mailroom)$/], ['teach', /^(classroom|lecture|music)$/], ['library', /^library$/],
];
const STUDY = /^(library|classroom|lecture|computer_lab|lab|dining|cafe|restaurant|gallery)$/;
const SMART = /business|blazer|suit|cardigan|sweater|knit|blouse|oxford|button|tweed|professional/;
const LOUD = /fan|gameday|jersey|shorts|tank|sundress|summer|rain|winter|older|elderly|retired|orange|hoodie|lumberjack|flannel|plaid/;
const COLD = /winter|cold|snow|autumn|fall|spring/;

const next = (seed: number, i: number) => (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(i + 1, 0x2c1b3c6d)) >>> 1;
const worn = (a: Appearance) => { const m = /^kept:\d+:(.+)$/.exec(a.identity ?? '')?.[1]; return m === '-' ? '' : m; };

interface Pool { n: number; info: Map<string, ModelInfo>; job: Map<string, Trade | undefined>; smart: string[]; of: Map<string, string[]>; done: Map<string, Appearance[]> }
const pools = new WeakMap<object, Pool>();
function poolOf(faces: object, models: ModelInfo[]): Pool {
  let P = pools.get(faces);
  if (P && P.n === models.length) return P;
  P = { n: models.length, info: new Map(), job: new Map(), smart: [], of: new Map(), done: new Map() };
  for (const m of models) {
    const about = `${m.id} ${m.name}`.toLowerCase(), job = (m.occupation ?? '').toLowerCase();
    P.info.set(m.id, m);
    const t = m.outfit === 'staff' ? jobOf(job) ?? jobOf(about) : DUTY.has(jobOf(job)) ? jobOf(job) : undefined;
    P.job.set(m.id, t);
    if ((m.outfit === 'casual' || m.outfit === 'student') && !t && !m.backpack && !COLD.test(m.season) && SMART.test(about) && !LOUD.test(about)) P.smart.push(m.id);
  }
  pools.set(faces, P);
  return P;
}

interface Post { trade: Trade;   yard: boolean; campus: boolean; care: boolean;   named: boolean;   wardrobe?: Partial<Record<string, string[]>> }
function postOf(kind: string, where?: { hall: Hall; p: Place }): Post {
  const v = (where?.hall.venue ?? {}) as { trade?: string; setting?: string; is?: string; wardrobe?: Partial<Record<string, string[]>> }, u = (where?.p.use ?? {}) as { as?: string; trade?: string; back?: boolean };
  const r = where?.p.info.room, as = u.as ?? kind, raw = (r?.kind ?? '').toLowerCase(), side = v.is === 'fire' ? 'fire' : v.trade ?? v.setting ?? '';
  let trade: Trade = u.trade && u.trade !== 'plain' && u.trade !== 'coach' && u.trade !== 'police' ? u.trade as Trade : ROOMS.find(([, re]) => re.test(as))?.[0] ?? 'office';
  if (as === 'counter') trade = /nurse/.test(raw) ? 'medical' : /circulation/.test(raw) ? 'library' : /checkout|pharm|ticket|service/.test(raw) ? 'retail' : trade;
  const care = side === 'medical' || trade === 'medical';
  if (side === 'fire' && !r?.tenant) trade = 'fire';
  else if (side === 'medical' && trade !== 'food' && trade !== 'office') trade = 'medical';
  const studious = !!where && where.hall.places.some((q) => q.info.kind === 'library');
  const yard = trade === 'works' || !!u.back || (side === 'works' && !studious && !STUDY.test(as));
  return { trade, yard, campus: side === 'campus' || side === 'dorm' || side === 'research', care, named: !!u.trade, wardrobe: v.wardrobe };
}

export function distinct(faces: Faces | undefined, room: string, kind: string, cast: Dressed[], where?: { hall: Hall; p: Place }) {
  if (!faces?.resolve || !cast.length) return;
  const settle = (a: Appearance) => faces.resolve!(a, { lasting: true });
  const models = (faces.models?.() ?? []).filter((m) => !m.onCall);
  if (!models.length) return;
  const P = poolOf(faces, models);
  const key = `${room}|${cast.map((q) => q.look.seed).join()}`;
  const had = P.done.get(key);
  if (had) { cast.forEach((q, i) => { q.look = { ...had[i] }; }); return; }
  const post = postOf(kind, where), tint = (a: Appearance) => (a.shirt && !post.named ? COLOURS.get(a.shirt) : undefined);

  const pool = (a: Appearance) => {
    const k = `${a.outfit}|${a.occupation ?? ''}|${!!a.backpack}`;
    let l = P.of.get(k);
    if (!l) {
      const seen = new Set<string>();
      for (let i = 0; i < 48; i++) { const m = worn(settle({ seed: next(7919, i), outfit: a.outfit, occupation: a.occupation, backpack: a.backpack })); if (m) seen.add(m); }
      P.of.set(k, (l = [...seen]));
    }
    return l;
  };
  const used = new Set<string>(), tops = new Set<string>();
  const child = (m: string) => wrongHere(kind, { model: `${m} ${P.info.get(m)?.name ?? ''}` });
  const fits = (m: string, a: Appearance) => !used.has(m) && !child(m) && !DUTY.has(P.job.get(m)) && (a.backpack !== false || !P.info.get(m)?.backpack);
  const top = (list: string[], seed: number) => { for (let i = 0; i < list.length; i++) { const c = list[(seed + i) % list.length]; if (!tops.has(c)) return c; } return list[seed % list.length]; };
  const made = (a: Appearance, seed: number, trade?: Trade): Appearance => {
    const outfit = a.outfit ?? 'casual';
    let s = seed, L = makeLook({ seed: s, outfit }, s);
    for (let i = 0; i < 6 && tops.has(L.shirt); i++) { s = next(seed, i); L = makeLook({ seed: s, outfit }, s); }
    const shirt = outfit === 'police' ? a.shirt : outfit === 'staff' ? (a.shirt && !tops.has(a.shirt) ? a.shirt : top((trade && SHIRTS[trade]) ?? OFFICE, s)) : tops.has(L.shirt) ? top(TOPS, s) : a.shirt;
    tops.add(shirt ?? L.shirt);
    return { seed: s, outfit, skin: L.skin, ...(shirt && { shirt }), ...(a.pants && { pants: a.pants }), backpack: a.backpack };
  };
  const families = models.filter((m) => m.uniforms).map((m) => m.id);
  const spare = (a: Appearance, seed: number, trade?: Trade): Appearance => {
    const g = made(a, seed, trade);
    if (!families.length || g.outfit === 'police') return g;
    const { skin: _, ...rest } = g;
    return settle({ ...rest, seed, model: families[seed % families.length] });
  };
  const wear = (a: Appearance, seed: number, m: string): Appearance => { used.add(m); return settle({ outfit: a.outfit, occupation: a.occupation, backpack: a.backpack, seed, identity: `kept:${seed}:${m}` }); };

  const tradeOf = (a: Appearance): Trade => {
    const asked = a.model ? P.job.get(a.model) ?? post.trade : (a.occupation && jobOf(a.occupation.toLowerCase())) || tint(a) || post.trade;
    return asked === 'works' && !post.yard ? post.trade : asked;
  };
  const suits = (m: string, t: Trade) => {
    const j = P.job.get(m);
    if (j === t) return true;
    if (j === 'medical') return post.care;
    if (j === 'works') return post.yard;
    if (j && DUTY.has(j)) return false;
    if (DUTY.has(t) && t !== 'research') return false;
    if (j === 'teach') return t === 'office' ? post.campus : t === 'library' || t === 'research';
    if (j === 'retail') return t === 'library';
    return j === 'office' || j === 'library' || P.smart.includes(m) || (!j && P.info.get(m)?.outfit === 'staff');
  };
  const staff = (a: Appearance, seed: number): Appearance => {
    const t = tradeOf(a), stated = !!(a.model || a.occupation);
    if (!a.model || P.info.get(a.model)?.uniforms) {
      const jobs = [...new Set(models.flatMap((x) => x.uniforms ?? []))];
      const named = a.occupation && jobs.find((j) => j === a.occupation!.toLowerCase());
      const own = jobs.filter((j) => jobOf(j.toLowerCase()) === t);
      const near = own.length ? own : t === 'library' ? jobs.filter((j) => jobOf(j.toLowerCase()) === 'office') : [];
      const job = named || (a.occupation && jobOf(a.occupation.toLowerCase()) && own.length ? a.occupation : near[seed % Math.max(1, near.length)]);
      if (job) return settle({ seed, outfit: 'staff', occupation: job, backpack: false });
    }
    if (post.wardrobe && post.named) {
      if (!stated && !a.shirt && !a.skin) return a;
      const fixed = settle(a), m = worn(fixed);
      if (m === undefined) { if (a.model && used.has(a.model)) return spare(a, seed, t); if (a.model) used.add(a.model); return a; }
      if (m && !used.has(m) && !child(m)) { used.add(m); return fixed; }
      const j = (m && P.job.get(m)) || t;
      return spare(a, seed, DUTY.has(j) ? j : t);
    }
    const fixed = stated ? settle(a) : undefined, m = fixed && worn(fixed);
    if (stated && m === undefined) { if (a.model && !used.has(a.model)) { used.add(a.model); return a; } return spare(a, seed, t); }
    if (m && !used.has(m) && !child(m) && (suits(m, t) || (!!a.model && !P.job.get(m)))) { used.add(m); return fixed!; }
    const free = (x: string) => !used.has(x) && !child(x) && !COLD.test(P.info.get(x)!.season) && P.info.get(x)!.outfit !== 'player';
    const own = models.map((x) => x.id).filter((x) => P.job.get(x) === t && free(x));
    const near = own.length ? own : models.map((x) => x.id).filter((x) => free(x) && suits(x, t));
    if (near.length) return wear({ outfit: 'staff', backpack: false }, seed, near[seed % near.length]);
    const same = !a.shirt || (tint(a) ?? t) === t;
    return spare(same ? a : { outfit: 'staff', backpack: false }, seed, t);
  };

  const order = [...cast.filter((q) => q.look.outfit !== 'staff'), ...cast.filter((q) => q.look.outfit === 'staff')];
  for (const q of order) {
    const a = q.look, seed = a.seed ?? 1;
    if (a.outfit === 'staff') { q.look = staff(a, seed); continue; }
    const fixed = settle(a), m = worn(fixed);
    if (m === undefined) { if (a.model && used.has(a.model)) q.look = made(a, seed); else if (a.model) used.add(a.model); continue; }
    if (!m) { q.look = made(a, seed); continue; }
    const j = P.job.get(m), astray = DUTY.has(j) && !a.occupation && !a.model && !(j === 'medical' && post.care);
    if (!used.has(m) && !child(m) && !astray) { used.add(m); q.look = fixed; continue; }
    const own = { outfit: a.outfit, occupation: a.occupation, backpack: a.backpack };
    const asks: Appearance[] = [own, ...(ALSO[a.outfit ?? 'casual'] ?? []).map((outfit) => ({ outfit, backpack: a.backpack }))];
    let got: Appearance | undefined;
    for (const ask of asks) {
      const l = pool(ask).filter((x) => (fits(x, ask) || (!!ask.occupation && !used.has(x) && P.job.get(x) === j)) && (ask.outfit === a.outfit || (P.info.get(x)?.outfit !== 'staff' && (a.outfit !== 'athlete' || SPORTY.test(`${x} ${P.info.get(x)?.name ?? ''}`)))));
      if (!l.length) continue;
      got = wear(ask, seed, l[seed % l.length]);
      break;
    }
    q.look = got ?? spare(a, seed);
  }
  if (P.done.size > 400) P.done.delete(P.done.keys().next().value!);
  P.done.set(key, cast.map((q) => ({ ...q.look })));
}
