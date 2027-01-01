import type { Item } from '../goods.ts';

const FULL = 99.5;

export function wasted(i: Item | undefined, st: { health: number; stamina: number }): string {
  if (!i || i.perk || i.buff?.stamina) return '';
  const heals = !!(i.health || i.buff?.health), rests = !!i.stamina;
  if (!heals && !rests) return '';
  if ((heals && st.health < FULL) || (rests && st.stamina < FULL)) return '';
  return heals && rests ? 'Health and stamina are full' : heals ? 'Health is full' : 'Stamina is full';
}
