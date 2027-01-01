import type { Roof } from '../../../core/data.ts';
import type { Style } from '../style.ts';

const near = (a: number, b: number) => [16, 8, 0].every((k) => Math.abs(((a >> k) & 255) - ((b >> k) & 255)) <= 6);

export function refinishDeck(st: Style, roof: Roof, r: { flat: boolean; was: number; c: number }) {
  const dk = roof.deck;
  if (r.flat || !dk || typeof dk !== 'object') return false;
  if (near(st.roof.c, r.was)) st.deck = { s: st.deck.s, c: r.c };
  return true;
}
