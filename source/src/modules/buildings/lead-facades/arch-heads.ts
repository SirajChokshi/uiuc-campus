
import { MODE, TRIM, type Win } from '../style.ts';

const MODELLED = 256 | 512;

export const barredArch = (w: Pick<Win, 'mode' | 'trimBits'>) => (w.trimBits & TRIM.lintel) !== 0 && (w.mode === MODE.arched || w.mode === MODE.pointed);

export const archedWin = (w: Win): Win => (barredArch(w) ? { ...w, trimBits: (w.trimBits & ~TRIM.lintel) | TRIM.surround } : w);

export const paintedWin = (w: Win): Win => (w.trimBits & MODELLED ? w : archedWin(w));

export const archCasts = (w: Win, casts: number) => (barredArch(w) ? casts & ~TRIM.lintel : casts);

interface Rows { w: Win; skin: number; casts: number }
const curved = new WeakMap<Rows, Rows>();

export function withArch<R extends Rows>(row: R | null, skin: Win, add: (w: Win) => number): R | null {
  if (!row || !barredArch(row.w)) return row;
  const id = add({ ...skin, trimBits: skin.trimBits | TRIM.surround });
  curved.set(row, { ...row, w: archedWin(row.w), skin: id || row.skin, casts: row.casts | TRIM.surround });
  return row;
}

export const ownArch = <R extends Rows>(row: R) => curved.get(row) as R | undefined;
