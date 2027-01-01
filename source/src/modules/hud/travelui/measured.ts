interface Settling { readonly settleProgress?: number; readonly settling?: boolean }
interface Indoors { loadProgress?(): number | null }

const num = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;

export const measures = (...from: (object | null | undefined)[]) => from.some((s) => num((s as Settling | null | undefined)?.settleProgress));

export function settleAt(stream: object | null | undefined, chunks: object): number | null {
  if ((chunks as Settling).settling === false) return null;
  let v = (stream as Settling | null | undefined)?.settleProgress;
  if (!num(v)) v = (chunks as Settling).settleProgress;
  return num(v) && v < 1 ? v : null;
}

function read(f: (() => number | null) | undefined): number | null {
  if (typeof f !== 'function') return null;
  try { const v = f(); return num(v) ? v : null; } catch { return null; }
}
export function indoorAt(hub: object): number | null {
  const h = hub as Indoors;
  return h.loadProgress ? read(() => h.loadProgress!()) : null;
}
