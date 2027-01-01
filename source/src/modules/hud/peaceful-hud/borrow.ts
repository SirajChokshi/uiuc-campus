import { borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import { borrowNear } from '../../../core/peaceful-keys/borrow.ts';
import { borrowBlame } from '../../../core/peaceful-theft/borrow.ts';

export const borrowNotice = (t: string | null | undefined, playing: boolean) => !!t && !playing && borrowBlame(t, borrowNear());

const MARK = /(^|[^a-z])(stolen|theft|carjack\w*|breakin|break-in|suspicion|car-?alarm|witness)([^a-z]|$)/i;
export const borrowMark = (m: { id: string; kind?: string }, playing: boolean) => borrowing() && !playing && m.id !== 'vehicles:starter' && MARK.test(`${m.id} ${m.kind ?? ''}`);

const ONLY = /\b(?:you )?(?:can |may )?only (?:drive|ride) your (?:own )?(?:car|cars|vehicle|ride)\b|\b(?:you )?(?:can |may )?(?:drive|ride) only your (?:own )?(?:car|cars|vehicle|ride)\b|\bonly your own (?:car|cars|vehicle) (?:can|may) be driven\b|\b(?:you )?(?:can(?:no|[’']t)|may not) (?:drive|ride) (?:parked|empty|other|other people[’']s|someone else[’']s) (?:cars?|vehicles?|bikes?)\b/i;
const OLD = /\bYour car, Veo or bus\b|\bVeo, buses and rides\b/i;
export function borrowWords(t: string) {
  if (!t || !borrowing()) return t;
  return t.replace(ONLY, (m) => (/^Y/.test(m) ? 'You can drive or ride any empty vehicle' : 'you can drive or ride any empty vehicle'))
    .replace(OLD, 'Your car, any empty vehicle or bus');
}
