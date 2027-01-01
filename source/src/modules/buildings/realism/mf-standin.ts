

let modelled = new Set<string>();
let depths = new Map<string, number>();
let known: Set<string> | undefined;
const warned = new Set<string>();

let preview: Set<string> | true | undefined;

export function previewStandIns(v: string | null | undefined) {
  const [mode, ids] = (v ?? '').trim().split(':');
  preview = mode !== 'off' ? undefined : ids === undefined ? true : new Set(ids.split(',').map((s) => s.trim()).filter(Boolean));
}

function asked(): string | undefined {
  const env = (import.meta as { env?: { DEV?: boolean } }).env;
  const search = (globalThis as { location?: { search?: string } }).location?.search;
  if (search !== undefined) {
    const q = new URLSearchParams(search);
    return env?.DEV || q.has('capture') ? q.get('standins') ?? undefined : undefined;
  }
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.STANDINS;
}
previewStandIns(asked());

export function hasModelledFront(business: string): boolean {
  if (preview === true || preview?.has(business)) return true;
  if (known && !known.has(business) && !warned.has(business)) {
    warned.add(business);
    console.warn(`buildings: no business '${business}' to look up a modelled front for; its stand-in always shows`);
  }
  return modelled.has(business);
}

export function setModelledFronts(ids: Iterable<string> = [], businesses?: Iterable<string>, faces: Iterable<[string, number]> = []) {
  modelled = new Set(ids);
  depths = new Map(faces);
  known = businesses && new Set(businesses);
}

export const modelledFrontDepth = (business: string): number | undefined => (modelled.has(business) ? depths.get(business) : undefined);

export function standIn<K extends { what: string }>(business: string, walls: readonly { keep: K[] }[], draw: () => void): boolean {
  if (hasModelledFront(business)) return false;
  const held = walls.map(({ keep }) => {
    const all = keep.slice();
    keep.length = 0;
    for (const k of all) if (k.what !== 'storefront') keep.push(k);
    return all;
  });
  try { draw(); } finally { walls.forEach(({ keep }, i) => { keep.length = 0; for (const k of held[i]) keep.push(k); }); }
  return true;
}
