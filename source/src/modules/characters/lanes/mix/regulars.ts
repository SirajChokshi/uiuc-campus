import type { Appearance, Recurring } from '../../api.ts';
import { inSeason, type Model, type Wardrobe } from '../../authored.ts';
import type { Identities } from '../../identity/identities.ts';
import { uniformed } from '../../identity/officer.ts';
import { oneGender } from '../../identity/trade.ts';
import { readKept, writeKept } from './kept.ts';
import { bodyFitsRole, decideGender, isGender, nameGender, oldGender, readGender, roleGender, type Gender } from '../../gender/index.ts';
import { allowUnstated, isOfficer, shownBy, wears } from '../../identity/gender.ts';
import { makeLook, type Outfit } from '../../looks.ts';
import { castKit, dresses, uniformFor } from '../../kit/cast.ts';
import { castOf } from '../../mix.ts';
import { canTint, tintsFor } from '../../tint.ts';

interface Entry { id: string; group?: string; tags?: string[]; license?: unknown; extra?: Record<string, unknown> }
interface Candidate { m: Model; person: string; words: Set<string>; age: number; featured: boolean }

const ON_DUTY = /driver|pilot|surgeon/;
const ELDER = ['elderly', 'senior', 'retired'];
const GROWN = ['older', 'adult', 'middleaged', 'middle_aged', 'parent', 'alumni', 'visitor', 'resident'];
const FORMAL = ['business', 'office', 'professional', 'suit', 'pantsuit', 'blazer', 'visitor'];
const STAID = ['dress', 'sundress', 'cardigan', 'chinos', 'blouse'];
type Flags = Record<string, number | string | boolean>;
const BOOK = 'characters.regulars', MOST = 400;
const RAIN = ['rain', 'raincoat', 'waterproof'];
const GREY = ['#8d8a86', '#aaa7a2', '#5f5a55'];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}
const keyOf = (w: Recurring) => w.id ?? w.name;
const seedOf = (key: string) => 1 + (hash(`seed:${key}`) % 900000) * 64;
const wordsOf = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

export class CastLook {
  private people: Identities;
  private cast: Candidate[];
  private done = new Map<string, Appearance>();
  private flags: () => Flags | undefined;
  private book: Record<string, string> = {};
  private read: unknown;
  private wardrobe: Wardrobe;
  private genders = new WeakMap<Recurring, Gender>();
  private current: Recurring | null = null;
  private guarded = false;

  constructor(w: Wardrobe, people: Identities, entry: (id: string) => Entry | undefined, flags: () => Flags | undefined = () => undefined) {
    this.people = people; this.flags = flags; this.wardrobe = w;
    const all = [...w.models, ...(w.reserved ?? [])].map((m) => ({ m, e: entry(m.id) ?? m, c: castOf(entry(m.id) ?? m, 0) }));
    const heroes = new Set(all.filter(({ m }) => m.role === 'player').map(({ c }) => c.person));
    this.cast = all.filter(({ m, c }) => m.role !== 'player' && !heroes.has(c.person) && inSeason(m.season, w.season)).sort((a, b) => (a.m.id < b.m.id ? -1 : 1)).map(({ m, e, c }) => {
      const words = new Set([...m.tags.map((t) => t.toLowerCase()), ...wordsOf(`${m.id} ${m.name}`), ...m.job.split('_'), m.job].filter(Boolean));
      const said = c.traits.find((t) => t.startsWith('age:'))!.slice(4);
      const age = ELDER.some((k) => words.has(k)) ? 2 : said === 'older' || GROWN.some((k) => words.has(k)) ? 1 : 0;
      return { m, person: c.person, words, age, featured: (e as Entry).extra?.featured === true };
    });
  }

  look(w: Recurring, troupe: readonly Recurring[] = []): Appearance {
    const key = keyOf(w), id = JSON.stringify([w, troupe]);
    this.load();
    const had = this.done.get(id);
    if (had) return { ...had };
    let c = this.known(w);
    if (!c) {
      const taken = new Set<string>();
      for (const o of troupe) { const k = this.known(o); if (k) taken.add(k.person); }
      for (const o of troupe) {
        if (keyOf(o) === key) break;
        const k = this.known(o) ?? this.choose(o, taken);
        if (k) taken.add(k.person);
      }
      c = this.choose(w, taken);
    }
    const out = this.dress(w, c);
    if (c && out.identity && this.book[key] !== out.identity) this.note(key, out.identity);
    this.done.set(id, out);
    return { ...out };
  }

  private load() {
    const raw = this.flags()?.[BOOK];
    if (raw === this.read) return;
    this.read = raw; this.done.clear(); this.book = {};
    try { const b = typeof raw === 'string' ? JSON.parse(raw) : null; if (b && typeof b === 'object' && !Array.isArray(b)) this.book = b; } catch {   }
  }
  private note(key: string, id: string) {
    const f = this.flags();
    if (!f || (!Object.hasOwn(this.book, key) && Object.keys(this.book).length >= MOST)) return;
    this.book[key] = id;
    const raw = JSON.stringify(this.book);
    f[BOOK] = raw; this.read = raw;
  }
  private wanted(w: Recurring): Gender | null {
    const named = nameGender(w.name);
    return roleGender(w.role) ?? readGender(w.gender) ?? readGender(w.sex) ?? (isGender(named) ? named : null);
  }
  private saved(w: Recurring) {
    const key = keyOf(w);
    return Object.hasOwn(this.book, key) ? readKept(this.book[key]) : null;
  }
  private savedGender(w: Recurring): Gender | null {
    const k = this.saved(w);
    if (!k) return null;
    if (k.female !== undefined) return k.female ? 'female' : 'male';
    if (k.model === null) return oldGender({ outfit: outfitOf(w) }, k.seed);
    return this.people.saved.genderOfModel(k.model, this.wardrobe);
  }
  private madeFor(w: Recurring, gender: Gender | null) {
    return this.cast.find((q) => !!q.m.for && (q.m.for === keyOf(w) || q.m.for === w.name) && wears(q.m, gender));
  }
  private genderOf(w: Recurring, model = this.savedGender(w)): Gender {
    return decideGender({ gender: readGender(w.gender), sex: readGender(w.sex), role: w.role, name: w.name, model, seed: keyOf(w) });
  }
  private known(w: Recurring): Candidate | undefined {
    const key = keyOf(w), k = this.saved(w), made = this.madeFor(w, this.wanted(w) ?? this.savedGender(w));
    if (made) return made;
    if (!k?.model || k.seed !== seedOf(key)) return undefined;
    const c = this.cast.find((q) => q.m.id === k.model);
    return c && !c.m.for && wears(c.m, this.genderOf(w), !this.wanted(w)) && this.suits(w, c.m) ? c : undefined;
  }
  private suits(w: Recurring, m: Model) { return !officer(w) || uniformed(m); }
  private open(m: Model) { return !m.for && !(m.roles?.length && m.roles.every((r) => !!roleGender(r))); }
  private guard() {
    if (this.guarded) return;
    this.guarded = true;
    const choose = this.choose.bind(this), known = this.known.bind(this), cast = this.cast;
    this.known = (w) => {
      const c = known(w);
      if (c) this.genders.set(w, this.genderOf(w, this.savedGender(w) ?? shownBy(c.m)));
      return c;
    };
    const people = this.people, carry = people.carry.bind(people);
    people.carry = (a, fresh, lasting) => {
      const w = this.current;
      if (!w) return carry(a, fresh, lasting);
      const gender = this.genders.get(w) ?? this.genderOf(w), ask: Appearance = { ...a, gender, ...(w.role && { role: w.role }) };
      const k = readKept(a.identity);
      if (k && k.female !== (gender === 'female')) ask.identity = writeKept({ ...k, female: gender === 'female' });
      if (!this.wanted(w)) allowUnstated(ask);
      return carry(ask, fresh, lasting);
    };
    this.choose = (w, taken) => {
      const bound = this.wanted(w) ?? this.savedGender(w);
      let gender = bound ? this.genderOf(w, bound) : null;
      const fits = cast.filter((q) => !q.m.for && !!q.m.roles && bodyFitsRole(q.m.roles, w.role) && wears(q.m, gender));
      const made = this.madeFor(w, gender);
      if (!made && !gender && oneGender(fits.map((q) => q.m))) gender = this.genderOf(w, null);
      const suits = fits.filter((q) => wears(q.m, gender));
      const declared = made ?? suits.find((q) => !taken.has(q.person)) ?? suits[0];
      if (declared) { this.genders.set(w, this.genderOf(w, shownBy(declared.m))); return declared; }
      const open = cast.filter((c) => this.open(c.m) && this.suits(w, c.m));
      if (!gender && !tierless(w)) {
        const fit = open.filter((c) => tierOf(w, c) === 0).map((c) => c.m), exact = fit.filter((m) => w.jobs?.includes(m.job) || !!m.kit);
        if (oneGender(exact.length ? exact : fit)) gender = this.genderOf(w, null);
      }
      if (!gender) {
        this.cast = open;
        const first = choose(w, taken);
        this.cast = cast;
        gender = this.genderOf(w, first ? shownBy(first.m) : null);
        this.genders.set(w, gender);
        if (first) return first;
      }
      this.genders.set(w, gender);
      this.cast = open.filter((c) => wears(c.m, gender, !this.wanted(w)));
      try { return choose({ ...w, sex: gender, gender }, taken); } finally { this.cast = cast; }
    };
  }

  static {
    const P = CastLook.prototype, look = P.look;
    P.look = function (w, troupe) {
      this.guard();
      this.current = w;
      let out: Appearance;
      try { out = look.call(this, w, troupe); } finally { this.current = null; }
      const key = keyOf(w);
      if (out.identity && Object.hasOwn(this.book, key) && this.book[key] !== out.identity) this.note(key, out.identity);
      return out;
    };
  }
  private dress(w: Recurring, c: Candidate | undefined): Appearance {
    const seed = seedOf(keyOf(w)), gender = this.genders.get(w) ?? this.genderOf(w);
    const who = { gender, ...(w.role && { role: w.role }) }, shirt = w.shirt ? { shirt: w.shirt } : {};
    if (c?.m.kit) {
      const m = c.m, kit = m.kit!, job = w.jobs?.find((j) => uniformFor(kit, j));
      const outfit = officer(w) ? 'police' : job ? 'staff' : dresses(kit, outfitOf(w)) ? outfitOf(w) : 'casual';
      const a: Appearance = { seed, outfit, backpack: w.backpack ?? false, model: m.id, ...shirt, ...who, ...(job && { occupation: job }) };
      const look = castKit(kit, a, outfit, seed, outfit, { age: w.age ?? (job ? 'adult' : 'young'), likes: w.likes });
      return this.people.carry({ ...a, identity: writeKept({ seed, model: m.id, female: gender === 'female', kit: look }) }, () => seed, true);
    }
    if (c) {
      const m = c.m;
      return this.settle({ seed, outfit: m.role, backpack: m.backpack, model: m.id, ...who, ...(canTint(m.tint, shirt) ? shirt : {}) }, m);
    }
    const outfit = officer(w) ? 'police' : outfitOf(w), grey = w.age === 'older';
    const fits = (s: number) => w.age === undefined || GREY.includes(makeLook({ seed: s, outfit, gender }, s).hair) === grey;
    let s = seed;
    while (s < seed + 63 && !fits(s)) s++;
    if (s === seed + 63) s = seed;
    return this.settle({ seed: s, outfit, backpack: w.backpack ?? false, ...shirt, ...who }, null);
  }
  private settle(a: Appearance, m: Model | null) { return this.people.carry({ ...a, identity: writeKept({ seed: a.seed!, model: m?.id ?? null, tints: m?.tint ? tintsFor(m.tint, a) : undefined, female: a.gender === 'female' }) }, () => a.seed!, true); }

  private choose(w: Recurring, taken: Set<string>): Candidate | undefined {
    const key = keyOf(w), scored: { c: Candidate; tier: number; v: number }[] = [];
    const anySex = !w.sex || !this.cast.some(({ m }) => m.female !== undefined);
    for (const c of this.cast) {
      if (!anySex && c.m.female !== (w.sex === 'female')) continue;
      const tier = tierOf(w, c);
      if (tier < 0) continue;
      scored.push({ c, tier, v: fit(w, c) + (hash(`${key}:${c.m.id}`) % 1000) / 1000 });
    }
    scored.sort((a, b) => a.tier - b.tier || b.v - a.v);
    const free = scored.find((s) => !taken.has(s.c.person) && (s.tier === scored[0].tier || (tierless(w) && w.age !== 'older')));
    return (free ?? scored[0])?.c;
  }
}

function outfitOf(w: Recurring): Outfit {
  if (w.outfit) return w.outfit;
  return w.jobs?.length ? 'staff' : w.age === 'older' || w.age === 'adult' ? 'casual' : 'student';
}
const tierless = (w: Recurring) => !w.jobs?.length && outfitOf(w) !== 'police';
const everyday = ({ m }: Candidate) => m.role === 'student' || m.role === 'casual' || m.role === 'athlete';

function tierOf(w: Recurring, c: Candidate) {
  const { m } = c, outfit = outfitOf(w);
  if (m.kit) {
    if (outfit === 'police') return uniformFor(m.kit, 'police') ? 0 : -1;
    if (w.jobs?.length) return w.jobs.some((j) => uniformFor(m.kit!, j)) ? 0 : 1;
    return dresses(m.kit, outfit) ? 0 : 1;
  }
  if (outfit === 'police' || m.role === 'police') return outfit === m.role ? 0 : -1;
  if (w.jobs?.length) {
    if (w.jobs.some((j) => m.job === j)) return 0;
    if (w.jobs.some((j) => c.words.has(j)) && !ON_DUTY.test(m.job)) return 0;
    return everyday(c) && m.role !== 'athlete' ? 1 : -1;
  }
  if (!everyday(c) || ON_DUTY.test(m.job)) return -1;
  return w.age === 'older' && c.age < 2 ? 1 : 0;
}

function fit(w: Recurring, c: Candidate) {
  const { m, words } = c, outfit = outfitOf(w), likes = w.likes ?? [];
  if (m.kit) {
    const parts = m.kit.parts;
    const taste = likes.filter((k) => parts.some((p) => p.tags.includes(k) || p.name.includes(k) || (k === 'formal' && p.tags.includes('smart')))).length;
    return 1.5 + Math.min(2.4, taste * 1.2);
  }
  const taste = likes.filter((k) => words.has(k)).length;
  let v = Math.min(2.4, taste * 1.2) + (likes.includes('formal') && FORMAL.some((k) => words.has(k)) ? 2.5 : 0);
  if (m.role === outfit) v += outfit === 'athlete' ? 3.2 : 0.8;
  else if (m.role === 'athlete') v -= 1;
  const want = w.age === 'older' ? 2 : w.age === 'adult' || (w.jobs?.length && !w.age) ? 1 : 0;
  if (!w.jobs?.length) {
    v -= c.age === want ? 0 : c.age > want ? (c.age - want) * 3 : (want - c.age) * 2;
    if (FORMAL.some((k) => words.has(k)) && !likes.includes('formal')) v -= 2.5;
    if (outfit === 'athlete' && STAID.some((k) => words.has(k))) v -= 1.5;
  }
  if (c.featured) v += 0.7;
  if (RAIN.some((k) => words.has(k)) && !likes.some((k) => RAIN.includes(k))) v -= 1.5;
  if (m.backpack !== (w.backpack ?? false)) v -= w.backpack === false ? 6 : 1.2;
  if (w.shirt && !canTint(m.tint, { shirt: w.shirt })) v -= 1;
  return v;
}


const officer = (w: Recurring) => w.outfit === 'police' || (!!w.jobs?.length && isOfficer(w.jobs[0]));
