import { authoredGender, familyGender } from './gender/index.ts';
import { dresses, uniformFor } from './kit/cast.ts';
import { isKit, kitLimit, readKit } from './kit/format.ts';

interface Look { id: string; name?: string; group?: string; tags?: string[]; license?: unknown; extra?: Record<string, unknown> }
const scanned = (s: string) => { const n = /(?:hsrd_|hsr)(\d{3,})/i.exec(s)?.[1]; return n && `hsr${n}`; };
export interface Cast {   person: string;   traits: string[]; turn: number }

const AGES: [string, RegExp][] = [['older', /^(older|elderly|senior|retired)$/], ['young', /^(young|young_adult|teen|youth)$/], ['adult', /^(adult|middle_?aged)$/]];

function hash(s: string, seed: number) {
  let h = Math.imul(seed ^ 2166136261, 16777619);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

const word = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '');

export function castOf(e: Look, seed: number): Cast {
  const x = e.extra ?? {}, tags = e.tags ?? [];
  if (isKit(e)) {
    const f = familyGender((x.crowd_kit as { family?: string }).family);
    return { person: `kit:${f}`, traits: ['family:kit', `sex:${f}`, 'age:any'], turn: hash(e.id, seed) };
  }
  const from = JSON.stringify(e.license ?? ''), named = word(x.cast_group), scan = named ? scanned(named) : scanned(from);
  const said = word(x.age_group), age = AGES.find(([, re]) => (said ? re.test(said) : tags.some((t) => re.test(t))))?.[0] ?? (said || 'any');
  const family = word(x.cast_family) || (scan || scanned(from) ? 'hsrd' : /makehuman|mh2_asset/i.test(from) ? 'makehuman' : typeof e.group === 'string' ? e.group.replace(/-[a-z]$/, '') : '');
  return { person: scan ?? (named || e.id), traits: [`family:${family}`, `sex:${word(x.sex)}`, `age:${age}`], turn: hash(e.id, seed) };
}

export function isPrime(e: Look): boolean {
  const x = e.extra ?? {};
  if (x.featured !== true) return false;
  if (Number(x.character_spec) >= 1) return true;
  const family = word(x.cast_family), from = JSON.stringify(e.license ?? '');
  if (scanned(word(x.cast_group)) || scanned(from) || (e.tags ?? []).some((t) => /^(scanned|scan|photogrammetry)$/i.test(t))) return true;
  return !!family && !/makehuman|mpfb/.test(family);
}
export const ageOf = (e: Look) => word(e.extra?.age_group);

interface Sized extends Look { lods?: { level: number; path?: string; triangles?: number; bytes?: number; texels?: number; texels_at?: Record<string, number> }[] }
const GUESS = [1, 0.5, 0.25];

export function memoryOf(e: Sized) {
  const kit = isKit(e), lods = [...(e.lods ?? [])].sort((x, y) => x.level - y.level);
  let n = 0;
  lods.forEach((l, i) => {
    const at = i === lods.length - 1 && i > 0 ? 2 : Math.min(i, 1), edge = [2048, 1024, 512][at];
    const texels = l.texels_at?.[edge] ?? l.texels ?? (kit ? kitLimit(at).texels : GUESS[at]) * 1e6;
    n += texels * 4 + (l.triangles ?? 0) * 96;
  });
  return n / 1e6 || (Number(e.extra?.release_bytes) || 0) / 1e6;
}

export function kitSeats(kit: Sized, others: readonly Sized[]) {
  const sizes = others.filter((e) => !isKit(e)).map(memoryOf).filter((n) => n > 0).sort((a, b) => a - b), own = memoryOf(kit);
  if (!own || !sizes.length) return 4;
  return Math.max(2, Math.min(8, Math.ceil(own / sizes[sizes.length >> 1])));
}

export function fineness(e: Sized): [tier: number, detail: number] {
  const x = e.extra ?? {};
  const tier = isPrime(e) ? 3 : x.featured === true ? 2 : x.hifi === true ? 1 : 0;
  const near = [...(e.lods ?? [])].sort((p, q) => p.level - q.level)[0];
  const detail = (near?.triangles ?? 0) / 10000 + (near?.texels ?? 0) / 2e6;
  return [tier, Math.floor(detail)];
}

const EVERYDAY_JOBS = new Set(['', 'student', 'casual', 'athlete', 'grad_student', 'visitor', 'fan']);

export function displaced<T extends Sized>(kits: readonly T[], others: readonly T[], role: (e: T) => string | null, worn: (e: T) => boolean = () => true): Map<string, T> {
  const out = new Map<string, T>();
  const plain = others.filter((e) => !isKit(e) && role(e) !== 'player');
  const fine = new Map(plain.map((e) => [e, fineness(e)]));
  const whole = new Set(kits.map((k) => readKit(k)?.family).filter(Boolean)).size > 1;
  const shown = (e: T) => authoredGender({ gender: e.extra?.gender, sex: e.extra?.sex, id: e.id, name: e.name, tags: e.tags });
  const covering = (k: NonNullable<ReturnType<typeof readKit>>) => (e: T) => {
    const r = role(e), job = word(e.extra?.occupation);
    if (r === 'police') return !!uniformFor(k, 'police');
    if (r === 'staff') return !!uniformFor(k, job);
    if (r !== 'student' && r !== 'casual' && !(r === 'athlete' && dresses(k, 'athlete'))) return false;
    return EVERYDAY_JOBS.has(job) || !!uniformFor(k, job);
  };
  const families = kits.flatMap((kit) => { const k = readKit(kit); return k ? [{ kit, gender: familyGender(k.family), covers: covering(k) }] : []; });
  const heir = (e: T) => { const g = shown(e); return g ? families.find((f) => f.gender === g && f.covers(e))?.kit : undefined; };
  const duty = (e: T) => { const r = role(e); return r === 'police' || r === 'staff' ? `${r}:${word(e.extra?.occupation)}` : r; };
  const last = (e: T) => {
    const g = shown(e);
    return !!g && !heir(e) && !plain.some((o) => o !== e && !out.has(o.id) && worn(o) && shown(o) === g && duty(o) === duty(e));
  };
  for (const kit of kits) {
    const k = readKit(kit);
    if (!k) continue;
    const sex = familyGender(k.family), covers = covering(k);
    const order = plain.filter((e) => !out.has(e.id) && worn(e) && covers(e)).sort((a, b) => {
      const [ta, da] = fine.get(a)!, [tb, db] = fine.get(b)!;
      return ta - tb || da - db || +(shown(a) !== sex) - +(shown(b) !== sex) || (a.id < b.id ? -1 : 1);
    });
    const need = memoryOf(kit), seats = kitSeats(kit, plain);
    let paid = 0, n = 0;
    for (const e of order) {
      if (need ? paid >= need : n >= seats) break;
      if (last(e)) continue;
      out.set(e.id, kit); paid += memoryOf(e); n++;
    }
    if (whole) for (const e of order) {
      const r = role(e);
      if (r === 'police' || r === 'staff' || out.has(e.id) || last(e)) continue;
      const g = shown(e);
      if (g === sex) out.set(e.id, kit);
    }
  }
  if (whole) for (const e of plain) {
    const r = role(e), k = families.find((f) => f.covers(e));
    if (!k || r === 'police' || r === 'staff' || out.has(e.id) || shown(e) || !worn(e)) continue;
    out.set(e.id, k.kit);
  }
  for (const [id, kit] of out) {
    const e = plain.find((o) => o.id === id)!, own = heir(e);
    if (own && own !== kit) out.set(id, own);
  }
  return out;
}

export function castSeed(c: { seed: number; capture: boolean; params: URLSearchParams }) {
  return c.capture || c.params.has('seed') || globalThis.navigator?.webdriver ? c.seed : Math.floor(Math.random() * 2 ** 31);
}

export class Mix<T> {
  private people = new Set<string>();
  private seen = new Map<string, number>();
  private of: (t: T) => Cast;
  constructor(of: (t: T) => Cast) { this.of = of; }
  next(role: string, looks: T[]): T | undefined {
    let best: T | undefined, low = Infinity, turn = 0;
    for (const t of looks) {
      const c = this.of(t);
      if (this.people.has(c.person)) continue;
      const n = c.traits.reduce((s, k, i) => s + (this.seen.get(role + k) ?? 0) * (i ? 1 : 2), 0);
      if (n < low || (n === low && c.turn < turn)) { best = t; low = n; turn = c.turn; }
    }
    return best;
  }
  take(role: string, t: T) {
    const c = this.of(t);
    this.people.add(c.person);
    for (const k of c.traits) this.seen.set(role + k, (this.seen.get(role + k) ?? 0) + 1);
  }
  reserve(t: T) { this.people.add(this.of(t).person); }
  has(t: T) { return this.people.has(this.of(t).person); }
}
