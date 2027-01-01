
type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
interface Span { off: number; len: number }

export interface Along {
  wait: number;
  gap: number;
  take(pack: number, off: number, len: number): Promise<ArrayBuffer | null> | null;
  end(pack: number, end: number, limit: number, seen: (off: number) => boolean, start?: number): number;
  start?(pack: number, start: number, end: number, seen: (off: number) => boolean): number;
  carry(pack: number, start: number, end: number, asked: readonly Span[], live: () => boolean): (buf?: ArrayBuffer) => void;
}

export const along: { make?: (index: Index) => Along } = {};
