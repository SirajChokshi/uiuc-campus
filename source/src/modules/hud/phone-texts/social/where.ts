import type { Photo } from '../../phone-os/api.ts';
import { needs } from './scheduler.ts';
import type { Exchange } from './script.ts';

export interface Around {
  here?: readonly string[];
  near?: readonly (readonly [name: string, dist: number])[];
  trade?: string;
  kind?: string;
  street?: string;
}

export interface Where {
  label: string;
  matches: Exchange[];
  hushed: boolean;
  vague: boolean;
}

const HUSHED = /cemeter|graveyard|burial|yingying|memorial (garden|grove)|in memory|remembrance|homage|dakota memories|hospice|funeral|oncology|cancer|dialysis|heart and vascular|hospital|medical cent|daycare|child development|preschool|elementary/i;
const QUIET = /memorial|eternal flame|church|chapel|newman|mosque|islamic|synagogue|hillel|chabad|temple|ministr|wesley|police|sheriff|clinic|counsel|shelter|funeral|plaque|storage|warehouse|substation|basin|ditch/i;
const VAGUE = /^(|campus|champaign-urbana|urbana-champaign|unknown|outside|outdoors?|midtown|downtown)$|^[A-Z]{0,2}-?\d+[A-Z]?$|^\d+[\s-]|^[\d-]+[a-z]? |^(lot|parkette) |\b(llc|inc|law|attorney|dds|m\.d|insurance|financial)\b\.?/i;
const NEAR = 45, LOOSE = 130;
const MOODS = new Set(['hushed', 'selfie', 'again', 'night', 'any', 'vague']);

export function casual(name: string): string {
  return name.trim().replace(/,.*$/, '').replace(/^University of Illinois (at Urbana-Champaign )?/i, '')
    .replace(/^(East|West|North|South) (?=\w+ (Street|Avenue|St|Ave)\b)/, '')
    .replace(/ Street$/, ' St').replace(/ Avenue$/, ' Ave').replace(/ Center for the Performing Arts$/, '');
}

const plain = (n: string) => !!n && !VAGUE.test(n) && !QUIET.test(n) && !HUSHED.test(n);

export function placeOf(all: readonly Exchange[], p: Pick<Photo, 'place' | 'tags'>, a: Around = {}): Where {
  const snaps = all.filter((x) => x.on === 'snap');
  const given = (p.place ?? '').trim();
  const named = (n: string) => snaps.filter((x) => x.at?.test(n));
  const kindOf = (tag: string | undefined, shown: boolean) => (tag ? snaps.filter((x) => !x.at && x.tag === tag && (shown || !needs(x).place)) : []);
  const here = a.here ?? (given ? [given] : []);
  const found = (n: string, matches: Exchange[]): Where => ({ label: casual(n), matches, hushed: false, vague: false });

  const hush = here.find((n) => HUSHED.test(n));
  if (hush || a.kind === 'hospital') return { label: hush ?? given, matches: [], hushed: true, vague: false };

  const own = here.includes(given);
  if (own) {
    const m = named(given);
    if (m.length) return found(given, m);
    const t = kindOf(a.trade, plain(given));
    if (t.length) return found(given, t);
  }
  for (const n of here) { const m = named(n); if (m.length) return found(n, m); }
  let best: [string, number, Exchange[]] | undefined;
  for (const [n, d] of a.near ?? []) {
    const m = named(n).filter((x) => d <= (x.near ?? NEAR));
    if (m.length && (!best || d < best[1])) best = [n, d, m];
  }
  if (best) return found(best[0], best[2]);

  const close = own || (a.near ?? []).some(([n, d]) => n === given && d <= LOOSE);
  const local = a.trade === 'private' ? undefined : own && plain(given) ? given : here.find(plain);
  const shown = local ?? (close && plain(given) && a.trade !== 'private' ? given : a.street && plain(a.street) ? a.street : undefined);
  for (const tag of [...(p.tags ?? []).filter((t) => !MOODS.has(t)), a.trade, a.kind]) {
    const m = kindOf(tag, !!local);
    if (m.length) return { label: local ? casual(local) : 'campus', matches: m, hushed: false, vague: !local };
  }
  return { label: shown ? casual(shown) : 'campus', matches: [], hushed: false, vague: !shown };
}
