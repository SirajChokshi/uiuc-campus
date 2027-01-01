import { modelBody, restorePerson, type Stamped } from '../persona.ts';
import type { Ctx } from '../../../core/types.ts';
import { genderOf, isGender, type Appearance, type Gender, type SavedPersona } from '../../characters/api.ts';
import { dress, lookOf, type Look } from '../../homes/wardrobe.ts';

export interface Outfit { id: string; name: string; colors: string; price: number; shirt: string; pants: string }

const o = (id: string, name: string, colors: string, price: number, shirt: string, pants: string): Outfit => ({ id, name, colors, price, shirt, pants });

export const RACKS = {
  fan: [
    o('kickoff', 'Kickoff orange', 'Orange and stone', 45, '#f26a1b', '#cfc6b0'),
    o('away', 'Away game', 'White and navy', 50, '#e6e4de', '#1f3157'),
    o('tailgate', 'Tailgate navy', 'Navy and burnt orange', 55, '#1d3a6e', '#a8501f'),
    o('homecoming', 'Homecoming', 'Royal blue and white', 70, '#2a5bb8', '#d9d6cc'),
  ],
  street: [
    o('print', 'Fresh print', 'Crimson and light denim', 40, '#c22a3a', '#7d93b3'),
    o('custom', 'Custom drop', 'Gold and charcoal', 55, '#d9a520', '#3a3c42'),
    o('limited', 'Limited run', 'Violet and sand', 80, '#6b3fa0', '#c9b48c'),
    o('signature', 'Signature edition', 'Emerald and black', 110, '#1f8a5b', '#222327'),
  ],
  thrift: [
    o('rack', 'Bargain rack', 'Mustard and brown', 15, '#c99a2c', '#5a4030'),
    o('seventies', 'Seventies find', 'Rust and cream', 20, '#b0552a', '#d8ccb0'),
    o('eighties', 'Eighties windbreaker', 'Hot pink and teal', 25, '#d0457e', '#1f6f78'),
    o('nineties', 'Nineties throwback', 'Cobalt and khaki', 30, '#2f55c0', '#b5a27c'),
  ],
  tailored: [
    o('interview', 'Interview ready', 'Sky blue and charcoal', 90, '#8fb0d6', '#3b3e45'),
    o('blazer', 'Weekend blazer', 'Burgundy and tan', 120, '#6e1f2e', '#b49a74'),
    o('linen', 'Summer linen', 'Ivory and slate', 140, '#e3dcc8', '#56657a'),
    o('evening', 'Evening formal', 'Midnight and black', 180, '#1b2140', '#1c1c20'),
  ],
  boutique: [
    o('spring', 'Spring arrival', 'Coral and cream', 60, '#e0725f', '#ddd2bb'),
    o('brunch', 'Brunch lavender', 'Lavender and white', 75, '#a58cc9', '#dedbd3'),
    o('market', 'Market day', 'Saffron and indigo', 85, '#d98a1f', '#2c3566'),
    o('gala', 'Gala emerald', 'Emerald and ivory', 130, '#14735a', '#d9d2c0'),
  ],
  hats: [
    o('derby', 'Derby day', 'Rose and navy', 65, '#d98aa0', '#232f4d'),
    o('garden', 'Garden party', 'Mint and white', 75, '#8cc7a8', '#dedbd3'),
    o('felt', 'Autumn felt', 'Plum and camel', 95, '#5e2f5e', '#b08a5a'),
  ],
  cycle: [
    o('commute', 'Commuter kit', 'Hi-vis yellow and black', 45, '#c8d62a', '#232428'),
    o('crit', 'Criterium kit', 'Red and white', 70, '#c8262e', '#dcdad4'),
    o('climber', 'Climber kit', 'Cyan and navy', 90, '#1fa3c4', '#1f2a44'),
  ],
  active: [
    o('warmup', 'Warm-up set', 'Royal blue and grey', 40, '#2b5fc4', '#6c7078'),
    o('track', 'Track set', 'Red and black', 55, '#c42b2b', '#222327'),
    o('trail', 'Trail set', 'Lime and slate', 65, '#8fbf3a', '#3f4a55'),
  ],
} satisfies Record<string, Outfit[]>;
export type Rack = keyof typeof RACKS;

export const CLOTHES: readonly Outfit[] = Object.values(RACKS).flat();
const KEY = 'activities.closet';

export function owned(ctx: Ctx): Outfit[] {
  const v = ctx.state.flags[KEY];
  if (typeof v !== 'string') return [];
  return [...new Set(v.split(','))].flatMap((id) => CLOTHES.find((c) => c.id === id) ?? []);
}
export function keep(ctx: Ctx, c: Outfit) {
  const list = owned(ctx);
  if (!list.includes(c)) ctx.state.flags[KEY] = [...list, c].map((q) => q.id).join(',');
}
type Combo = { name: string; shirt: string; pants: string; backpack?: boolean };
export const hanging = (ctx: Ctx, free: Combo[]): Combo[] => [...owned(ctx), ...free];

export interface Closet { looks: Look[]; wear(a: Appearance): void }
const closets = new WeakMap<Ctx, Closet>();
export function openCloset(ctx: Ctx, looks: Look[], wear: (a: Appearance) => void) { closets.set(ctx, { looks, wear }); return looks; }
export const closetOf = (ctx: Ctx) => closets.get(ctx);

const bodyOf = (ctx: Ctx, l: Look & { gender?: Gender }): Gender | null => (isGender(l.gender) ? l.gender : l.model ? modelBody(l.model, ctx.services.characters) : null);

function saved(ctx: Ctx): SavedPersona & { model?: string } {
  try { return JSON.parse(String(ctx.state?.flags?.['homes.outfit'] ?? '{}')) ?? {}; } catch { return {}; }
}

export function wornNow(ctx: Ctx, c: Closet): Stamped {
  const C = ctx.services.characters, was = ctx.services.homes?.appearance ?? dress(c.looks, {}), l = lookOf(c.looks, was);
  const old = saved(ctx), kept = old.model === was.model ? old : {};
  const shown = bodyOf(ctx, l) ?? (l.model ? null : genderOf(ctx.services.player?.character) ?? C?.genderOf?.(was) ?? null);
  const { gender, role } = restorePerson({
    gender: genderOf(was) ?? kept.gender, sex: kept.sex ?? shown, female: kept.female, role: was.role || kept.role || 'player',
    name: l.model ? l.name : null, seed: was.seed ?? was.model, identity: was.identity ?? kept.identity,
  });
  return { ...was, gender, role };
}

export function fit(ctx: Ctx, closet: Closet, c: Outfit): Appearance | null {
  const now = wornNow(ctx, closet), l = lookOf(closet.looks, now);
  if (!l.shirt || !l.pants) return null;
  const fits = (q: Look) => (bodyOf(ctx, q) ?? now.gender) === now.gender;
  const on = fits(l) ? l : closet.looks.find((q) => q.shirt && q.pants && fits(q));
  if (!on) return null;
  const out = dress(closet.looks, { ...now, model: on.model, shirt: c.shirt, pants: c.pants });
  return { ...out, ...(now.identity && on === l && { identity: now.identity }), ...(now.seed !== undefined && { seed: now.seed }), gender: now.gender, role: now.role };
}
export const wears = (a: Appearance, c: Outfit) => a.shirt === c.shirt && a.pants === c.pants;
