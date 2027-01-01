import { makeRng } from '../../../../core/load.ts';
import type { Appearance } from '../../api.ts';
import { dyeable, inSeason, type Model, type Wardrobe } from '../../authored.ts';
import type { Form } from '../../identity/identities.ts';
import { dresses, hexOf, uniformFor, uniformOf, wearable } from '../../kit/cast.ts';
import { CHANNELS, SLOTS, type KitLook } from '../../kit/format.ts';
import { outfitOf } from '../../looks.ts';
import { gendersOf, oldGender, retiredGender, roleGender, type Gender } from '../../gender/index.ts';
import { isOfficer, shownBy, wantedGender, wears } from '../../identity/gender.ts';
import { uniformed } from '../../identity/officer.ts';
import { canTint, GARMENTS, tintsFor, type Garment } from '../../tint.ts';

type Tints = Partial<Record<Garment, string>>;
export interface Kept { seed: number;   model: string | null; vary?: number; tints?: Tints; female?: boolean; kit?: KitLook }
export interface Fixed { model: Model | null; tints?: Tints; vary?: number; kit?: KitLook }
interface Entry { id: string; name?: string; tags?: readonly string[]; extra?: Record<string, unknown> }

const TAG = 'kept', NONE = '-';
const SPAN = 0.2;
const EVERYDAY = new Set(['student', 'casual']);
const norm = (s: string) => s.toLowerCase().trim().replace(/[\s-]+/g, '_');

export const isKept = (id: unknown): id is string => typeof id === 'string' && id.startsWith(`${TAG}:`);

const enc = (s: string) => encodeURIComponent(s).replace(/~/g, '%7E');
const dec = (s: string) => { try { return decodeURIComponent(s); } catch { return ''; } };
const writeKit = (k: KitLook) => [SLOTS.map((s) => enc(k.parts[s] ?? '')).join(','), CHANNELS.map((c) => (k.colours[c] ?? '').replace('#', '')).join(','), k.shape.join(',')].join('~');
function readKitLook(text: string | undefined): KitLook | undefined {
  const [p, c, s] = (text ?? '').split('~');
  if (!p || !c || !s) return undefined;
  const names = p.split(','), raw = c.split(','), cols = raw.map(hexOf), shape = s.split(',').map(Number);
  if (names.length !== SLOTS.length || cols.length !== CHANNELS.length || cols.some((x, i) => !x && raw[i]) || shape.length !== 3 || shape.some((v) => !(Math.abs(v) <= 1))) return undefined;
  const parts: KitLook['parts'] = {};
  SLOTS.forEach((slot, i) => { const n = dec(names[i]); if (n) parts[slot] = n; });
  const colours: KitLook['colours'] = {};
  CHANNELS.forEach((ch, i) => { const x = cols[i]; if (x) colours[ch] = x; });
  return Object.freeze({ parts: Object.freeze(parts), colours: Object.freeze(colours), shape: Object.freeze(shape) as unknown as KitLook['shape'] });
}

export function writeKept({ seed, model, vary = 1, tints = {}, female, kit }: Kept) {
  if (model === null) return `${TAG}:${seed}:${NONE}${female === undefined ? '' : female ? '|1||f' : '|1||m'}`;
  const sex = female === undefined ? (kit ? '|' : '') : female ? '|f' : '|m';
  return `${TAG}:${seed}:${model}|${vary}|${GARMENTS.map((g) => (tints[g] ?? '').replace('#', '')).join(',')}${sex}${kit ? `|${writeKit(kit)}` : ''}`;
}

export function readKept(id: unknown): Kept | null {
  if (!isKept(id)) return null;
  const [, s, ...rest] = id.split(':'), seed = Number(s);
  const [model, size, colours, sex, combo] = rest.join(':').split('|');
  if (!s || !Number.isFinite(seed) || !model) return null;
  if (model === NONE) return sex === 'f' || sex === 'm' ? { seed, model: null, female: sex === 'f' } : { seed, model: null };
  if (size === undefined) return { seed, model };
  const vary = Number(size), out: Kept = { seed, model };
  if (Math.abs(vary - 1) <= SPAN) out.vary = vary;
  if (colours !== undefined) {
    out.tints = {};
    colours.split(',').forEach((c, i) => { if (GARMENTS[i] && /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) out.tints![GARMENTS[i]] = `#${c}`; });
  }
  if (sex === 'f' || sex === 'm') out.female = sex === 'f';
  const kit = readKitLook(combo);
  if (kit) out.kit = kit;
  return out;
}

export const keep = (seed: number, f: Form) => writeKept({ seed, model: f.model?.id ?? null, vary: f.model ? f.look.height / f.model.height : 1, tints: f.tints, female: (f.model && shownBy(f.model) ? shownBy(f.model) === 'female' : f.look.female), kit: f.kit });

export function restore(f: Form, a: Appearance, fixed: Fixed): Form {
  const m = f.model;
  if (!m) return f;
  if (fixed.vary !== undefined) {
    f.scale *= fixed.vary / (f.look.height / m.height);
    f.look.height = m.height * fixed.vary;
  }
  if (fixed.kit && m.kit && wearable(m.kit, fixed.kit)) f.kit = fixed.kit;
  if (fixed.tints) {
    const t = m.tint, out: Tints = {};
    if (t) {
      const moved = GARMENTS.some((g) => fixed.tints![g] && !t.channels.some((c) => c.garment === g));
      const asked = moved ? tintsFor(t, a) : {};
      for (const c of t.channels) {
        const v = fixed.tints[c.garment] ?? asked[c.garment];
        if (v) out[c.garment] = v;
      }
    }
    f.tints = out;
  }
  if (f.kit && m.tint) for (const c of m.tint.channels) { const v = f.kit.colours[c.garment]; if (v) f.tints[c.garment] = v; }
  return f;
}

export function successions(entries: readonly Entry[]) {
  const next = new Map<string, string>();
  for (const e of entries) {
    const list = e.extra?.retires;
    for (const old of Array.isArray(list) ? list : [list]) if (typeof old === 'string' && old && old !== e.id && !next.has(old)) next.set(old, e.id);
  }
  return next;
}

export class Saved {
  private next: Map<string, string>;
  private w: Wardrobe;
  private genders: Map<string, Gender>;
  constructor(w: Wardrobe, entries: readonly Entry[] = []) {
    this.w = w; this.next = successions(entries); this.genders = gendersOf(entries);
    for (const [old, kit] of w?.replaced ?? []) if (!this.next.has(old)) this.next.set(old, kit);
  }

  gender(a: Appearance, seed: number): Gender | null {
    const k = readKept(a.identity);
    if (!k || k.seed !== seed) return null;
    if (k.female !== undefined) return k.female ? 'female' : 'male';
    if (k.model === null) return oldGender(a, seed);
    return this.genderOfModel(k.model);
  }

  genderOfModel(id: string, w = this.w): Gender | null {
    const m = w.named({ model: id });
    if (m) return shownBy(m);
    const heir = this.w ? this.heir(id) : null;
    return retiredGender(id, this.genders) ?? (heir && shownBy(heir)) ?? null;
  }

  find(a: Appearance, seed: number): Fixed | undefined {
    const k = readKept(a.identity);
    if (!k || k.seed !== seed) return undefined;
    const g = wantedGender(a) ?? this.gender(a, seed), officer = a.outfit === 'police' || isOfficer(a.occupation);
    if (k.model === null) return a.outfit === 'staff' && !officer && !a.skin && !a.model && this.w.kits?.(g).length ? undefined : { model: null };
    const model = this.w.named({ model: k.model }), fits = wears(model, g, !roleGender(a.role));
    if (model?.kit && !a.skin && fits) return { model, tints: k.tints, vary: k.vary, ...(k.kit && { kit: k.kit }) };
    if (model && !a.skin && fits && (k.tints || canTint(model.tint, a))) return { model, tints: k.tints, vary: k.vary };
    const heir = this.standIn(a, k, k.model, g);
    return heir ? { model: heir, vary: k.vary } : undefined;
  }

  heir(id: string): Model | null {
    for (let n = 0, at = this.next.get(id); at && n < 8; n++, at = this.next.get(at)) {
      const m = this.w.named({ model: at });
      if (m) return m;
    }
    return null;
  }

  private standIn(a: Appearance, k: Kept, was: string, g: Gender | null): Model | null {
    if (a.skin) return null;
    const heir = this.heir(was);
    if (!heir && !g) return null;
    const role = outfitOf(a, makeRng(k.seed, 'person')()), fits = (m: Model) => (dyeable(m, a, role) || (!!m.kit && !!uniformFor(m.kit, a.occupation))) && inSeason(m.season, this.w.season);
    const officer = role === 'police' || isOfficer(a.occupation);
    const suits = (m: Model) => officer ? uniformed(m) : m.kit ? (a.occupation ? !!uniformFor(m.kit, a.occupation) : dresses(m.kit, role) || !!uniformOf(m.kit, a, role, k.seed))
      : m.role === role || (EVERYDAY.has(m.role) && EVERYDAY.has(role));
    if (heir && heir.role !== 'player' && wears(heir, g, !wantedGender(a)) && suits(heir) && fits(heir)) return heir;
    if (!g) return null;
    const job = a.occupation ? norm(a.occupation) : '';
    const alike = this.w.models.filter((m) => shownBy(m) === g && m.role !== 'player' && suits(m) && fits(m) && (m.kit || officer || (job ? m.job === job : !/driver|pilot|surgeon/.test(m.job))));
    const own = alike.filter((m) => m.role === role), list = (own.length ? own : alike).sort((x, y) => (x.id < y.id ? -1 : 1));
    return list.length ? list[Math.floor(makeRng(k.seed, 'successor')() * list.length) % list.length] : null;
  }
}
