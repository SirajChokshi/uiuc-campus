import type { Model, Piece } from '../../authored.ts';
import type { KitLevel } from '../../kit/assemble.ts';
import { seatSoles } from '../floor/soles.ts';

export function mendClose(m: Model, pieces: Piece[], kit: KitLevel | null) {
  try {
    seatSoles(pieces, kit);
  } catch (e) { console.warn(`characters: close-up fit of ${m.id}`, e); }
}
