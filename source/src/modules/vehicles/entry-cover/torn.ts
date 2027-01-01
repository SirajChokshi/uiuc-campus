
import type { Ctx } from '../../../core/types.ts';

interface Marked { wreck?: { parts?: Readonly<Record<string, string>> } | null }
interface Book { peek?(v: object): Marked | undefined }
interface Host { view?: { dents?: Book } }

const PART: Readonly<Record<string, string>> = { fl: 'doorFL', fr: 'doorFR', rl: 'doorRL', rr: 'doorRR' };

let game: Ctx | null = null;
export const watchTorn = (ctx: Ctx | null) => { game = ctx; };

export function tornOff(v: object, id: string | undefined): boolean {
  const book = (game?.services?.vehicles as unknown as Host | undefined)?.view?.dents;
  if (!id || typeof book?.peek !== 'function') return false;
  const parts = book.peek(v)?.wreck?.parts;
  return !!parts && parts[PART[id]] === 'gone';
}

export const frontTorn = (v: object, side: number) => tornOff(v, side > 0 ? 'fr' : 'fl');
