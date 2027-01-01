

type Json = any;

export interface ImageWatch {
  begin(json: Json): void;
  got(i: number, file: Blob, size: { width: number; height: number; scaled: boolean } | null): void;
}

const asked = new Map<string, ImageWatch>();
const holds = new WeakMap<object, ImageWatch>();

export function streamImages(path: string, w: ImageWatch) {
  asked.set(path, w);
  return () => { if (asked.get(path) === w) asked.delete(path); };
}

export function claimStream(path: string, hold: object | null) {
  const w = hold && asked.get(path);
  if (w) { asked.delete(path); holds.set(hold!, w); }
}
export function streamOf(hold: object | null) {
  const w = hold ? holds.get(hold) : undefined;
  if (w) holds.delete(hold!);
  return w;
}

const eager = new Set<string>();
export function handOverEarly(paths: Iterable<string>) {
  const mine = [...paths];
  for (const p of mine) eager.add(p);
  return () => { for (const p of mine) eager.delete(p); };
}
export const wantsEarly = (path: string) => eager.size > 0 && eager.has(path);
