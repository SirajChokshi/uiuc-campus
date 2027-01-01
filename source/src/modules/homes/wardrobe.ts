import type { AssetEntry } from '../../core/assets.ts';
import { decideGender, readGender, retiredGender, sameGender, type Appearance, type Gender, type ModelInfo } from '../characters/api.ts';
import { castOf } from './int-homes/play/cast.ts';
import { obj } from './meta.ts';

export const SHIRTS: [string, string][] = [['Orange', '#e84a27'], ['Navy', '#13294b'], ['Off-white', '#d8d4ca'], ['Black', '#1f2024'], ['Forest', '#4f6b4a'], ['Mustard', '#c29a2e'], ['Plum', '#6a4a86'], ['Teal', '#2f7f80'], ['Red', '#a8323a']];
export const PANTS: [string, string][] = [['Denim', '#34496b'], ['Black', '#1f1f24'], ['Khaki', '#b8a27a'], ['Grey', '#5a5f66'], ['Olive', '#4b5a3a'], ['Navy', '#1c2a44']];
type Combo = { name: string; shirt: string; pants: string; backpack?: boolean };
export const OUTFITS: Combo[] = [
  { name: 'Game day orange', shirt: '#e84a27', pants: '#13294b' },
  { name: 'Class run', shirt: '#4f6b4a', pants: '#b8a27a', backpack: true },
  { name: 'Night out', shirt: '#1f2024', pants: '#2c3038' },
  { name: 'Heather grey', shirt: '#9a9ea3', pants: '#34496b', backpack: true },
  { name: 'Maroon', shirt: '#7b2d32', pants: '#26282c' },
  { name: 'Camel', shirt: '#a8835a', pants: '#2f3a4a' },
  { name: 'Teal', shirt: '#2f7f80', pants: '#3a3d44' },
];

export interface Look { model?: string; gender?: Gender; name: string; shirt: boolean; pants: boolean; backpack: boolean;   style?: string; top?: string;   lead?: boolean }

export function looksOf(models: ModelInfo[], entry: (id: string) => AssetEntry | undefined): Look[] {
  if (!models.length) return [{ name: 'Signature navy', shirt: true, pants: true, backpack: false }];
  const cast = castOf(models, entry);
  return models.map((m, i) => {
    const slots = ['r', 'g', 'b'].flatMap((k, i) => {
      const ch = obj(obj(entry(m.id)?.extra?.tint).channels), c = ch[k] ?? ch[k.toUpperCase()];
      return c ? [String(obj(c).slot ?? ['top', 'bottom', 'outer'][i]).toLowerCase()] : [];
    });
    const has = (re: RegExp) => m.tintable && (!slots.length || slots.some((s) => re.test(s)));
    return { model: m.id, ...cast[i], ...(i === 0 && entry(m.id)?.extra?.default_player === true && { lead: true }), shirt: has(/^(top|shirt|upper|torso|outer|outerwear|jacket|coat|accent)$/), pants: has(/^(bottom|bottoms|pants|trousers|legs|lower)$/), backpack: m.backpack };
  });
}

export const lookOf = (looks: Look[], a: Appearance) => looks.find((l) => l.model === a.model) ?? (a.gender && sameGender(looks, a.gender)[0]) ?? looks[0];

export function dress(looks: Look[], want: Partial<Appearance>): Appearance {
  const l = lookOf(looks, want), color = (on: boolean, c: unknown) => (on && typeof c === 'string' && c ? c : undefined);
  const shirt = color(l.shirt, want.shirt), pants = color(l.pants, want.pants);
  const gender = l.gender ?? readGender(want.gender);
  return { outfit: 'player', ...(gender && { gender }), ...(l.model && { model: l.model }), ...(shirt && { shirt }), ...(pants && { pants }), ...(typeof want.backpack === 'boolean' && !l.backpack && { backpack: want.backpack }) };
}

const FORMER: Record<string, number> = { chr_player_f: 1, chr_player_m: 2 };
const ROUND = 2;
const OUTFIT = 'homes.outfit', SINCE = 'homes.outfitSince';
type Flags = Record<string, number | string | boolean>;

export function keepOutfit(flags: Flags, a: Appearance) { flags[OUTFIT] = JSON.stringify(a); flags[SINCE] = ROUND; }

export function savedOutfit(looks: Look[], flags: Flags): Appearance | null {
  const text = flags[OUTFIT];
  if (typeof text !== 'string') return null;
  const a = JSON.parse(text) as Appearance, lead = looks[0], round = a.model && Object.hasOwn(FORMER, a.model) ? FORMER[a.model] : 0;
  const gender = looks.find((l) => l.model && l.model === a.model)?.gender ?? readGender(a.gender) ?? retiredGender(a.model) ?? decideGender({ model: lead?.gender, seed: a.seed ?? 0 });
  const next = lead?.lead && (Number(flags[SINCE]) || 0) < round ? { ...a, model: lead.model } : a;
  return dress(looks, { ...next, gender });
}
