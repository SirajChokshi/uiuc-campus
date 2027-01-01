
export type OfferKind = 'colour' | 'normal' | 'data';

export interface Offer { key: object; blob: Blob; kind: OfferKind; width: number; height: number;   inner: boolean }

export interface LateStages {
  on(): boolean;
  ahead?(): boolean;
  candidates(json: unknown): Map<number, number>;
  offer(o: Offer): void;
}

const kinds = new WeakMap<object, (i: number) => OfferKind | null>();
export const noteKinds = (json: object, of: (i: number) => OfferKind | null) => { kinds.set(json, of); };
export const kindAt = (json: object, i: number) => kinds.get(json)?.(i) ?? null;

export const WORTH_HOLDING = 512 * 512;
