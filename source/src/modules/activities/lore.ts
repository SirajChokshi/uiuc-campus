import type { Building, Flavor, XZ } from '../../core/data.ts';
import { dist } from './graph.ts';
import { text } from './menu.ts';
import { namesOf, type Shop, type Site, type Sites } from './sites.ts';

const TIMES: [RegExp, [number, number], string][] = [
  [/late.?night|after.?midnight|overnight/, [22, 4], 'late at night'],
  [/dawn|sunrise|early/, [5, 9], 'at dawn'],
  [/morning|breakfast/, [5.5, 12], 'in the morning'],
  [/noon|lunch|midday/, [11, 14], 'around midday'],
  [/afternoon/, [11.5, 18], 'in the afternoon'],
  [/dusk|sunset|golden/, [16.5, 20], 'around sunset'],
  [/evening|dinner/, [16.5, 23], 'in the evening'],
  [/night|dark/, [19.5, 4], 'at night'],
  [/^day|daytime|daylight/, [7, 19], 'during the day'],
];
const GROUPS: [string, RegExp][] = [
  ['Traditions', /tradition|custom|ritual|legend/], ['Places', /spot|place|landmark/], ['History', /histor/],
  ['Sports and school spirit', /sport/], ['Events', /event|festival/], ['Food and drink', /food|drink/],
  ['After dark', /nightlife/], ['Sounds', /sound|music|song/], ['Local talk', /slang|saying|talk/],
  ['Through the year', /season|weather/],
];
export const groupNames = [...GROUPS.map(([g]) => g), 'Daily life'];

const ROWDY = /binge|underage|j[äa]germeister|shot specials|drinking illini|illiniwek/i;

export interface Lore {
  id: string;
  name: string;
  kind: string;
  group: string;
  text: string;
  when: string;
  months: number[];
  hours?: [number, number];
  time: string;
  site?: Site;
  reach: number;
  shop?: Shop;
}

export const parseTime = (t: unknown) => { const s = text(t).toLowerCase(); return s && s !== 'any' ? TIMES.find(([re]) => re.test(s)) : undefined; };
export function inHours(h: readonly [number, number] | undefined, hour: number) {
  if (!h) return true;
  const t = ((hour % 24) + 24) % 24;
  return h[0] < h[1] ? t >= h[0] && t < h[1] : t >= h[0] || t < h[1];
}
export const hourText = (h: number) => { const m = Math.round((h % 1) * 60), w = Math.floor(h) % 24; return `${w % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${w < 12 ? 'AM' : 'PM'}`; };
export const inSeason = (l: Lore, months: readonly number[]) => !l.months.length || months.some((m) => l.months.includes(m));
const BREAK = /(?<=[.!?]["”’)]?)(?<!\b(?:St|Jr|Sr|Dr|Mt|No|vs|[A-Za-z])\.|\ba\.m\.|\bp\.m\.)\s+(?=["“‘A-Z0-9])/;
export const sentences = (s: string) => s.split(BREAK);
export function gist(s: string) {
  let out = '';
  for (const t of sentences(s)) { if (out.length > 60 || (out && out.length + t.length > 190)) break; out += (out ? ' ' : '') + t; }
  return out;
}

export class Almanac {
  readonly all: Lore[] = [];
  readonly placed: Lore[];
  readonly loose: Lore[];
  private byId = new Map<string, Lore>();

  constructor(sites: Sites) {
    const data = sites.data, list: Flavor[] = Array.isArray(data.flavor) ? data.flavor : [];
    if (list.length) {
      const shops = new Map(sites.shops.map((s) => [s.business.id, s]));
      const firms = new Map((data.businesses ?? []).map((b) => [b.id, b]));
      const marks = new Map(sites.landmarks.filter((l) => l.buildingId).map((l) => [l.buildingId!, l]));
      const named = new Map<string, Building[]>();
        for (const b of sites.buildings) for (const n of namesOf(b)) named.set(n, [...(named.get(n) ?? []), b]);
      const lookup = (place: string, at?: XZ) => {
        const k = place.toLowerCase(), cost = (b: Building) => (b.name?.toLowerCase() === k ? 0 : 500) + (at ? dist(at, b.polygon[0][0]) : 0);
        const id = sites.named(place)?.buildingId;
        return (id && sites.geo.buildings.get(id)) || [...(named.get(k) ?? [])].sort((m, n) => cost(m) - cost(n))[0];
      };
      for (const f of list) {
        const id = text(f?.id), name = text(f?.name), body = text(f?.description);
        if (!id || !name || !body || this.byId.has(id) || f.provenance?.status === 'inferred' || ROWDY.test(`${name} ${body}`)) continue;
        const kind = text(f.kind).toLowerCase(), place = text(f.place), t = parseTime(f.timeOfDay);
        const shop = f.businessId ? shops.get(f.businessId) : undefined, firm = f.businessId ? firms.get(f.businessId) : undefined;
        const at = Array.isArray(f.at) && f.at.length >= 2 && f.at.every(Number.isFinite) && sites.inBounds(f.at) ? f.at : firm?.at;
        const b: Building | undefined = (f.buildingId && sites.geo.buildings.get(f.buildingId)) || (firm && sites.buildingOf(firm)) || (place && lookup(place, at)) || (at && sites.solidAt(at[0], at[1]));
        const label = place || shop?.business.name || b?.name || name;
        let site: Site | undefined, reach = 28;
        if (shop) { site = { ...sites.shopSite(shop), name: label }; reach = 16; }
        else if (b && b.polygon?.[0]) {
          const s = marks.get(b.id) ?? sites.building(b, 6, at);
          if (s) { site = { ...s, name: label, fact: undefined }; reach = Math.min(130, s.size * 1.3 + 18); }
        } else if (at) {
          const near = sites.landmarks.find((l) => dist(l.center, at) < 15 || dist(l.at, at) < 12 || l.name === place) ?? (place ? sites.named(place) : undefined);
          site = near ? { ...near, name: label, fact: undefined } : { id: `lore:${id}`, name: label, at: sites.open(at), center: at, size: 10 };
          if (/^[^,]*(quad|grove|downtown|\bpark\b|arboretum| & )/i.test(place) || /street,/i.test(place)) reach = /downtown/i.test(place) ? 120 : 60;
        } else if (place) site = sites.named(place) ?? sites.landmarks.find((l) => l.name.toLowerCase() === place.toLowerCase());
        const l: Lore = {
          id, name, kind, group: GROUPS.find(([, re]) => re.test(kind))?.[0] ?? 'Daily life', text: body,
          when: text(f.when),
          months: Array.isArray(f.months) && f.months.length < 12 ? f.months.filter((m) => m >= 1 && m <= 12) : [],
          hours: t?.[1], time: t?.[2] ?? '', site, reach, shop,
        };
        this.all.push(l); this.byId.set(id, l);
      }
    }
    this.placed = this.all.filter((l) => l.site);
    this.loose = this.all.filter((l) => !l.site);
  }

  find(re: RegExp, placed = false) { return (placed ? this.placed : this.all).find((l) => re.test(l.id)) ?? (placed ? this.placed : this.all).find((l) => re.test(l.name)); }
  near(l: Lore, p: XZ) { return !!l.site && (dist(l.site.center, p) < l.reach || dist(l.site.at, p) < 18); }
  ofShop(s: Shop) { return this.placed.filter((l) => l.shop === s); }
  about(s: Site) {
    const rank = (l: Lore) => ['Places', 'History', 'Traditions', 'Sports and school spirit', 'Sounds'].indexOf(l.group) + 1 || 9;
    return this.placed.filter((l) => (!!s.buildingId && !l.shop && l.site!.buildingId === s.buildingId) || l.site!.id === s.id || (!l.shop && dist(l.site!.center, s.center) < 25) || (!l.site!.buildingId && !s.buildingId && l.site!.name === s.name)).sort((a, b) => rank(a) - rank(b));
  }
}
