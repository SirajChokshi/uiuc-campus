import type { Building, Business, XZ } from '../../../core/data.ts';
import { centroid, ringArea, yawForward } from '../../../core/geo.ts';
import { FOOD } from '../goods.ts';
import { dist } from '../graph.ts';
import { LANDMARKS, SOLEMN, UNSUITABLE } from '../landmarks.ts';
import { isClassroom, type Shop, type Site, type Sites } from '../sites.ts';
import type { Curbs, Kerb } from './curbs.ts';
import { openMask, roleIndex, ROLES, type Role } from './demand.ts';
import type { Net, Snap } from './net.ts';
import { chunks, finish, Job, type Steps } from './slices.ts';

export interface Place {
  id: number;
  name: string;
  role: number;
  at: XZ;
  fame: number;
  pull: number;
  open: number;
  errand: number;
  lively: boolean;
  spare: boolean;
  building?: Building;
  business?: Business;
  door?: XZ;
  site?: Site;
  snap?: Snap | null;
  kerb?: Kerb | null;
  alt?: Kerb | null;
}

const NO_RIDE = /hydrogen|liquefier|police|jail|shelter|funeral|mortuar|cemetery|hospital|counsel|clinic|emergency|church|chapel|nuclear|radiation|connector$|^Z(-\d)? Building|pavilion$/i;
const DULL = /annex|office|services|comput|survey|research|admin|admissions|records|safety|#|[A-Z] & [A-Z]$|fabricat|testing|facilit(y|ies)$|headhouse|greenhouse|radiation|nuclear/i;
const UNFIT = /crisis|rehab|hospice|child|girls rock|special education|wolfe school|academy$|nursery|safe house|catholic|newman center|chabad|hillel|jewish|channing|koinonia|ministr|mosque|temple$|synagogue|fire (station|service)|firemanship|^FSI|burn building|training|gatehouse|kiln|growth chamber|farms? lab| - |wildlife|meat science|supervisor|manager's|herdsman|president's house|realty|propert(y|ies)|management|leasing|development|university group|brinkmeyer|clarklindsey|senior living|trailer|tomb|soup kitchen|carle (health|foundation|center)|guest house|psychic|smoke shop|tobacco|vape|cannabis|dispensary|adult|pawn|axe|liquor|mattress|jewel|former |senior citizens|east wing|cattle bank|core lab|life home|dry processing|biological control|entomology|steel building|potters|philanthropy| \/ /i;

const KNOWN: [number, string][] = [
  [2, "Activities and Recreation Center|Campus Recreation Center East|Illinois Terminal|Campus Instructional Facility|Electrical and Computer Engineering Building|Virginia Theatre|Orpheum"],
  [1.3, "Ice Arena$|Huff Hall$|Davenport Hall$|Wohlers Hall$|Illini Union Bookstore$|Funk Library$|Urbana Free Library$|Champaign Public Library$|City Building$|The Station Theatre$|Art Theater$|Yeh Student Center$|Ikenberry Dining$|Allen Hall$|Bromley Hall$|Illini Tower$|Weston Hall$|Nugent Hall$|Hendrick House$|EnterpriseWorks$|The Inman$|One Main$|Carle Park$|Crystal Lake Park$|Illini Grove$"],
  [1.3, "Everitt Laboratory$|Loomis Laboratory of Physics$|Digital Computer Laboratory$|Psychology Building$|Turner Hall$|Gregory Hall$|English Building$|Natural History Building$|Temple Hoyne Buell Hall$|Smith Memorial Hall$|David Kinley Hall$|Harding Band Building$|National Center for Supercomputing Applications$"],
  [1.2, "KAMS|Joe's Brewery|Legends|Murphy's Pub|The Red Lion|Brothers Bar|Illini Inn|Green Street Caf|Espresso Royale|Cocomero|BrewLab|Caffe Paradiso|D.P. Dough|Papa Del's|Mia Za's$|Merry Ann's|Jupiter's|Black Dog|Rose Bowl Tavern|Fernie|The Old Sipyard|Seven Saints|Big Grove|Insomnia Cookies|Target$|Niemanns|Cracked$|Fat Sandwich|Burrito King$|Courier Cafe|The Bread Company|Raising Cane|Chipotle|Noodles & Company|HERE Champaign|The Dean|Hub Champaign|Latitude"],
  [1.2, "Shawarma Joint|Signature Grill|Jurassic Grill|Mid Summer Lounge|Ye Olde Donut|Strawberry Fields|Mad Goat|Chophouse on Main|Manzella|Siam Terrace|Jerusalem|Potbelly|Jimmy John's|Golden Harbor|Oozu|Cravings|Boneyard Boulders|Jane Addams Book|Village Roots|Jos. Kuhn|Bohemia$|Scott Park|Washington Park"],
];
const plain = (name: string) => name.toLowerCase().replace('theater', 'theatre');
let fame: Map<string, { head: string; whole: boolean; f: number }[]> | undefined;
function fameOf(name: string) {
  if (!fame) {
    fame = new Map();
    for (const [f, list] of KNOWN) for (const e of list.split('|')) {
      const whole = e.endsWith('$'), head = plain(whole ? e.slice(0, -1) : e), k = head.slice(0, 3), l = fame.get(k);
      if (l) l.push({ head, whole, f }); else fame.set(k, [{ head, whole, f }]);
    }
  }
  const n = plain(name), l = fame.get(n.slice(0, 3));
  if (l) for (const e of l) if (e.whole ? n === e.head : n.startsWith(e.head)) return e.f;
  return n.endsWith('college of law') || n.includes('ikenberry dining') ? 1.3 : 0;
}

function tidy(name: string) {
  if (name.endsWith(')')) name = name.replace(/\s*\([\d,\s–-]+\)$/, '').replace(/\s*\([A-Z]{2,5}\)$/, '');
  if (name.startsWith('University of Illinois College')) name = name.slice(23);
  if (name.includes(' Apartments: ')) name = name.replace(/ Apartments: .*$/, ' Apartments');
  return name.trim();
}
function slug(name: string) {
  const n = name.toLowerCase().replace('theater', 'theatre');
  let out = '';
  for (let i = 0; i < n.length; i++) { const c = n.charCodeAt(i); if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) out += n[i]; }
  return out;
}

const COMPASS: Record<string, string> = { North: 'N', South: 'S', East: 'E', West: 'W' };
const SUFFIX: Record<string, string> = { Street: 'St', Avenue: 'Ave', Drive: 'Dr', Road: 'Rd', Boulevard: 'Blvd', Court: 'Ct', Place: 'Pl' };
export function shortStreet(s: string) {
  const w = s.split(' ');
  if (w.length < 2) return s;
  const i = /^\d/.test(w[0]) ? 1 : 0;
  if (w.length > i + 1 && w[i + 1] && Object.hasOwn(COMPASS, w[i])) w[i] = COMPASS[w[i]];
  const last = w[w.length - 1];
  if (Object.hasOwn(SUFFIX, last)) w[w.length - 1] = SUFFIX[last];
  return w.join(' ');
}

const SKIP_KINDS = new Set(['utility', 'parking', 'greenhouse', 'garage', 'religious', 'medical', 'hospital', 'shed']);

const MAYBE = /terminal|train station|amtrak|store|dining|food service/i;

function roleOfBuilding(b: Building, name: string): Role | null {
  const k = b.kind ?? '';
  if (/terminal|train station|amtrak/i.test(name)) return 'transit';
  if (/bookstore|book ?store/i.test(name)) return 'shop';
  if (/dining (hall|center)|food service/i.test(name) || k === 'dining') return /food service|programs/i.test(name) ? null : 'food';
  if (/dorm|residen|apartment|fraternity|sorority|greek/.test(k)) return /lounge building|media building|traction building|kuhn|distillery|dark matter/i.test(name) ? null : 'home';
  if (k === 'house') return /co-?op/i.test(name) ? 'home' : null;
  if (/hotel|motel/.test(k)) return 'stay';
  if (/library/.test(k)) return /library$/i.test(name) ? 'study' : null;
  if (/stadium|arena/.test(k)) return 'fun';
  if (/theat(er|re)|performing arts|auditorium|museum|japan house|city center|venue|community center for the arts|ice arena|gallery/i.test(name)) return 'fun';
  if (/recreation|gymnasium|fitness|boulders|ice rink|athlet/i.test(name) || /athlet/.test(k)) return 'gym';
  if (/city building|city hall|courthouse/i.test(name)) return 'work';
  if (/academic|university|college|classroom|educat|lecture/.test(k)) return 'campus';
  if (/cultur|venue|museum/.test(k)) return 'fun';
  if (/office|civic|public/.test(k)) return 'work';
  return null;
}

const TRADES = new Set(['bar', 'pub', 'nightclub', 'cafe', 'coffee', 'dessert', 'ice_cream', 'bakery', 'restaurant', 'fast_food', 'campus_dining', 'convenience', 'grocery', 'supermarket', 'pharmacy', 'liquor', 'fitness', 'gym', 'hotel', 'entertainment', 'apartments', 'service', 'store', 'books', 'clothes', 'electronics']);

function roleOfBusiness(b: Business, shop?: Shop): { role: Role; errand: number } | null {
  const c = (b.category ?? '').toLowerCase();
  if (!shop && !TRADES.has(c)) return null;
  const sub = `${b.subcategory ?? ''}`.toLowerCase();
  if (/concession|food truck|hospital|clinic|church|catering|stadium club|wedding|banquet|photo booth|production brewery|video gaming|kombucha|appointment/.test(sub) || b.storefront === 'mobile') return null;
  if (/by appointment|appointment only/i.test(b.hours ?? '')) return null;
  switch (c) {
    case 'bar': case 'pub': case 'nightclub': return { role: 'bar', errand: 0 };
    case 'cafe': case 'coffee': return { role: 'cafe', errand: 3 };
    case 'dessert': case 'ice_cream': case 'bakery': return { role: 'cafe', errand: 2.2 };
    case 'restaurant': return { role: 'food', errand: /diner|pizz|takeout|deli|sandwich|breakfast/.test(sub) ? 1.2 : 0.7 };
    case 'fast_food': return { role: 'food', errand: /delivery/.test(sub) && !/carryout/.test(sub) ? 0.5 : 1.6 };
    case 'campus_dining': return /dining/.test(sub) || shop?.kind === 'dining' ? { role: 'food', errand: 0.3 } : /cafe/.test(sub) ? { role: 'cafe', errand: 2 } : { role: 'food', errand: 1 };
    case 'convenience': return { role: 'shop', errand: 3 };
    case 'grocery': case 'supermarket': return { role: 'shop', errand: /butcher/.test(sub) ? 0.5 : 2.5 };
    case 'pharmacy': return { role: 'shop', errand: 2.2 };
    case 'liquor': return /pantry|market/i.test(b.name) ? { role: 'shop', errand: 1.5 } : null;
    case 'fitness': case 'gym': return { role: 'gym', errand: 0 };
    case 'hotel': return { role: 'stay', errand: 0 };
    case 'entertainment': return { role: 'fun', errand: 0 };
    case 'apartments': return /office|management|brokerage|senior|study/.test(sub) ? null : { role: 'home', errand: 0 };
    case 'service': return /post office/.test(sub) ? { role: 'shop', errand: 1.5 } : null;
    case 'store': case 'books': case 'clothes': case 'electronics':
      if (/furniture|jewel|parts|supply/.test(sub)) return null;
      if (/grocery|discount|supermarket|department/.test(sub)) return { role: 'shop', errand: 2.5 };
      if (!sub || /book|comic|record|game|gift|florist|flower|apparel|cloth|fashion|boutique|thrift|lifestyle|skate|music|electronics|tea|art gallery|pet/.test(sub)) return { role: 'shop', errand: /book|gift|flor|flower|game|lifestyle/.test(sub) || !sub ? 1.2 : 0.6 };
      return null;
  }
  if (shop) return FOOD.has(shop.kind) ? { role: 'food', errand: 1 } : shop.kind === 'coffee' || shop.kind === 'tea' ? { role: 'cafe', errand: 3 } : shop.kind === 'bar' ? { role: 'bar', errand: 0 } : shop.kind === 'general' ? { role: 'shop', errand: 1 } : null;
  return null;
}

function hoursFor(role: Role, name: string) {
  switch (role) {
    case 'work': case 'gym': return openMask(undefined, role);
    case 'park': return openMask('07:00-21:00', role);
    case 'fun': return openMask(/museum|japan house|gallery/i.test(name) ? '10:00-18:00' : /theat|perform|venue|orpheum|city center/i.test(name) ? '13:00-23:00' : '10:00-22:00', role);
    case 'study': return openMask(/public|free/i.test(name) ? '09:00-21:00' : undefined, role);
    default: return 0xffffff;
  }
}

const CELL = 200;
const cellKey = (i: number, j: number) => (i + 1024) * 4096 + j + 1024;

export interface Quarter { name: string; at: XZ; radius: number }

export class Places {
  readonly all: Place[] = [];
  readonly quarters: Quarter[] = [];
  errands: Place[] = [];
  stars: Place[] = [];
  byRole: Place[][] = ROLES.map(() => []);
  private count = 0;
  private cells = new Map<number, Place[]>();
  private named = new Map<string, Place[]>();
  private sites: Sites;
  private net: Net;
  private curbs: Curbs;
  private streets = new Map<number, Place | null>();

  constructor(sites: Sites, net: Net, curbs: Curbs, later = false) {
    this.sites = sites; this.net = net; this.curbs = curbs;
    this.sparing = new Job(this.gatherSpares());
    if (!later) finish(this.build());
  }

  *build(): Steps<Places> {
    yield* this.gather();
    yield;
    this.count = this.all.length;
    for (const p of this.all) this.byRole[p.role].push(p);
    this.errands = this.all.filter((p) => p.errand >= 0.7);
    this.stars = this.all.filter((p) => p.fame >= 1.2 && p.role !== roleIndex('home') && p.role !== roleIndex('shop'));
    yield;
    this.findQuarters();
    return this;
  }

  private add(name: string, role: Role, at: XZ, o: Partial<Place> = {}): Place | null {
    if (!name || !this.sites.inBounds(at, 10)) return null;
    const p: Place = { id: this.all.length, name, role: roleIndex(role), at, fame: o.fame ?? fameOf(name), pull: o.pull ?? 1, open: o.open ?? 0xffffff, errand: o.errand ?? 0, lively: false, spare: !!o.spare, building: o.building, business: o.business, door: o.door, site: o.site };
    if (!p.spare) {
      const k = slug(name), twins = this.named.get(k);
      if (twins?.some((t) => dist(t.at, at) < 220)) return null;
      if (twins) twins.push(p); else this.named.set(k, [p]);
    }
    this.all.push(p);
    const c = cellKey(Math.floor(at[0] / CELL), Math.floor(at[1] / CELL)), l = this.cells.get(c);
    if (l) l.push(p); else this.cells.set(c, [p]);
    return p;
  }

  private *gather(): Steps {
    const S = this.sites, data = S.data, geo = S.geo;
    const used = new Set<string>(), hosted = new Map<string, Business[]>();
    const shops = new Map<string, Shop>();
    yield* chunks(S.shops.length, 200, (i0, i1) => { for (let i = i0; i < i1; i++) shops.set(S.shops[i].business.id, S.shops[i]); });
    const homes = new Set((data.homes ?? []).map((h) => h.buildingId));

    const marks = S.landmarks, anyKnown = marks.filter((l) => l.known).length >= 5;
    const sights: Place[] = [];
    yield* chunks(marks.length, 8, (i0, i1) => { for (let i = i0; i < i1; i++) {
      const l = marks[i], b = l.buildingId ? geo.buildings.get(l.buildingId) : undefined;
      if (NO_RIDE.test(l.name) || SOLEMN.test(l.name)) continue;
      const def = LANDMARKS[l.rank ?? -1];
      if (def?.keepOut) continue;
      if (!b && !l.grounds && (l.rank ?? 99) > 0) continue;
      if (!l.known && anyKnown && /plaza|former|archives/i.test(l.name)) continue;
      let role: Role | null = b ? roleOfBuilding(b, l.name) ?? roleOfBuilding(b, b.name ?? '') : /field|stadium|demirjian/i.test(l.name) ? 'fun' : /quad|alma mater|plaza|court/i.test(l.name) ? 'campus' : 'park';
      if (b && /library/i.test(l.name)) role = 'study';
      if (!b && /library/i.test(l.name)) continue;
      if (b && /commercial|retail/.test(b.kind)) continue;
      if (!role) role = b && /tower/i.test(l.name) ? 'park' : 'fun';
      const fame = l.known ? Math.max(1.5, 3 - (l.rank ?? 20) * 0.06) : anyKnown ? Math.max(0.8, fameOf(l.name)) : Math.max(1.2, 2.5 - i * 0.15);
      const grounds = !b || role === 'park';
      const made = this.add(l.name, role, l.at, { fame, pull: grounds ? 0.6 : 1.5, open: hoursFor(role, l.name), building: b, door: l.at, site: l, errand: role === 'study' ? 0.7 : 0 });
      if (made) { sights.push(made); if (b) used.add(b.id); }
    } });

    const inside = new Map<string, number>();
    const firms = data.businesses ?? [];
    yield* chunks(firms.length, 16, (i0, i1) => { for (let i = i0; i < i1; i++) {
      const b = firms[i];
      if (!b?.name || !b.at) continue;
      const shop = shops.get(b.id), host = shop?.building ?? (b.buildingId ? geo.buildings.get(b.buildingId) : undefined);
      if (host) { const l = hosted.get(host.id); if (l) l.push(b); else hosted.set(host.id, [b]); }
      const kind = roleOfBusiness(b, shop);
      if (!kind || UNFIT.test(b.name) || /hospital|clinic|police|funeral/i.test(b.name)) continue;
      if (host && /hospital|medical|religious|stadium/.test(host.kind)) continue;
      const { role, errand } = kind;
      if (role === 'home' && host && host.name && /dorm|residen/.test(host.kind)) continue;
      if (host && used.has(host.id) && (role === 'fun' || role === 'stay' || role === 'gym' || role === 'shop')) continue;
      const hall = b.category === 'campus_dining' && /dining/.test(b.subcategory ?? '');
      const hidden = /^(interior|upper_floor|basement)$/.test(b.storefront ?? '');
      let fame = fameOf(b.name), pull = 1;
      if (hidden && role !== 'bar') {
        if (host && used.has(host.id)) continue;
        if (role === 'stay' || role === 'fun') continue;
        const n = inside.get(host?.id ?? '') ?? 0;
        if (!hall) {
          if (n >= 2) continue;
          inside.set(host?.id ?? '', n + 1);
        }
        pull = hall ? 1.2 : 0.5;
        if (pull < 1) fame = Math.min(fame, 0.4);
      }
      if (b.flavor) pull *= 1.3;
      if (b.brand && !fame) pull *= 0.7;
      if (role === 'fun' && /escape|museum/i.test(b.subcategory ?? '')) pull *= 0.6;
      let open = role === 'home' || role === 'stay' ? 0xffffff : openMask(b.hours, role);
      if (role === 'fun' && !/\d/.test(b.hours ?? '')) open = hoursFor(role, b.name);
      if (role === 'cafe' && /dessert/.test(b.category) && !/\d/.test(b.hours ?? '')) open = openMask('11:00-23:00', role);
      const made = this.add(tidy(b.name), role, b.at, { fame, pull, open, errand: hidden ? errand * 0.7 : errand, building: host, business: b, door: shop?.at });
      if (made && host && (role === 'fun' || role === 'gym' || role === 'stay' || role === 'shop')
        && (!host.name || b.storefront === 'whole_building' || slug(host.name).includes(slug(b.name).slice(0, 8)))) used.add(host.id);
    } });
    for (const s of S.shops) if (s.business.id.startsWith('dining:') && s.building) {
      if (this.add(s.business.name, 'food', s.at, { open: openMask('07:00-20:00', 'food'), building: s.building, door: s.at, errand: 0.3 })) used.add(s.building.id);
    }

    const real = S.buildings.length > 200;
    const named: Building[] = [];
    yield* chunks(S.buildings.length, 1500, (i0, i1) => { for (let i = i0; i < i1; i++) { const b = S.buildings[i]; if (b.name && !SKIP_KINDS.has(b.kind) && !(real && b.kind === 'commercial' && !MAYBE.test(b.name))) named.push(b); } });
    yield* chunks(named.length, 10, (i0, i1) => { for (let i = i0; i < i1; i++) {
      const b = named[i];
      if (used.has(b.id)) continue;
      const ring = b.polygon[0], name = tidy(b.name!);
      let role = roleOfBuilding(b, name);
      if (!role && (real || !/commercial|retail|mixed/.test(b.kind))) continue;
      if (NO_RIDE.test(name) || SOLEMN.test(name) || UNSUITABLE.test(name) || UNFIT.test(name) || /^building \d+$/i.test(name)) continue;
      const tenants = hosted.get(b.id);
      if (!role) {
        if (tenants) continue;
        role = 'shop';
      }
      if (tenants && role !== 'home' && role !== 'campus' && tenants.some((t) => slug(t.name) === slug(name))) continue;
      if (role === 'home' && tenants?.some((t) => t.category !== 'apartments' && slug(t.name).slice(0, 6) === slug(name).slice(0, 6))) continue;
      const fame = fameOf(name) || (homes.has(b.id) ? 0.6 : 0);
      if (role !== 'home' && !fame && (DULL.test(name) || /^\d/.test(name))) continue;
      if (role === 'fun' && sights.some((q) => name.startsWith(q.name))) continue;
      if (role === 'home' && (/#/.test(name) || /^\d+[- ]\d/.test(name) || (real && /^\d+ [NSEW]\.? /.test(name) && !homes.has(b.id)))) continue;
      if (role === 'work' && !fame) {
        if (real && !/building$|tower$|center$|square$|enterpriseworks/i.test(name)) continue;
        if (/bank|law|insur|housing|multi-purpose|info tech/i.test(name)) continue;
      }
      const area = Math.abs(ringArea(ring)), bulk = Math.min(2, 0.6 + Math.sqrt(area * Math.max(1, b.levels || 1)) / 90);
      let pull = bulk;
      if (role === 'campus') pull *= isClassroom(b) || !real ? 1.6 : /union|student center/i.test(name) ? 2 : 0.5;
      if (role === 'home') pull *= b.kind === 'dorm' ? 1.8 : b.kind === 'house' ? 0.5 : 1;
      if (role === 'home' && /^\d/.test(name)) pull *= 0.7;
      const open = hoursFor(role, name);
      if (role === 'campus' && /house$|studies$|^department|veterans|ymca|cultural/i.test(name)) pull *= 0.5;
      this.add(name, role, centroid(ring), { fame, pull, open, building: b, errand: role === 'study' ? 0.7 : 0 });
    } });

    const spots = data.places ?? [];
    yield* chunks(spots.length, 16, (i0, i1) => { for (let i = i0; i < i1; i++) {
      const p = spots[i];
      if (!p?.at || !p.name) continue;
      if (p.kind === 'station') { if (!this.all.some((q) => q.role === roleIndex('transit') && dist(q.at, p.at) < 200)) this.add(p.name, 'transit', p.at, { door: p.at, fame: 1.5 }); continue; }
      if (!/^(park|garden|attraction)$/.test(p.kind) || UNSUITABLE.test(p.name) || SOLEMN.test(p.name) || NO_RIDE.test(p.name) || /former|plaza|rain garden|legacy|will's|on boneyard|book shop|firefighter/i.test(p.name)) continue;
      if (this.named.has(slug(tidy(p.name))) || sights.some((q) => dist(q.at, p.at) < 60 || q.name.startsWith(p.name))) continue;
      this.add(tidy(p.name), 'park', p.at, { door: p.at, pull: p.kind === 'park' ? 1 : 0.5, open: hoursFor('park', p.name) });
    } });
  }

  private findQuarters() {
    const bar = roleIndex('bar'), bars = this.all.filter((p) => p.role === bar);
    const data = this.sites.data;
    for (const p of data.places ?? []) if (p?.at && /district|neighbo/i.test(p.kind ?? '') && /downtown/i.test(p.name)) {
      const near = bars.filter((b) => dist(b.at, p.at) < 450);
      const at = near.length >= 3 ? mean(near.map((b) => b.at)) : p.at;
      const town = townOf(data.businesses ?? [], at);
      this.quarters.push({ name: /^downtown$/i.test(p.name) && town ? `Downtown ${town}` : p.name, at, radius: 380 });
    }
    const strip = bars.filter((b) => /college|campus/i.test(b.business?.subcategory ?? ''));
    if (strip.length >= 3) {
      const on = strip.filter((b) => /green st/i.test(b.business?.address ?? ''));
      const core = [...(on.length ? on : strip)].sort((m, n) => near(n, strip) - near(m, strip))[0];
      this.quarters.push({ name: on.length >= 2 ? 'Green Street' : `Near ${core.name}`, at: core.at, radius: 0 });
    } else strip.length = 0;
    const left = bars.filter((b) => !this.inQuarter(b.at, strip));
    const groups: Place[][] = [];
    for (const b of left) { const g = groups.find((q) => q.some((o) => dist(o.at, b.at) < 250)); if (g) g.push(b); else groups.push([b]); }
    for (const g of groups.filter((q) => q.length >= 4).sort((a, b) => b.length - a.length)) {
      const at = mean(g.map((b) => b.at)), town = townOf(data.businesses ?? [], at);
      const name = town && !this.quarters.some((q) => q.name === `Downtown ${town}`) ? `Downtown ${town}` : `Near ${g[0].name}`;
      this.quarters.push({ name, at, radius: 300 });
    }
    const lively = new Set([bar, roleIndex('fun'), roleIndex('food')]);
    for (const p of this.all) if (lively.has(p.role)) p.lively = this.inQuarter(p.at, strip);
  }
  private inQuarter(p: XZ, strip: Place[]) {
    return this.quarters.some((q) => q.radius && dist(q.at, p) < q.radius) || strip.some((b) => dist(b.at, p) < 220);
  }

  readonly sparing: Job<void>;
  addSpares() {
    if (this.sparing.done) return false;
    this.sparing.get();
    return true;
  }
  private *gatherSpares(): Steps {
    const every = this.sites.buildings.length > 200 ? 6 : 1;
    let n = 0;
    const list = this.sites.buildings;
    yield* chunks(list.length, 500, (i0, i1) => {
      for (let i = i0; i < i1; i++) {
        const b = list[i];
        if (b.name || !b.address || (b.kind !== 'house' && b.kind !== 'residential' && b.kind !== 'apartments') || n++ % every || !/^\d/.test(b.address)) continue;
        const comma = b.address.indexOf(',');
        this.add(shortStreet(comma < 0 ? b.address : b.address.slice(0, comma)), 'home', b.polygon[0][0], { building: b, spare: true, pull: 0.5, fame: 0 });
      }
    });
  }

  around(p: XZ, r: number, out: Place[] = []): Place[] {
    out.length = 0;
    const r2 = r * r;
    for (let i = Math.floor((p[0] - r) / CELL), i1 = Math.floor((p[0] + r) / CELL); i <= i1; i++)
      for (let j = Math.floor((p[1] - r) / CELL), j1 = Math.floor((p[1] + r) / CELL); j <= j1; j++) {
        const l = this.cells.get(cellKey(i, j));
        if (l) for (const q of l) { const dx = q.at[0] - p[0], dz = q.at[1] - p[1]; if (dx * dx + dz * dz <= r2) out.push(q); }
      }
    return out;
  }

  snapOf(p: Place): Snap | null {
    if (p.snap === undefined) {
      const doors = p.door ? undefined : p.building?.entrances, from = p.door ?? (doors?.find((e) => e?.main && e.at) ?? doors?.[0])?.at ?? p.at;
      p.snap = this.curbs.guessNear(from, 220);
    }
    return p.snap;
  }

  kerbOf(p: Place): Kerb | null { return p.kerb !== undefined ? p.kerb : finish(this.seek(p)); }
  *seek(p: Place): Steps<Kerb | null> {
    if (p.kerb !== undefined) return p.kerb;
    const b = p.building, ring = b?.polygon[0];
    const anchors: [XZ, number][] = [];
    if (p.door) anchors.push([p.door, 0]);
    if (b && ring) {
      const doors = this.sites.entrances(b).filter((e) => e.door !== 'overhead');
      const fixed = p.door && !p.site;
      if (!fixed) {
        const sorted = doors.length > 1 ? [...doors].sort((m, n) => Number(!!n.main) - Number(!!m.main)) : doors;
        for (const e of sorted.slice(0, 4)) anchors.push([e.at, e.main ? 0 : 8]);
      }
      if (!fixed || !p.door) {
        const c = p.site?.center ?? p.at, size = p.site?.size ?? Math.sqrt(Math.abs(ringArea(ring)) / Math.PI);
        for (const h of this.net.near(c, Math.min(260, size + 120), !this.curbs.onlyMinor()).slice(0, 2)) anchors.push([edgeNear(ring, [h.x, h.z]), fixed ? 15 : 18]);
      }
    } else if (!p.door) anchors.push([p.at, 0]);
    yield;
    let best: Kerb | null = null, low = Infinity, from: XZ = p.at;
    const reach = p.fame >= 1.5 || p.site ? 200 : 130;
    const tried: XZ[] = [];
    for (const [a, extra] of anchors) {
      if (best && (extra > low || tried.some((t) => dist(t, a) < 15))) continue;
      tried.push(a);
      const k = yield* this.curbs.search(a, reach);
      if (!k) continue;
      const v = Math.hypot(k.snap.x - a[0], k.snap.z - a[1]) + k.cost + extra;
      if (v < low) { low = v; best = k; from = a; }
      if (low < 40 || tried.length >= 4) break;
    }
    if (!best && (p.fame >= 1 || this.count < 60)) {
      const a = anchors[0]?.[0] ?? p.at;
      best = yield* this.curbs.search(a, reach + 60, true); from = a;
    }
    if (best) this.doors.set(p.id, from);
    return (p.kerb = best);
  }

  altOf(p: Place): Kerb | null {
    if (p.alt !== undefined) return p.alt;
    p.alt = null;
    const k = this.kerbOf(p), b = p.building;
    if (!k || !b || (p.door && !p.site) || Math.abs(ringArea(b.polygon[0])) < 1500) return null;
    const c = p.site?.center ?? p.at, chain = this.net.schain[k.snap.seg];
    const here: XZ = [k.snap.x, k.snap.z], walk = dist(here, edgeNear(b.polygon[0], here));
    let low = Infinity;
    for (const h of this.net.near(c, 220, !this.curbs.onlyMinor()).slice(0, 6)) {
      if (this.net.schain[h.seg] === chain) continue;
      const e = edgeNear(b.polygon[0], [h.x, h.z]);
      if (dist(e, [h.x, h.z]) > Math.max(60, walk + 30)) continue;
      const o = this.curbs.spot(this.net.schain[h.seg], this.net.along(h)) ?? this.curbs.spot(this.net.schain[h.seg], this.net.along(h) + 15);
      if (!o || dist([o.snap.x, o.snap.z], here) < 50) continue;
      const v = dist([o.snap.x, o.snap.z], e) + o.cost;
      if (v < low) { low = v; p.alt = o; }
    }
    return p.alt;
  }
  private doors = new Map<number, XZ>();

  doorOf(p: Place, k: Kerb, curb: XZ): XZ {
    const S = this.sites, mid: XZ = [k.snap.x, k.snap.z];
    const d = dist(mid, curb) || 1, nx = (curb[0] - mid[0]) / d, nz = (curb[1] - mid[1]) / d;
    const walkable = (q: XZ) => !S.blocked(q, 0.4) && !S.onRoadway(q) && S.clearLine(curb, q) && !S.fenced(curb, q);
    const sameSide = (q: XZ) => (q[0] - curb[0]) * nx + (q[1] - curb[1]) * nz > 3;
    const goals: XZ[] = [];
    const own = this.doors.get(p.id);
    if (p.building) {
      for (const e of S.entrances(p.building)) {
        if (e.door === 'overhead' || dist(e.at, curb) > 70) continue;
        const [fx, fz] = yawForward(e.yaw ?? 0);
        goals.push([e.at[0] + fx * 2, e.at[1] + fz * 2]);
      }
      goals.sort((m, n) => dist(m, curb) - dist(n, curb));
    }
    if (p.door && !p.site) goals.unshift(p.door);
    for (const g of goals.slice(0, 4)) if (dist(g, curb) < 70 && dist(g, curb) > 4 && sameSide(g) && walkable(g)) return g;
    const aim = own ?? p.at, ax = aim[0] - curb[0], az = aim[1] - curb[1], al = Math.hypot(ax, az) || 1;
    let ux = nx, uz = nz;
    if (sameSide(aim)) { ux = nx + ax / al; uz = nz + az / al; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
    for (const [vx, vz] of [[ux, uz], [nx, nz], [-nz, nx], [nz, -nx]]) for (const r of [14, 10, 7, 5]) {
      const q: XZ = [curb[0] + vx * r, curb[1] + vz * r];
      if (walkable(q) && !this.curbs.cluttered(q, 0.3)) return q;
    }
    return [curb[0] + nx * 0.5, curb[1] + nz * 0.5];
  }

  onStreet(c: number, lax = false, slot = 0): Place | null {
    const id = (c * 2 + (lax ? 1 : 0)) * 4 + slot;
    const had = this.streets.get(id);
    if (had !== undefined) return had;
    const L = this.net.chainLen[c];
    let k: Kerb | null = null;
    for (const f of slot ? [[0, 0.25, 0.75, 0.1][slot]] : [0.5, 0.35, 0.65, 0.2, 0.8]) if ((k = this.curbs.spot(c, L * f, lax))) break;
    let p: Place | null = null;
    if (k) {
      const at: XZ = [k.snap.x, k.snap.z];
      const street = k.street ?? this.sites.streetAt(at);
      p = { id: -1 - id, name: street ? shortStreet(street) : 'Nearby corner', role: roleIndex('street'), at, fame: 0, pull: 1, open: 0xffffff, errand: 0, lively: false, spare: true, snap: k.snap, kerb: k };
    }
    this.streets.set(id, p);
    return p;
  }
}

const mean = (pts: XZ[]): XZ => [pts.reduce((t, p) => t + p[0], 0) / pts.length, pts.reduce((t, p) => t + p[1], 0) / pts.length];
const near = (b: Place, all: Place[]) => all.filter((o) => dist(o.at, b.at) < 200).length;
function townOf(list: Business[], at: XZ) {
  for (const b of list) if (b?.address && b.at && dist(b.at, at) < 200) { const t = /,\s*([A-Za-z .]+),\s*[A-Z]{2}\b/.exec(b.address)?.[1]; if (t) return t.trim(); }
  return '';
}

function edgeNear(ring: XZ[], p: XZ): XZ {
  let best = ring[0], low = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)), x = a[0] + dx * t, z = a[1] + dz * t, d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
    if (d < low) { low = d; best = [x, z]; }
  }
  return best;
}
