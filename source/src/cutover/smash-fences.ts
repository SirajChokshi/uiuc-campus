
import type { Any } from './api.ts';
import type { BakedPiece } from './ground-breakables.ts';
import { propKey } from './hide.ts';

export const panelsOf = (pieces: readonly BakedPiece[]) =>
  pieces.filter((p) => p.span && !p.model).map((p) => [propKey(p), p.span![0][0], p.span![0][1], p.span![1][0], p.span![1][1], p.y, p.box?.[4] ?? 2.5, ...(p.id.startsWith('alley:') ? [1] : [])]);

let tell: (list: unknown[]) => void = () => {};
if (typeof window !== 'undefined') (globalThis as Any).__slateFences = new Promise((ok) => { tell = ok; });

export const givePanels = (pieces: readonly BakedPiece[]) => tell(panelsOf(pieces));
