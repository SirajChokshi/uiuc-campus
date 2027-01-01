import type { Look } from '../fuel/look.ts';
import { clamp } from '../util.ts';
import { LETTERING, letteringWidth } from './fuel-lettering.ts';
import type { Side } from './fuel-store.ts';

type Sign = NonNullable<Side['sign']>;
const FILL = 0.86, CAP = 0.07, END = 0.5, BAY = 0.7;
const SMALLEST = 0.5;

const isBrand = (text: string | undefined) => !text?.trim() || /^circle\s*k$/i.test(text.trim());

export function letterStoreSign(sign: Sign, q: Side, look: Look, field: number, top: number): Sign {
  if (!q.band || look.brand !== 'Circle K' || look.ring !== 'K' || !isBrand(sign.text)) return sign;
  const aspect = letteringWidth(1) / LETTERING.disc, room = top - CAP - field;
  const [a, b] = q.crown ? [q.crown.s - q.crown.w / 2 + BAY, q.crown.s + q.crown.w / 2 - BAY] : [END, q.len - END];
  const h = Math.min(room * FILL, (b - a) / aspect);
  if (h < SMALLEST) return sign;
  const w = h * aspect;
  return { s: clamp(sign.s, a + w / 2, b - w / 2), h, w, y: field + (room - h) / 2, lettered: true };
}
