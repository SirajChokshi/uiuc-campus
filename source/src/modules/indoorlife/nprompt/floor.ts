import type { InteriorRoom } from '../../interiors/api.ts';
import type { Choice } from '../anchors.ts';

const TILL = /(^|_)(counter|checkout|register|kiosk|host_stand|cashier)$|reception/;
const serves = (r: InteriorRoom) =>
  (Array.isArray(r.furnishings) && r.furnishings.some((f) => TILL.test(f?.item ?? ''))) || (Array.isArray(r.furniture) && r.furniture.some((f) => TILL.test(f?.kind ?? '')));

export function onItsFloor(list: Choice[], want: number, own = 150): Choice[] {
  const mine = list.filter((c) => c.score < own);
  if (mine.every((c) => c.level === mine[0].level)) return list;
  const tills = new Set(mine.filter((c) => serves(c.room)).map((c) => c.level));
  const floors = [...new Set(mine.map((c) => c.level))].filter((l) => !tills.size || tills.has(l));
  const best = floors.reduce((m, l) => (Math.abs(l - want) < Math.abs(m - want) ? l : m));
  return list.map((c) => (c.score < own && c.level !== best ? { ...c, score: c.score + 60 } : c)).sort((m, n) => m.score - n.score);
}
