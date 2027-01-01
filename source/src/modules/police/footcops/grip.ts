import { clamp } from '../nav.ts';

export interface Form {
  health: number;
  poise: number;
  damage: number;
  most: number;
  hold: number;
  every: number;
  wind: number;
  guard: number;
}

const FORMS: Form[] = [
  { health: 80, poise: 75, damage: 5, most: 1, hold: 4, every: 2.8, wind: 0.75, guard: 0.2 },
  { health: 80, poise: 75, damage: 5, most: 1, hold: 4, every: 2.8, wind: 0.75, guard: 0.2 },
  { health: 85, poise: 75, damage: 5, most: 1, hold: 4, every: 2.4, wind: 0.7, guard: 0.3 },
  { health: 140, poise: 130, damage: 8, most: 2, hold: 3, every: 1.6, wind: 0.55, guard: 0.45 },
  { health: 160, poise: 150, damage: 9, most: 2, hold: 3, every: 1.45, wind: 0.5, guard: 0.5 },
  { health: 180, poise: 170, damage: 10, most: 2, hold: 2, every: 1.3, wind: 0.5, guard: 0.55 },
];
export const formAt = (level: number) => FORMS[clamp(Math.round(level), 0, 5)];

export const SPARE = 25;
export const TEMPER = 8;

export type Blow = 'guard' | 'flinch' | 'stagger' | 'down' | 'out';
export interface Grit { health: number; poise: number }

export function strike(g: Grit, level: number, combo: number, guarding: boolean): Blow {
  const heavy = combo >= 2, F = formAt(level), saved = guarding && (!heavy || level >= 3);
  g.health -= (heavy ? 24 : 13) * (saved ? 0.4 : 1);
  g.poise -= (heavy ? 48 : 27) * (saved ? 0.5 : 1);
  if (g.health <= 0) { g.health = 0; g.poise = F.poise; return 'out'; }
  if (g.poise <= 0) { g.poise = F.poise; return 'down'; }
  return saved ? 'guard' : heavy ? 'stagger' : 'flinch';
}

export function mended(g: Grit, level: number, seconds: number): Grit {
  const F = formAt(level);
  return { health: Math.min(F.health, g.health + seconds * 4), poise: Math.min(F.poise, g.poise + Math.max(0, seconds - 1.2) * 20) };
}

export const lets = (gap: number, away: number) => gap > 6 || away > 1.2;

export const connects = (gap: number, rise: number, airborne: boolean) => gap < 1.9 && Math.abs(rise) < 1.2 && !airborne;

export const hurt = (level: number, health: number) => clamp(health - SPARE, 0, formAt(level).damage);

export function held(arrest: number, level: number, taken: number) {
  const need = formAt(level).hold;
  return taken >= need ? 1 : Math.max(arrest, Math.min(0.92, Math.max(arrest + 0.15, (taken / need) * 0.95)));
}

export const shaken = (taken: number, level: number) => (level >= 3 ? taken : Math.max(0, taken - 1));

export function creep(arrest: number, standing: number) {
  if (!standing) return 0;
  return arrest < 0.4 ? 0.5 : 0.1;
}

const LENT: { health: number; poise: number; damage: number; difficulty: 'easy' | 'normal' | 'hard' }[] = [
  { health: 120, poise: 75, damage: 3, difficulty: 'easy' },
  { health: 120, poise: 75, damage: 3, difficulty: 'easy' },
  { health: 130, poise: 75, damage: 4, difficulty: 'normal' },
  { health: 140, poise: 80, damage: 5, difficulty: 'normal' },
  { health: 150, poise: 90, damage: 6, difficulty: 'hard' },
  { health: 160, poise: 100, damage: 7, difficulty: 'hard' },
];
export const lentAt = (level: number) => LENT[clamp(Math.round(level), 0, 5)];

export const guarded = (arrest: number) => Math.max(arrest, Math.min(0.85, arrest + 0.05));

export const rallied = (left: number, max: number, seconds: number) => Math.min(max, Math.max(max * 0.35, left + seconds * 4));
