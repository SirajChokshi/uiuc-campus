
import type { Building, Business } from '../../../core/data.ts';
import type { InsideState, InteriorLayout, InteriorRoom } from '../../interiors/api.ts';
import { shopName } from '../../interiors/shop-names.ts';
import { fold } from '../indoor/names.ts';
import { mapTitle } from '../indoor/title.ts';
import { shortStreet } from '../util.ts';

interface World { businesses?: readonly Business[]; buildings?: readonly Building[] }
interface Shared { usual: string; common: string; owners: Map<string, string>; last: string }

const LIVING = /apart|bed|living|dorm|corr|lobby|stair|elev|^hall/;
const BACK = /restroom|bath|toilet|kitchen|stor|stock|closet|utility|break|fitting|pantry|cooler/;
const bare = (s: string | undefined) => fold(s).replace(/^the /, '');
const alike = (a: string | undefined, b: string | undefined) => {
  const x = bare(a), y = bare(b);
  return !!x && !!y && (x === y || (Math.min(x.length, y.length) > 4 && (`${x} `.startsWith(`${y} `) || `${y} `.startsWith(`${x} `))));
};

function survey(b: Building, L: InteriorLayout, usual: string, world: World): Shared | null {
  const all = world.businesses ?? [], here = all.filter((t) => t.buildingId === b.id);
  const traders = here.filter((t) => t.category !== 'apartments' && t.name);
  const byId = new Map(here.map((t) => [t.id, t]));
  const rooms = (L.floors ?? []).flatMap((f) => (f?.rooms ?? []).filter(Boolean).map((r) => ({ r, key: `${f.level}/${r.id}` })));
  const owners = new Map<string, string>(), names: string[] = [];
  const known = (n: string) => { const k = names.find((q) => alike(q, n)); if (!k) names.push(n); return k ?? n; };
  const listed = (n: string) => traders.find((t) => bare(t.name) === bare(n))?.name;

  for (const { r, key } of rooms) {
    if (r.home) continue;
    let who: string | undefined;
    if (r.tenant) {
      const t = byId.get(r.tenant) ?? all.find((q) => q.id === r.tenant);
      if (t?.category === 'apartments' && LIVING.test(r.kind ?? '')) continue;
      who = t?.name ?? listed(r.tenant) ?? (/[A-Z ]/.test(r.tenant) ? r.tenant : undefined);
    } else if (r.name) who = listed(r.name);
    if (who) owners.set(key, known(who));
  }
  const others = names.filter((n) => !alike(n, usual));
  if (!others.length) return null;
  for (const { r, key } of rooms) if (!owners.has(key) && !r.tenant && r.name && BACK.test(r.kind ?? '')) {
    const who = names.find((n) => bare(r.name).startsWith(`${bare(n)} `));
    if (who) owners.set(key, who);
  }

  if (b.name) {
    const fronted = others.filter((n) => (b.entrances ?? []).some((e) => alike(shopName(b, e, here, usual), n)));
    if (!names.some((n) => alike(n, usual)) || !fronted.length) return null;
    for (const [k, n] of owners) if (!fronted.includes(n)) owners.set(k, usual);
    return { usual, common: usual, owners, last: usual };
  }
  if (!names.some((n) => alike(n, usual)) && !/^\d/.test(usual)) return null;
  const title = mapTitle({ building: b, layout: L, tenants: here, around: world.buildings ?? [] });
  const common = alike(title, usual) && !/^\d/.test(title) ? shortStreet(b.address ?? '') || usual : shortStreet(title);
  return { usual, common, owners, last: common };
}

const seen = new WeakMap<object, Shared | null>();

export function premises(st: InsideState, world: World): string {
  const L = st.interior as InteriorLayout | undefined, b = st.building, usual = L?.name || b?.name || 'Indoors';
  if (!L || !b) return usual;
  let s = seen.get(L);
  if (s === undefined) { s = survey(b, L, usual, world); seen.set(L, s); }
  if (!s) return usual;
  const r: InteriorRoom | null = st.room;
  if (!r) return s.last;
  const who = s.owners.get(`${st.level}/${r.id}`);
  if (who) s.last = who;
  else if (!BACK.test(r.kind ?? '')) s.last = s.common;
  return s.last;
}
