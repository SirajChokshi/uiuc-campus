import type { Building, Business, Facade, WorldData } from './data.ts';

type Patch<T> = { [K in keyof T]?: T[K] extends readonly unknown[] ? T[K] : T[K] extends object ? Patch<T[K]> | null : T[K] | null };

type Confirmed = { confirmed?: string[] };
type Interim = { interim?: boolean };
export interface DistrictOverrides {
  remove?: string[];
  buildings?: Record<string, Patch<Omit<Building, 'id' | 'interiorId' | 'provenance'>> & { facade?: Patch<Facade> } & Confirmed & Interim>;
  businesses?: Record<string, Patch<Omit<Business, 'id' | 'provenance'>> & Confirmed>;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function merge(target: Record<string, unknown>, patch: Record<string, unknown>) {
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'id' || k === 'provenance' || k === '__proto__') continue;
    if (v === null) delete target[k];
    else if (isObj(v)) merge(isObj(target[k]) ? (target[k] as Record<string, unknown>) : (target[k] = {}) as Record<string, unknown>, v);
    else target[k] = v;
  }
}

const pattern = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

function dropStaleGrouping(f: unknown, patch: unknown) {
  if (!isObj(f) || !isObj(patch)) return;
  const was = pattern(f.windowStyle), now = pattern(patch.windowStyle);
  if (was && now && was !== now && !('groupSize' in patch) && typeof patch.widthIsGroup !== 'boolean') {
    const n = f.groupSize, grouped = now === 'paired' || now === 'grouped';
    const fits = now === 'paired' ? n === 2 : now === 'grouped' && typeof n === 'number' && n > 1;
    if (!fits) {
      delete f.groupSize;
      if (!grouped || ('windowWidth' in patch && patch.windowWidth !== f.windowWidth)) delete f.widthIsGroup;
    }
  }
  dropStaleGrouping(f.ground, patch.ground);
  dropStaleGrouping(f.top, patch.top);
  if (isObj(f.sides) && isObj(patch.sides)) for (const [k, side] of Object.entries(patch.sides)) dropStaleGrouping(f.sides[k], side);
}

const PLACED = ['panels', 'balconies', 'canopies', 'parapets', 'openings', 'gables', 'dormers', 'bayWindows', 'bands'];
const cladsAnew = (f: unknown): boolean => isObj(f) && (!!f.accent || cladsAnew(f.ground) || cladsAnew(f.top) || (isObj(f.sides) && Object.values(f.sides).some(cladsAnew)));

function dropStalePlacements(b: Record<string, unknown>, patch: Record<string, unknown>) {
  const done = (b.provenance as Building['provenance'] | undefined)?.overridden ?? [];
  const shed = (o: Record<string, unknown>, from: Record<string, unknown>, k: string, path = k) => { if (!(k in from) && !done.includes(path)) delete o[k]; };
  const remodelled = 'parts' in patch;
  if (remodelled) for (const k of PLACED) shed(b, patch, k);
  else {
    if (cladsAnew(patch.facade)) shed(b, patch, 'panels');
    if (isObj(patch.roof) && 'elements' in patch.roof) shed(b, patch, 'dormers');
  }
  const roof = b.roof, next = isObj(patch.roof) ? patch.roof : {};
  if (isObj(roof) && (remodelled || (typeof next.shape === 'string' && next.shape !== roof.shape))) { shed(roof, next, 'skirt', 'roof.skirt'); shed(roof, next, 'deck', 'roof.deck'); }
}

const leaves = (v: Record<string, unknown>, pre = ''): string[] => Object.entries(v).flatMap(([k, x]) => (isObj(x) ? leaves(x, `${pre}${k}.`) : [`${pre}${k}`]));

const REMODELS = ['parts', 'facade', 'entrances', 'panels', 'openings'];
const remodels = (p: unknown) => isObj(p) && !p.interim && REMODELS.some((k) => k in p);

export function applyOverrides(data: Pick<WorldData, 'buildings' | 'businesses'>, sets: DistrictOverrides[]) {
  const b = new Map(data.buildings.map((x) => [x.id, x])), s = new Map(data.businesses.map((x) => [x.id, x]));
  for (const [i, set] of sets.entries()) for (const [map, patches] of [[b, set.buildings], [s, set.businesses]] as const)
    for (const [id, p] of Object.entries(patches ?? {})) {
      const t = (map as Map<string, Building | Business>).get(id);
      if (!t) continue;
      const { confirmed, interim, ...rest } = p as Record<string, unknown> & Confirmed & Interim;
      if (interim && sets.slice(i + 1).some((later) => remodels(later.buildings?.[id]))) continue;
      if (map === b) { dropStaleGrouping((t as Building).facade, rest.facade); dropStalePlacements(t as unknown as Record<string, unknown>, rest); }
      merge(t as unknown as Record<string, unknown>, rest);
      t.provenance = { ...(t.provenance ?? { status: 'inferred', sources: [] }), overridden: [...(t.provenance?.overridden ?? []), ...leaves(rest)] };
      if (confirmed && t.provenance?.inferred) t.provenance.inferred = t.provenance.inferred.filter((f) => !confirmed.includes(f));
    }
  const gone = new Set(sets.flatMap((x) => x.remove ?? []));
  if (gone.size) data.buildings = data.buildings.filter((x) => !gone.has(x.id) || x.interiorId);
  return data;
}
