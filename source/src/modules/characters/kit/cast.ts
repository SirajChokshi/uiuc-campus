import { makeRng } from '../../../core/load.ts';
import type { Appearance } from '../api.ts';
import type { Outfit } from '../looks.ts';
import { garmentColour, hairColour, hairWeights, isGrey, mismatch, plainTee, schoolColour, schoolWear, sportswear } from './taste.ts';
import { CHANNELS, REQUIRED, SHAPES, SLOTS, isSlot, partKey, wornParts, type Channel, type CrowdKit, type Family, type KitLook, type Parts, type Slot } from './format.ts';

export type Age = 'young' | 'adult' | 'older';
type Shape = KitLook['shape'];

interface KitPart {
  slot: Slot; name: string; tags: string[]; age: Age[]; weight: number;
  colour: Channel | null; base: string | null; palette: string[];
  covers: Slot[]; needs: string[]; blocks: string[];
}
export interface Uniform { name: string; parts: Parts; colours: Partial<Record<Channel, string>> }

export interface Kit {
  of: CrowdKit;
  family: Family;
  default: Parts;
  slots: Record<Slot, KitPart[]>;
  byName: Map<string, KitPart>;
  skin: { base: string; tones: string[] };
  hairTones: string[];
  shape: [number, number][];
  uniforms: Map<string, Uniform>;
  duty: Set<KitPart>;
}
export type Source = CrowdKit | Kit;

const STYLES = ['casual', 'student', 'sport', 'smart', 'work'];
const optional = (s: Slot) => !REQUIRED.includes(s);
const CLOTHES: Slot[] = ['top', 'bottom', 'shoes', 'outer', 'acc'];
const AGES: Age[] = ['young', 'adult', 'older'];
const ON_DUTY = /driver|pilot|surgeon/;

const norm = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().trim().replace(/[\s-]+/g, '_') : '');

export function hexOf(c: unknown): string | null {
  if (typeof c !== 'string' || !/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return null;
  const s = c.replace('#', '').toLowerCase();
  return `#${s.length === 3 ? [...s].map((k) => k + k).join('') : s}`;
}
const hexes = (v: readonly string[]) => v.map(hexOf).filter((c): c is string => !!c);

export function ageIn(v: unknown): Age | null {
  const s = norm(v);
  if (/^(young|young_adult|teen|youth|student)$/.test(s)) return 'young';
  if (/^(adult|middle_?aged|middle)$/.test(s)) return 'adult';
  if (/^(older|elderly|senior|retired|old)$/.test(s)) return 'older';
  return null;
}
const ref = (s: string) => (s.startsWith('tag:') ? `tag:${norm(s.slice(4))}` : s.trim());

const seats = new WeakMap<CrowdKit, number>();
export const seatsOf = (k: CrowdKit | undefined) => (k ? seats.get(k) ?? 4 : 1);
export const setSeats = (k: CrowdKit, n: number) => { seats.set(k, n); };

const read = new WeakMap<CrowdKit, Kit>();
export function kitOf(f: Source): Kit {
  if ('of' in f) return f;
  const had = read.get(f);
  if (had) return had;
  const slots = Object.fromEntries(SLOTS.map((s) => [s, [] as KitPart[]])) as Record<Slot, KitPart[]>;
  const byName = new Map<string, KitPart>();
  for (const p of f.parts) {
    const part: KitPart = {
      slot: p.slot, name: p.name, tags: p.tags.map(norm), age: p.age.map(ageIn).filter((a): a is Age => !!a),
      weight: p.weight, colour: p.colour, base: hexOf(p.base), palette: hexes(p.palette),
      covers: p.covers.filter((s) => s !== 'body'), needs: p.needs.map(ref), blocks: p.blocks.map(ref),
    };
    slots[p.slot].push(part); byName.set(partKey(p.slot, p.name), part);
  }
  const uniforms = new Map<string, Uniform>();
  for (const [key, u] of Object.entries(f.uniforms)) {
    const worn: Parts = {}, colours: Partial<Record<Channel, string>> = {};
    for (const s of SLOTS) { const n = u.parts[s]; if (n && byName.has(partKey(s, n))) worn[s] = n; }
    for (const c of CHANNELS) { const x = hexOf(u.colours[c]); if (x) colours[c] = x; }
    if (Object.keys(worn).length) uniforms.set(norm(key), { name: norm(key), parts: worn, colours });
  }
  const duty = new Set<KitPart>();
  const used = new Set([...uniforms.values()].flatMap((u) => CLOTHES.map((s) => `${s}/${u.parts[s]}`)));
  for (const p of byName.values()) {
    if (!CLOTHES.includes(p.slot)) continue;
    if (p.tags.includes('uniform')) { duty.add(p); continue; }
    if (p.tags.some((t) => STYLES.includes(t))) continue;
    const own = p.tags.some((t) => uniforms.has(t) || t === 'uniform' || t === 'police');
    if (own || (!p.tags.length && used.has(partKey(p.slot, p.name)))) duty.add(p);
  }
  const base = hexOf(f.skin.base) ?? '#c8a08a', tones = hexes(f.skin.tones), hair = hexes(f.hair_tones);
  const k: Kit = {
    of: f, family: f.family, default: wornParts(f), slots, byName,
    skin: { base, tones: tones.length ? tones : [base] },
    hairTones: hair.length ? hair : ['#2a1c14'],
    shape: SHAPES.map((s) => f.shape[s]),
    uniforms, duty,
  };
  read.set(f, k);
  return k;
}

const partAt = (k: Kit, s: Slot, name: string | undefined) => (name === undefined ? undefined : k.byName.get(`${s}/${name}`));
const names = (r: string, p: KitPart) => (r.startsWith('tag:') ? p.tags.includes(r.slice(4)) : r === `${p.slot}/${p.name}`);
const slotOfRef = (r: string): Slot | null => { const s = r.split('/')[0]; return !r.startsWith('tag:') && isSlot(s) ? s : null; };
const clash = (a: KitPart, b: KitPart) => a.blocks.some((r) => names(r, b)) || b.blocks.some((r) => names(r, a)) || a.covers.includes(b.slot) || b.covers.includes(a.slot);

export function faults(f: Source, parts: Partial<Record<Slot, string>>): string {
  const k = kitOf(f);
  const worn: KitPart[] = [];
  for (const s of SLOTS) {
    if (parts[s] === undefined) continue;
    const p = partAt(k, s, parts[s]);
    if (!p) return `no ${s}/${parts[s]}`;
    worn.push(p);
  }
  for (const s of REQUIRED) if (!parts[s] && k.slots[s].length && !worn.some((p) => p.covers.includes(s))) return `missing ${s}`;
  for (let i = 0; i < worn.length; i++) {
    for (let j = i + 1; j < worn.length; j++) if (clash(worn[i], worn[j])) return `${worn[i].name} blocks ${worn[j].name}`;
    for (const n of worn[i].needs) if (!worn.some((q) => q !== worn[i] && names(n, q))) return `${worn[i].name} needs ${n}`;
  }
  return '';
}

interface Tone { h: number; s: number; l: number }
const tones = new Map<string, Tone>();
function tone(c: string): Tone {
  let t = tones.get(c);
  if (t) return t;
  const n = parseInt(c.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  t = { h: h * 60, s: hi ? d / hi : 0, l: 0.2126 * r + 0.7152 * g + 0.0722 * b };
  tones.set(c, t);
  return t;
}
const drift = (a: string, b: string) => {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return Math.hypot(...[16, 8, 0].map((s) => (((x >> s) & 255) - ((y >> s) & 255)) / 255));
};
const hueGap = (a: Tone, b: Tone) => { const d = Math.abs(a.h - b.h); return Math.min(d, 360 - d); };
const neutral = (t: Tone) => t.s < 0.22 || t.l < 0.16 || (t.h > 20 && t.h < 50 && t.s < 0.45 && t.l < 0.6);

function harmony(c: string, beside: string[], channel: Channel) {
  const t = tone(c);
  let w = 1;
  for (const o of beside) {
    const u = tone(o), gap = hueGap(t, u), contrast = Math.abs(t.l - u.l);
    if (neutral(t) || neutral(u)) w *= 1.6;
    else if (gap < 30) w *= 1.1;
    else if (gap > 140) w *= t.s > 0.5 && u.s > 0.5 ? 0.35 : 0.7;
    else w *= 0.3;
    if (contrast < 0.06 && gap < 20) w *= 0.4;
  }
  if (channel === 'bottom' && neutral(t)) w *= 1.5;
  if (channel === 'bottom' && t.s > 0.6) w *= 0.5;
  return w;
}

type Rng = () => number;
function weighted<T>(items: readonly T[], weight: (t: T) => number, r: Rng): T | undefined {
  let sum = 0;
  const ws = items.map((t) => { const w = Math.max(0, weight(t)); sum += w; return w; });
  if (sum <= 0) return undefined;
  let u = r() * sum;
  for (let i = 0; i < items.length; i++) if (ws[i] > 0 && (u -= ws[i]) <= 0) return items[i];
  return items[ws.findLastIndex((w) => w > 0)];
}

const KIN: string[][] = [
  ['police', 'officer', 'cop', 'police_officer'],
  ['food_service', 'cook', 'chef', 'barista', 'server', 'food_worker', 'food'],
  ['professor', 'teacher', 'lecturer', 'instructor', 'faculty'],
  ['researcher', 'scientist', 'research', 'lab'],
  ['nurse', 'doctor', 'medic', 'medical', 'clinician', 'physician'],
  ['worker', 'maintenance', 'grounds', 'groundskeeper', 'mechanic', 'custodian', 'janitor', 'facilities'],
  ['clerk', 'cashier', 'shopkeeper', 'retail'],
  ['receptionist', 'office', 'teller', 'administrator', 'librarian'],
  ['bus_driver', 'driver'],
  ['taxi_driver', 'cabbie'],
  ['firefighter', 'fireman'],
];

export function uniformFor(f: Source, job: string | undefined): Uniform | undefined {
  const k = kitOf(f);
  const j = norm(job);
  if (!j) return undefined;
  const exact = k.uniforms.get(j);
  if (exact) return exact;
  const kin = KIN.find((l) => l.includes(j));
  if (kin) for (const o of kin) { const u = k.uniforms.get(o); if (u) return u; }
  return undefined;
}

export function uniformOf(f: Source, a: Appearance, role: Outfit, seed: number, job?: string): Uniform | undefined {
  const k = kitOf(f);
  if (job) return uniformFor(k, job);
  if (a.occupation) return uniformFor(k, a.occupation) ?? (role === 'police' ? uniformFor(k, 'police') : role === 'staff' ? k.uniforms.get('staff') : undefined);
  if (role === 'police') return uniformFor(k, 'police');
  if (role !== 'staff') return undefined;
  const own = k.uniforms.get('staff');
  if (own) return own;
  const police = uniformFor(k, 'police');
  const all = [...k.uniforms.values()].filter((u) => u !== police && !ON_DUTY.test(u.name) && u.name !== 'athlete');
  return all.length ? all[Math.floor(makeRng(seed, 'kit:job')() * all.length) % all.length] : undefined;
}

function sporty(k: Kit, p: KitPart) {
  if (k.duty.has(p) || p.weight <= 0) return false;
  if (p.tags.includes('sport')) return true;
  if (!plainTee(p)) return false;
  const own = k.slots.top.filter((q) => q.tags.includes('sport') && !k.duty.has(q) && q.weight > 0);
  return own.length < 2 && !own.some(sportswear);
}

export function dresses(f: Source, role: Outfit) {
  const k = kitOf(f);
  if (role === 'student' || role === 'casual') return true;
  if (role === 'athlete') return !!k.uniforms.get('athlete') || (['top', 'bottom'] as Slot[]).every((s) => k.slots[s].some((p) => sporty(k, p)));
  return false;
}

export function takesColours(f: Source, a: Appearance, role: Outfit = a.outfit ?? 'student') {
  if (!a.shirt && !a.pants) return true;
  const k = kitOf(f);
  if (uniformOf(k, a, role, 0)) return false;
  const has = (s: Slot, c: Channel) => k.slots[s].some((p) => p.colour === c && !k.duty.has(p));
  return (!a.shirt || (!!hexOf(a.shirt) && has('top', 'top'))) && (!a.pants || (!!hexOf(a.pants) && has('bottom', 'bottom')));
}

const AGE_MIX: Record<Outfit, [number, number, number]> = {
  student: [0.88, 0.11, 0.01], casual: [0.4, 0.4, 0.2], athlete: [0.7, 0.27, 0.03],
  police: [0.2, 0.75, 0.05], staff: [0.2, 0.62, 0.18], player: [1, 0, 0],
};
const GROWN_UP: [number, number, number] = [0, 0.75, 0.25];
const EVERYDAY: Record<string, { age: [number, number, number]; style?: [string, number][] }> = {
  grad_student: { age: [0.6, 0.4, 0], style: [['student', 0.5], ['smart', 0.3], ['casual', 0.2]] },
  visitor: { age: [0.1, 0.7, 0.2], style: [['smart', 0.7], ['casual', 0.3]] },
  fan: { age: [0.4, 0.5, 0.1], style: [['casual', 0.6], ['sport', 0.4]] },
};
const STYLE_MIX: Partial<Record<Outfit, [string, number][]>> = {
  student: [['student', 0.6], ['casual', 0.28], ['sport', 0.07], ['smart', 0.05]],
  casual: [['casual', 0.62], ['smart', 0.22], ['work', 0.08], ['sport', 0.08]],
  athlete: [['sport', 1]],
  staff: [['smart', 0.7], ['work', 0.3]],
  police: [['smart', 1]],
  player: [['casual', 1]],
};
const NEAR_STYLE: Record<string, string[]> = { student: ['casual', 'sport'], casual: ['student', 'smart'], sport: ['student', 'casual'], smart: ['casual', 'work'], work: ['casual', 'smart'] };

const words = (p: KitPart) => `${p.name.toLowerCase()} ${p.tags.join(' ')}`;
const isPack = (p: KitPart) => p.slot === 'acc' && /backpack|rucksack|knapsack/.test(words(p));
const isBald = (p: KitPart) => p.slot === 'hair' && /bald|shaved|none|empty/.test(p.name.toLowerCase());
const isCurly = (p: KitPart) => /afro|curl|coil|kink|braid|locs|dread|twist|cornrow/.test(words(p));
const isHat = (p: KitPart) => p.slot === 'acc' && /cap|hat|beanie|helmet/.test(p.name.toLowerCase());
const isBig = (p: KitPart) => p.slot === 'hair' && /afro|bun|mohawk|quiff|pompadour|top_?knot/.test(p.name.toLowerCase());
const styles = (p: KitPart) => p.tags.filter((t) => STYLES.includes(t));
const traits = (p: KitPart) => p.tags.filter((t) => !STYLES.includes(t));

const fixedTop = (p: KitPart | undefined) => (p && !p.colour && p.base) || null;
const answers = (p: KitPart, c: string | null) => { const own = fixedTop(p); return !!own && !!c && schoolWear(p) && (schoolColour(c) || drift(c, own) < 0.12); };

export function packed(f: Source, look: KitLook) { const p = partAt(kitOf(f), 'acc', look.parts.acc); return !!p && isPack(p); }

export interface Wishes {
  job?: string;
  age?: Age;
  likes?: readonly string[];
  variant?: number;
}

const ageFits = (p: KitPart, age: Age) => !p.age.length || p.age.includes(age);
const ageGap = (p: KitPart, age: Age) => (p.age.length ? Math.min(...p.age.map((a) => Math.abs(AGES.indexOf(a) - AGES.indexOf(age)))) : 0);

function freeze(l: KitLook): KitLook {
  const parts: Parts = {}, colours: KitLook['colours'] = {};
  for (const s of SLOTS) if (l.parts[s] !== undefined) parts[s] = l.parts[s];
  for (const c of CHANNELS) if (l.colours[c] !== undefined) colours[c] = l.colours[c];
  l.parts = Object.freeze(parts); l.colours = Object.freeze(colours); Object.freeze(l.shape);
  return Object.freeze(l);
}
const round = (v: number) => Math.round(v * 100) / 100 || 0;

export function defaultLook(f: Source): KitLook {
  const k = kitOf(f);
  const parts = { ...k.default }, colours = {} as Record<Channel, string>;
  for (const c of CHANNELS) {
    const p = SLOTS.map((s) => partAt(k, s, parts[s])).find((q) => q?.colour === c);
    colours[c] = c === 'skin' ? k.skin.base : c === 'hair' ? p?.base ?? k.hairTones[0] : p?.base ?? '#808080';
  }
  return freeze({ parts, colours, shape: k.shape.map(([lo, hi]) => round(Math.min(hi, Math.max(lo, 0)))) as Shape });
}

export function castKit(f: Source, a: Appearance, role: Outfit, seed: number, base: Outfit = role, wish: Wishes = {}): KitLook {
  const k = kitOf(f);
  const v = wish.variant ? `:${wish.variant}` : '';
  const me = makeRng(seed, `kit:person${v}`), wear = makeRng(seed, `kit:clothes:${role}${v}`);
  const uniform = uniformOf(k, a, role, seed, wish.job);
  const likes = (wish.likes ?? []).map(norm).filter(Boolean);
  const liked = (p: KitPart) => likes.some((l) => words(p).includes(l) || (l === 'formal' && p.tags.includes('smart')));

  const part = uniform ? undefined : EVERYDAY[norm(a.occupation)];
  const mix = part?.age ?? (!uniform && role === 'staff' ? GROWN_UP : AGE_MIX[base] ?? AGE_MIX.casual);
  let age = wish.age ?? weighted(AGES, (x) => mix[AGES.indexOf(x)], me)!;
  if (uniform && !wish.age) {
    const made = CLOTHES.map((s) => partAt(k, s, uniform.parts[s])).filter((p): p is KitPart => !!p && p.age.length > 0 && k.duty.has(p));
    if (made.some((p) => !ageFits(p, age))) age = AGES.find((x) => made.every((p) => ageFits(p, x))) ?? age;
  }
  if (!k.slots.head.some((p) => ageFits(p, age) && p.weight > 0)) {
    const want = age;
    age = [...AGES].sort((x, y) => Math.abs(AGES.indexOf(x) - AGES.indexOf(want)) - Math.abs(AGES.indexOf(y) - AGES.indexOf(want))).find((x) => k.slots.head.some((p) => ageFits(p, x))) ?? want;
  }

  if (!wish.age && role === 'athlete' && !k.slots.bottom.some((p) => p.tags.includes('sport') && ageFits(p, age))) age = 'young';

  const skinTones = [...k.skin.tones].sort((x, y) => tone(y).l - tone(x).l);
  let skin = skinTones[Math.min(skinTones.length - 1, Math.floor(Math.pow(me(), 1.15) * skinTones.length))];
  const depth = (c: string) => {
    const hi = tone(skinTones[0]).l, lo = tone(skinTones[skinTones.length - 1]).l;
    return hi > lo ? Math.min(1, Math.max(0, (hi - tone(c).l) / (hi - lo))) : 0.5;
  };

  const worn = new Map<Slot, KitPart>();
  const fixed = new Set<Slot>();
  if (uniform) {
    for (const s of SLOTS) {
      const p = partAt(k, s, uniform.parts[s]);
      if (p) { worn.set(s, p); fixed.add(s); }
    }
    for (const s of CLOTHES) {
      if (optional(s) || worn.has(s) || [...worn.values()].some((p) => p.covers.includes(s))) continue;
      const ok = k.slots[s].filter((p) => ![...worn.values()].some((q) => clash(p, q)));
      const tagged = ok.find((p) => p.tags.includes(uniform.name));
      const d = partAt(k, s, k.default[s]);
      const p = tagged ?? (d && ok.includes(d) ? d : ok[0]);
      if (p) worn.set(s, p);
    }
    for (const s of CLOTHES) fixed.add(s);
  }

  const styleMix = part?.style ?? STYLE_MIX[role] ?? STYLE_MIX.casual!;
  const styled = (p: KitPart, s: string) => (s === 'sport' ? sporty(k, p) : p.tags.includes(s));
  const offered = styleMix.filter(([s]) => k.slots.top.some((p) => styled(p, s)));
  const style = likes.includes('formal') && k.slots.top.some((p) => p.tags.includes('smart')) ? 'smart'
    : (weighted(offered.length ? offered : styleMix, ([, w]) => w, wear) ?? ['casual', 1])[0];

  const outer = wear() < (style === 'smart' ? 0.55 : style === 'sport' ? 0.15 : style === 'work' ? 0.4 : 0.3) && !hexOf(a.shirt);
  const pack = a.backpack ?? (role === 'student' ? wear() < 0.6 : role === 'casual' && wear() < 0.1);
  const acc = pack || wear() < (age === 'older' ? 0.4 : 0.25);

  const pants = hexOf(a.pants), shirt = hexOf(a.shirt);
  const headFit = (p: KitPart) => {
    if (p.palette.length) return p.palette.includes(skin) ? 3 : 0.15;
    if (p.colour === 'skin' && p.base && p.base !== k.skin.base) return 0.1 + 3 * Math.exp(-(((tone(p.base).l - tone(skin).l) / 0.12) ** 2));
    return 1;
  };

  const candidates = (s: Slot, loose: number): [KitPart, number][] => {
    let pool = k.slots[s].filter((p) => p.weight > 0 && !k.duty.has(p));
    if (!pool.length) pool = k.slots[s].filter((p) => !k.duty.has(p));
    if (!pool.length) pool = k.slots[s];
    const aged = pool.filter((p) => ageFits(p, age));
    if (s === 'acc' && a.backpack && !aged.some(isPack)) aged.push(...pool.filter(isPack));
    if (aged.length || (optional(s) && !wanted(s))) pool = aged;
    else if (pool.length) { const g = Math.min(...pool.map((p) => ageGap(p, age))); pool = pool.filter((p) => ageGap(p, age) === g); }
    if (s === 'acc' && pack) {
      const packs = pool.filter(isPack);
      if (packs.length) return packs.map((p): [KitPart, number] => [p, p.weight || 1]);
      if (a.backpack) return [];
    }
    if (CLOTHES.includes(s)) {
      if (s === 'top' && a.pants) { const two = pool.filter((p) => !p.covers.includes('bottom')); if (two.length) pool = two; }
      if (s === 'top' && a.shirt) { const dyed = pool.filter((p) => p.colour === 'top' || answers(p, shirt)); if (dyed.length) pool = dyed; }
      if (s === 'bottom' && a.pants) { const dyed = pool.filter((p) => p.colour === 'bottom'); if (dyed.length) pool = dyed; }
      const own = pool.filter((p) => styled(p, style)), plain = pool.filter((p) => !styles(p).length);
      const near = pool.filter((p) => styles(p).some((t) => NEAR_STYLE[style].includes(t)));
      if (optional(s) && !wanted(s) && loose < 2) pool = [...own, ...plain];
      else if (loose === 0 && (own.length || plain.length)) pool = [...own, ...plain];
      else if (loose <= 1 && near.length) pool = [...own, ...plain, ...near];
      if (s === 'acc') {
        pool = pool.filter((p) => !isPack(p));
      }
    }
    const head = worn.get('head'), hair = worn.get('hair');
    return pool.map((p): [KitPart, number] => {
      let w = p.weight || 1;
      if ((s === 'head' || s === 'hair') && !uniform && styles(p).length && !p.tags.includes(style)) w *= 0.5;
      if (s === 'head') w *= headFit(p);
      if (s === 'hair' && head) {
        const mine = traits(head), theirs = traits(p);
        if (mine.length && theirs.length) w *= theirs.some((t) => mine.includes(t)) ? 4 : 0.2;
        if (head.age.length && p.age.length && head.age.length === p.age.length && head.age.every((x) => p.age.includes(x))) w *= 1.5;
        const d = depth(skin);
        if (isCurly(p)) w *= 0.4 + 2.2 * d;
        if (isBald(p)) w *= k.family === 'f' ? 0.05 : age === 'older' ? 2.5 : age === 'adult' ? 0.8 : 0.1;
        if (age === 'older' && /long|pony|pigtail/.test(p.name.toLowerCase())) w *= 0.3;
      }
      if (s === 'acc' && hair && isHat(p) && isBig(hair)) w *= 0.05;
      if (s === 'acc' && /glass|spectacle/.test(p.name.toLowerCase())) w *= age === 'older' ? 2.5 : 1;
      if (CLOTHES.includes(s) && !styles(p).length) w *= 0.7;
      if (s === 'bottom' && pants) w *= 0.05 + 1 / (1 + (drift(pants, garmentColour(pants, p, 'bottom')) / 0.08) ** 2);
      if (s === 'top' && shirt) w *= 0.05 + 1 / (1 + ((answers(p, shirt) ? Math.min(0.12, drift(shirt, p.base!)) : drift(shirt, garmentColour(shirt, p, 'top'))) / 0.08) ** 2);
      if (liked(p)) w *= 8;
      return [p, w];
    });
  };

  const order = (c: [KitPart, number][], r: Rng) => {
    const out: KitPart[] = [], left = c.slice();
    while (left.length) { const x = weighted(left, ([, w]) => w, r) ?? left[0]; out.push(x[0]); left.splice(left.indexOf(x), 1); }
    return out;
  };

  const packs = pack && !uniform ? k.slots.acc.filter((p) => isPack(p) && p.weight > 0 && !k.duty.has(p) && (a.backpack || ageFits(p, age))) : [];
  const fits = (p: KitPart, i: number, loose: number) => {
    if (loose < 3 && !uniform) for (const q of worn.values()) if (q.slot !== p.slot && mismatch(p, q)) return false;
    if (packs.length && p.slot !== 'acc' && packs.every((q) => clash(p, q))) return false;
    for (const q of worn.values()) if (q.slot !== p.slot && clash(p, q)) return false;
    for (const n of p.needs) {
      const s = slotOfRef(n);
      if (s && (SLOTS.indexOf(s) < i || fixed.has(s)) && !(worn.get(s) && names(n, worn.get(s)!))) return false;
    }
    for (const q of worn.values()) for (const n of q.needs) if (slotOfRef(n) === p.slot && !names(n, p)) return false;
    return true;
  };
  const wanted = (s: Slot) => [...worn.values()].some((q) => q.needs.some((n) => slotOfRef(n) === s));

  const solve = (loose: number) => {
    let budget = 400;
    const step = (i: number): boolean => {
      if (i === SLOTS.length) return !faults(k, snapshot(worn));
      if (--budget < 0) return false;
      const s = SLOTS[i];
      if (fixed.has(s) || !k.slots[s].length || [...worn.values()].some((q) => q.covers.includes(s))) return step(i + 1);
      const r = CLOTHES.includes(s) ? wear : me;
      const extra = optional(s) && !wanted(s);
      const on = s === 'outer' ? outer : acc;
      if (extra && !on && step(i + 1)) return true;
      const list = order(candidates(s, loose).filter(([p]) => fits(p, i, loose)), r);
      for (const p of list.slice(0, 6)) {
        worn.set(s, p);
        if (step(i + 1)) return true;
        worn.delete(s);
        if (budget < 0) return false;
      }
      return extra && on ? step(i + 1) : false;
    };
    return step(0);
  };

  let parts: Partial<Record<Slot, string>>;
  if (solve(0) || solve(1) || solve(2) || (!uniform && solve(3))) parts = snapshot(worn);
  else if (uniform) {
    for (const s of ['body', 'head', 'hair'] as Slot[]) if (!worn.has(s)) {
      const ok = k.slots[s].filter((p) => ![...worn.values()].some((q) => clash(p, q)));
      const d = partAt(k, s, k.default[s]);
      const p = d && ok.includes(d) ? d : ok[0] ?? d;
      if (p) worn.set(s, p);
    }
    parts = snapshot(worn);
  } else parts = { ...k.default };

  const at = (s: Slot) => partAt(k, s, parts[s]);
  const head = at('head'), hair = at('hair');
  if (head?.palette.length && !head.palette.includes(skin)) skin = [...head.palette].sort((x, y) => Math.abs(tone(x).l - tone(skin).l) - Math.abs(tone(y).l - tone(skin).l))[0];

  const d = depth(skin);
  const hairTones = hair?.palette.length ? hair.palette : k.hairTones;
  const greys = hairTones.filter(isGrey), natural = hairTones.filter((c) => !isGrey(c));
  const greying = me() < (age === 'older' ? 0.6 : age === 'adult' ? 0.04 : 0);
  let picked: string;
  if (greys.length && (greying || !natural.length)) picked = greys[Math.floor(me() * greys.length)];
  else {
    const ws = hairWeights(natural, d);
    picked = natural[weighted(natural.map((_, i) => i), (i) => ws[i] + 1e-4, me)!];
  }
  const colours = { skin, hair: hairColour(picked, me()) } as Record<Channel, string>;
  const beside: string[] = [];
  for (const c of ['top', 'bottom', 'outer'] as const) {
    const p = SLOTS.map(at).find((q) => q?.colour === c);
    if (uniform) { colours[c] = uniform.colours[c] ?? p?.base ?? '#808080'; continue; }
    const own = !p && c === 'top' ? fixedTop(at('top')) : null;
    if (own) { colours.top = own; beside.push(own); continue; }
    const asked = c === 'top' ? hexOf(a.shirt) : c === 'bottom' ? hexOf(a.pants) : null;
    let col = asked && garmentColour(asked, p, c);
    if (!col && p) {
      const pal = p.palette.length ? p.palette.map((x) => garmentColour(x, p, c)) : p.base ? [p.base] : [];
      col = weighted(pal, (x) => harmony(x, beside, c), wear) ?? null;
    }
    colours[c] = col ?? (c === 'outer' && colours.top ? colours.top : '#808080');
    if (p || asked) beside.push(colours[c]);
  }

  const g = () => (me() + me() + me() - 1.5) / 1.5;
  const fit = base === 'athlete', older = age === 'older' ? 0.25 : age === 'adult' ? 0.1 : 0;
  const build = fit ? g() * 0.4 - 0.15 : g() * 0.9 + older;
  const belly = fit ? build * 0.5 - 0.3 : build * 0.7 + g() * 0.35 + older;
  const shoulders = (fit ? 0.35 : base === 'police' ? 0.25 : 0) + build * 0.4 + g() * 0.45 + (k.family === 'm' ? 0.1 : -0.1);
  const shape = [build, belly, shoulders].map((x, i) => { const [lo, hi] = k.shape[i]; return round(Math.min(hi, Math.max(lo, x))); }) as Shape;
  return freeze({ parts: wornParts(k.of, parts), colours, shape });
}

function snapshot(worn: Map<Slot, KitPart>) {
  const out: Partial<Record<Slot, string>> = {};
  for (const s of SLOTS) { const p = worn.get(s); if (p) out[s] = p.name; }
  return out;
}

export function takesShirt(l: KitLook, a: Appearance, f: Source) {
  const top = hexOf(a.shirt), p = partAt(kitOf(f), 'top', l.parts.top);
  return !top || !p || !fixedTop(p) || answers(p, top);
}

export function recolour(l: KitLook, a: Appearance, f?: Source): KitLook {
  const colours = { ...l.colours }, top = hexOf(a.shirt), bottom = hexOf(a.pants), k = f && kitOf(f);
  const on = (c: Channel) => (k ? SLOTS.map((s) => partAt(k, s, l.parts[s])).find((q) => q?.colour === c) : undefined);
  if (top) colours.top = (!on('top') && k && fixedTop(partAt(k, 'top', l.parts.top))) || garmentColour(top, on('top'), 'top');
  if (bottom) colours.bottom = garmentColour(bottom, on('bottom'), 'bottom');
  return freeze({ parts: { ...l.parts }, colours, shape: [...l.shape] as Shape });
}

export const wearable = (f: Source, l: KitLook) => { const k = kitOf(f); return SLOTS.every((s) => l.parts[s] === undefined || !!partAt(k, s, l.parts[s])) && !!l.parts.body && !!l.parts.head; };

export function likeness(a: KitLook, b: KitLook) {
  const same = (s: Slot) => (a.parts[s] !== undefined && a.parts[s] === b.parts[s] ? 1 : 0);
  const near = (c: Channel) => {
    const x = tone(hexOf(a.colours[c]) ?? '#808080'), y = tone(hexOf(b.colours[c]) ?? '#808080');
    return Math.max(0, 1 - Math.abs(x.l - y.l) * 4 - (neutral(x) && neutral(y) ? 0 : hueGap(x, y) / 60) - Math.abs(x.s - y.s));
  };
  return 0.18 * same('head') + 0.16 * same('hair') + 0.16 * same('top') + 0.08 * same('bottom') + 0.06 * same('outer') + 0.04 * same('acc')
    + 0.16 * near('top') + 0.06 * near('bottom') + 0.05 * near('skin') + 0.05 * near('hair');
}

export function sameShade(a: KitLook, b: KitLook) {
  const seen = (l: KitLook) => hexOf(l.colours[l.parts.outer ? 'outer' : 'top']);
  const x = seen(a), y = seen(b);
  return x && y ? Math.max(0, 1 - drift(x, y) / 0.15) : 0;
}

export function lookKey(f: { model: { id: string } | null; kit?: KitLook; tints?: Record<string, string | undefined>; look?: { shirt: string; pants: string; skin: string; hair: string; parts: number } }) {
  if (f.kit) return `${f.model?.id ?? ''}:${SLOTS.map((s) => f.kit!.parts[s] ?? '').join(',')}:${CHANNELS.map((c) => f.kit!.colours[c] ?? '').join(',')}`;
  if (f.model) return `${f.model.id}:${Object.entries(f.tints ?? {}).sort().map(([g, c]) => `${g}=${c}`).join(',')}`;
  const L = f.look;
  return L ? `generated:${L.shirt},${L.pants},${L.skin},${L.hair},${L.parts}` : 'generated';
}

export function distinctLooks(people: Iterable<Parameters<typeof lookKey>[0] | { form: Parameters<typeof lookKey>[0] }>) {
  const seen = new Set<string>();
  for (const p of people) seen.add(lookKey('form' in p ? p.form : p));
  return seen.size;
}
