

interface Prepared { load?: unknown; must?: unknown; life?: { read?: { au: unknown; level: number; floor: unknown } | null } }
interface Peers { hitch?: { held?: { get?(k: object): Prepared | undefined } }; shell?: unknown }

const prepared = (w: object, hero: object, load: unknown) => { const r = (w as Peers).hitch?.held?.get?.(hero); return r && r.load === load ? r : undefined; };

export const preparing = (w: object, hero: object, load: unknown) => !!prepared(w, hero, load)?.must;
export function floorRead<F>(w: object, hero: object, load: unknown, au: unknown, level: number): F | undefined {
  const r = prepared(w, hero, load)?.life?.read;
  return r && r.au === au && r.level === level && r.floor ? (r.floor as F) : undefined;
}
export const shelled = (w: object) => !!(w as Peers).shell;

interface Foreseen<H> { held?: { h: H } | null; lead?: { h: H } | null; spare?: unknown; off?: boolean }
export function expected<H>(ahead: object | undefined): { hero: H } | null | undefined {
  const A = ahead as Foreseen<H> | undefined;
  if (A && !A.off && 'lead' in A && A.held instanceof Map) return A.lead ? { hero: A.lead.h } : null;
  if (!A || A.off || !('held' in A) || !('spare' in A)) return undefined;
  return A.held ? { hero: A.held.h } : null;
}

interface Judging<D> { asked?: { door?: D } | null; lead?: number; now?: { door: D; inside: boolean } | null; intent?: { now?: D | null }; heading?: (D & { now?: D | null }) | null }
export function sought<D>(w: object): D | null {
  const X = w as Judging<D>;
  if (X.asked?.door) return X.asked.door;
  if (X.now && !X.now.inside && (X.lead || X.intent)) return X.now.door;
  return X.intent?.now ?? (X.heading && 'now' in X.heading ? X.heading.now : X.heading) ?? null;
}
