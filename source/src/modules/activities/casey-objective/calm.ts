import { peaceful } from '../../../core/peaceful.ts';
import { wordsShown } from '../../hud/peaceful-hud/block.ts';
import { friendlyWords } from '../peaceful-missions/intro-guard.ts';
import { calm, fieldOf } from '../peaceful-offers/words.ts';

type Run = { id?: string; kind?: string };
const WAITING = /^(.+? is waiting) (?:at|by|near|in|inside|outside|on) (.+)$/;

export function companyShown(text: string, a?: Run | null): boolean {
  if (!peaceful() || !text) return true;
  const field = fieldOf(a);
  if (!wordsShown(text, true) || calm(text, field) !== text) return false;
  if (friendlyWords(text, a?.id ?? 'intro')) return true;
  const w = WAITING.exec(text);
  return !!w && friendlyWords(w[1], a?.id ?? 'intro') && friendlyWords(`Meet Casey at ${w[2]}`, 'intro');
}

export const calmCompany = (text: string, otherwise: string, a?: Run | null) => (companyShown(text, a) ? text : companyShown(otherwise, a) ? otherwise : '');

export const waitingOnly = (text: string) => WAITING.exec(text)?.[1] ?? '';
