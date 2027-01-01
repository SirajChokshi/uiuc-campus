
export const SAVED = 7;

interface Holder { own: Record<string, any> }

export function readRolled(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length < SAVED) return undefined;
  const out = Array.from({ length: SAVED }, (_, i) => { const x = raw[i], lo = i < 4 ? 0 : -1; return typeof x === 'number' && Number.isFinite(x) ? Math.min(1, Math.max(lo, x)) : 0; });
  return out.slice(0, 4).some((x) => x > 0) ? out : undefined;
}

export const rolledOf = (w: Holder): number[] | undefined => (w.own.rollover as { save?(): number[] | undefined } | undefined)?.save?.() ?? w.own.rolled;

export function withRolled(raw: unknown): { rolled?: number[] } {
  const rolled = readRolled(raw);
  return rolled ? { rolled } : {};
}

export function giveRolled(w: Holder, raw: number[] | undefined) { if (raw) w.own.rolled = raw; }
