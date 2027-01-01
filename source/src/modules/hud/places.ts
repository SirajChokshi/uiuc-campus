import { playBounds } from '../../cutover/build-bounds.ts';
import type { Area, Building, Business, Flavor, Home, Provenance, TransitRoute, TransitStop, XZ } from '../../core/data.ts';
import { ringArea, yawFromDir } from '../../core/geo.ts';
import type { Ctx } from '../../core/types.ts';
import { actShown, markShown } from './peaceful-hud/block.ts';
import { DETAILED, lean, parks } from './njobs/kinds.ts';
import { asking } from './nprompt/errands.ts';
import { tidyHits } from './nprompt/tidy.ts';
import type { ActivityInfo } from '../activities/api.ts';
import { activityEmblem, businessStyle, groundIcon } from './nhome/emblems.ts';
import { Arrivals, type Arrival, type Goal } from './arrival.ts';
import { MAP } from './atlas.ts';
import { Later } from './move-cam/later.ts';
import { annexOf, AUTHORED, businessOf, likeness, nicknamesOf, sameAs, venues, type Way } from './authored.ts';
import { addressesOf, addressQuery, addressScore, addressText, byFame, hasWord, onMenu, shopKinds, siteKinds, garageCode, garageRank, lotQuery, lots, lotScore, sameAddress, type Address, type Lot } from './lookup.ts';
import { activityKind } from './catalog.ts';
import { color, kindStyle } from './dom.ts';
import { InteriorIndex } from './hillclimb/stspawn-index.ts';
import { placeless } from './nsave/anywhere.ts';
import type { Marker } from './api.ts';
import { siteLabel } from './nhome/sitelabel.ts';
import { businessAbout, hostFinder, lore, orderFlavor, type About } from './flavor.ts';
import { dist, FILLER, groupLines, isJunkName, isLotCode, isMinorName, isNotable, isXZ, money, named, plainName, labelPoint, linesByStop, pretty, ROAD_RANK, score, searchKey, shortAddress, shortStreet, stopGroup, streetAnchors, tokens, validPoly, type Line, type StreetAnchor } from './util.ts';

export type Category = 'landmark' | 'home' | 'activity' | 'marker' | 'building' | 'business' | 'transit' | 'street' | 'area' | 'point' | 'interior';

export interface Spot {
  id: string;
  cat: Category;
  name: string;
  detail: string;
  at: XZ;
  icon: string;
  color: string;
  glyph?: string;
  weight: number;
  building?: Building;
  home?: Home;
  activity?: ActivityInfo;
  stop?: TransitStop;
  hours?: string;
  notes?: string;
  prov?: Provenance;
  yaw?: number;
  moving?: () => XZ;
  done?: boolean;
  key?: ReturnType<typeof searchKey>;
  indoor?: boolean;
  quiet?: boolean;
  addresses?: Address[];
  found?: string;
  lot?: Lot;
  area?: Area;
  sight?: string;
  kinds?: Set<string>;
  otherNames?: string[];
  aka?: string;
  interior?: { id: string; doors: Way[]; tenant: boolean };
}

const plainAddress = (s: Spot) => s.cat !== 'business' && !s.building?.name && !!s.addresses;
const BUS = new Set(['bus stop']);
const merge = (a: Address[] = [], b: Address[] = []) => [...a, ...b.filter((x) => !a.some((o) => sameAddress(o, x)))];
const strings = (l: unknown) => (Array.isArray(l) ? l.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim()) : []);
const centre = (n: string) => /\bcentre\b/i.test(n);
const joined = (s: string) => tokens(s).join(' ');
const halves = (n: string) => /^(.{6,}?\s(?:Building|Hall|Library|Center|Museum|Gallery))\s+(?:and|&)\s+(\S.{10,}?\s(?:Building|Hall|Library|Center|Museum|Gallery))$/.exec(n)?.slice(1) ?? [];
function addNames(s: Spot, names: string[]) {
  s.otherNames = [...new Set([...(s.otherNames ?? []), ...names])];
  s.key = searchKey({ name: s.name, extra: s.key!.extra.join(' '), aliases: [...s.key!.aliasJoined, ...names] });
}
const nicknames = (n: string) => [...(Object.hasOwn(ALIASES, n) ? ALIASES[n] : []), ...nicknamesOf(n)];

export const CATEGORIES: [Category | 'all', string][] = [['all', 'All'], ['interior', 'Interiors'], ['landmark', 'Landmarks'], ['home', 'Homes'], ['activity', 'Activities'], ['building', 'Buildings'], ['business', 'Food & shops'], ['transit', 'Bus stops']];

const isRegion = (kind: string) => /district|neighbo|suburb|region|area|quarter|zone/i.test(kind);
const KIND: Record<string, string> = { residential: 'Apartments', dorm: 'Residence hall', cafe: 'Café', sports_centre: 'Sports', grass: 'Green space', construction: 'Construction site', parking: 'Parking', fitness: 'Gym', campus_dining: 'Campus dining', auto: 'Auto' };
const kindName = (k: string | undefined, fallback: string) => (k && Object.hasOwn(KIND, k) ? KIND[k] : k && k !== 'other' ? pretty(k) : fallback);
const ALIASES: Record<string, string[]> = {
  'Activities and Recreation Center': ['ARC'], 'State Farm Center': ['Assembly Hall'],
  'Literatures, Cultures & Linguistics Building': ['LCLB', 'Foreign Languages Building'], 'Materials Science & Engineering Building': ['MSEB'],
  'Disability Resources and Educational Services': ['DRES'], 'Holonyak Micro and Nanotechnology Laboratory': ['HMNTL'], 'Funk Library': ['ACES Library'], 'Electrical and Computer Engineering Building': ['ECE', 'ECE Building'], 'National Center for Supercomputing Applications': ['NCSA'], 'Krannert Art Museum': ['KAM'],
};
const ICONS: Record<string, number> = { illini_union: 4, memorial_stadium: 2, state_farm_center: 2, altgeld: 1 };
const FOOD = /restaurant|fast_food|cafe|dining|bar|dessert|coffee/;
const QUIET = /^(office|apartments|service|auto)$/;
const INDOOR = /interior|upper_floor|basement|kiosk/;
const BUILDING_BIAS: Record<string, number> = { academic: 0.6, library: 1, dorm: 0.4, dining: 0.6, stadium: 0.5, arena: 0.5, commercial: -0.5, residential: -0.8, religious: -0.3, house: -1.2, parking: -1.5, utility: -3 };
const AREA_COLOR: Record<string, string> = { water: '#86b4de', parking: '#9aa4b2', plaza: '#b9b2a4', construction: '#b8a58c' };

const homeDetail = (hm: Home) => { const a = shortAddress(hm.address); return a && a !== shortAddress(hm.name) ? a : hm.tagline || 'Home'; };

const spellsAlias = (t: string[], s: Spot) => t.length > 2 && !!s.otherNames?.some((n) => joined(n).startsWith(t.join(' ')));

function akaFor(t: string[], s: Spot) {
  const own = { ...s.key!, alias: [], aliasJoined: [], aliasRuns: [] };
  if (score(t, own) >= score(t, s.key!)) return undefined;
  const ws = t.filter((w) => !FILLER.has(w));
  return s.otherNames!.find((n) => { const o = tokens(n); return (ws.length ? ws : t).every((w) => o.some((x) => x.startsWith(w))); }) ?? s.otherNames!.find((n) => tokens(n).join('').includes(t.join('')));
}

const alsoIn = (cat: Category | 'all', s: Spot) => (cat === 'building' && s.cat === 'landmark' && !!s.building) || (cat === 'interior' && !!s.interior);
const ASKS_INTERIORS = /^(?:(?:all|detailed|authored|handmade|hand made) )?(?:interi(?:o(?:rs?)?)?|indoors?|inside|enterable|walk in|walkin|(?:can (?:i )?)?(?:enter|go inside|visit)|places to (?:enter|visit|explore))$/;
const FIRST = 30;

export interface Label extends Spot { region: boolean;   short?: string;   slack: number }

export const onDemand = (a: ActivityInfo) => a.dynamic ?? (!!a.color && /^(delivery|taxi|dash|collectibles)$/.test(a.kind));
export const retired = (a: ActivityInfo) => a.kind === 'discovery' || (a.done && (a.kind === 'intro' || a.kind === 'collectibles'));
export function activityIcon(a: ActivityInfo) {
  const i = activityEmblem(a.kind) ?? kindStyle(a.kind).icon;
  return { icon: a.done ? 'check' : i === 'dot' || i === 'home' ? 'star' : i, color: color(a.color, a.done ? '#7d8794' : MAP.objective) };
}

export class Places {
  readonly spots: Spot[] = [];
  readonly streets: StreetAnchor[];
  readonly allLines: Line[];
  lines: Line[];
  served: Map<string, Line[]>;
  liveTransit = false;
  private transitAt = -1;
  readonly stops: Map<string, Spot>;
  readonly byBuilding = new Map<string, Spot>();
  readonly labels: Label[] = [];
  private folded = new Set<Spot>();
  private twins = new Map<string, string>();
  private shops = new Map<string, Business>();
  private details?: { from: unknown; map: Map<string, About> };
  private ctx: Ctx;
  private arrivals?: Arrivals;
  private copies = new Map<string, string>();
  interiors: Spot[] = [];
  private landed?: { s: Spot; at: XZ };
  private fronts?: Map<string, Spot[]>;
  private later = new Later();

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const d = ctx.data, b = playBounds(d.manifest.bounds);
    const inWorld = (p: XZ) => isXZ(p) && p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minZ && p[1] <= b.maxZ;
    const push = (s: Spot, extra = '', label = true, aliases: string[] = [], slack = 0, addr?: unknown[]) => {
      if (!s.name || !inWorld(s.at)) return;
      if (addr) this.later.defer(s, 'addresses', () => addressesOf(...addr));
      const name = s.name, more = `${s.detail} ${extra}`;
      this.later.defer(s, 'key', () => searchKey({ name, extra: more, aliases }), name);
      this.spots.push(s);
      if (label) this.labels.push(this.later.copy(s, { region: false, slack }));
      return s;
    };

    const named = new Map<string, Spot[]>();
    const remember = (s: Spot, k = joined(s.name)) => { named.set(k, [...(named.get(k) ?? []), s]); };
    const known = (name: string, at: XZ, r = 250) => named.get(tokens(name).join(' '))?.find((s) => dist(s.at, at) < r);

    const blds = (d.buildings ?? []).filter((bd) => (bd.name || bd.address || strings(bd.otherAddresses).length) && validPoly(bd)).map((bd) => ({ bd, area: Math.abs(ringArea(bd.polygon[0])) })).sort((p, q) => Number(!!q.bd.landmark) - Number(!!p.bd.landmark) || q.area - p.area);
    const keyed = blds.some((e) => e.bd.landmark);
    for (const { bd, area } of blds) {
      const more = strings(bd.otherAddresses), addr = addressText(bd.address || more[0]), raw = bd.name, at = labelPoint(bd.polygon);
      const otherNames = raw ? strings(bd.otherNames).filter((n) => joined(n) !== joined(raw)) : [];
      const same = raw ? named.get(joined(raw))?.find((o) => dist(o.at, at) < (centre(o.name) === centre(raw) ? 300 : 60)) : undefined;
      if (same) {
        this.byBuilding.set(bd.id, same);
        same.addresses = merge(same.addresses, addressesOf(bd.address, ...more));
        if (otherNames.length) addNames(same, otherNames);
        continue;
      }
      const code = raw && bd.kind === 'parking' ? garageCode(raw) : '';
      const name = code ? `Lot ${code}` : raw || addr;
      const notable = !!raw && (keyed ? !!bd.landmark : isNotable(bd)), minor = !notable && !otherNames.length && (bd.kind === 'utility' || isMinorName(raw ?? ''));
      const bias = Object.hasOwn(BUILDING_BIAS, bd.kind) ? BUILDING_BIAS[bd.kind] : 0;
      const parts = raw ? halves(raw) : [];
      const aliases = [...(raw ? [raw, ...parts].flatMap(nicknames) : []), ...parts, ...otherNames, ...(code && code !== raw ? [raw!] : [])];
      const s = push({
        id: `b:${bd.id}`, cat: notable ? 'landmark' : 'building', name,
        detail: raw ? [bd.kind === 'parking' ? 'Parking garage' : siteLabel(bd, d.businesses, kindName(bd.kind, 'Building')), addr !== name ? addr : ''].filter(Boolean).join(' · ') : 'Address',
        at, icon: bd.kind === 'library' ? 'book' : notable ? 'star' : bd.kind === 'parking' ? 'parking' : raw ? 'building' : 'pin',
        color: notable ? '#a9bdd4' : '#9aa4b2', weight: raw ? Math.log10(area + 10) * 2 + bias + (bd.landmark ? 6 + (Object.hasOwn(ICONS, bd.landmark) ? ICONS[bd.landmark] : 0) : notable || isNotable(bd) ? 1.5 : 0) - (minor ? 3 : 0) : 0.5,
        building: bd, prov: bd.provenance, notes: bd.notes, quiet: !raw || minor, otherNames: otherNames.length ? otherNames : undefined, kinds: raw && !minor ? siteKinds(bd.kind, raw) : undefined,
      }, `${bd.kind} ${bd.address ?? ''}`, !!raw, aliases, 0, [bd.address, ...more]);
      if (!s) continue;
      this.byBuilding.set(bd.id, s);
      if (!raw) continue;
      remember(s);
      for (const n of parts) remember(s, joined(n));
      const short = plainName(name);
      if (short !== name) this.labels[this.labels.length - 1].short = short;
    }
    const areas = (d.areas ?? []).filter((a) => a.name && validPoly(a)).map((a) => ({ a, at: labelPoint(a.polygon), area: Math.abs(ringArea(a.polygon[0])) })).sort((p, q) => q.area - p.area);
    const namedAreas = new Map<string, typeof areas>();
    for (const e of areas) namedAreas.set(tokens(e.a.name!).join(' '), [...(namedAreas.get(tokens(e.a.name!).join(' ')) ?? []), e]);
    for (const p of d.places ?? []) {
      const kind = p.kind ?? '';
      const region = isRegion(kind) && !/way|relation/.test(p.id);
      if (!p.name || !isXZ(p.at) || isJunkName(p.name) || /bleacher|seat/.test(kind) || (!region && p.buildingId && this.byBuilding.has(p.buildingId)) || known(p.name, p.at)) continue;
      const extent = namedAreas.get(tokens(p.name).join(' '))?.find((e) => dist(e.at, p.at) < 600)?.area ?? 0;
      const site = isRegion(kind) && !region, major = !!p.landmark || kind === 'quad' || kind === 'poi', minor = isMinorName(p.name);
      const st = kindStyle(kind), green = /park|garden|quad/.test(kind);
      const weight = region ? 30 : p.landmark ? 12 : kind === 'quad' && p.name === 'Main Quad' ? 16 : kind === 'quad' ? 9.5 : kind === 'landmark' ? 7 : extent ? Math.log10(extent + 10) * 2 - (minor ? 4 : 0) : kind === 'artwork' ? 4.5 : 6;
      const s = push({ id: `p:${p.id}`, cat: major ? 'landmark' : 'area', name: kind === 'station' && !/station|terminal/i.test(p.name) ? `${p.name} Station` : p.name, detail: site || (kind === 'landmark' && !p.landmark) ? 'Place' : kindName(kind, 'Place'), at: p.at, yaw: region ? undefined : p.yaw, sight: region ? undefined : p.landmark || (/memorial|monument|artwork|statue|sculpture|attraction|landmark/.test(kind) ? '' : undefined), kinds: region ? undefined : siteKinds(kind, p.name), area: extent ? namedAreas.get(joined(p.name))?.find((e) => dist(e.at, p.at) < 600)?.a : undefined, icon: st.icon !== 'dot' ? st.icon : green ? 'tree' : region ? 'map' : 'star', color: major ? '#a9bdd4' : green ? '#8fb58c' : AREA_COLOR[kind] ?? '#9aa4b2', weight, quiet: minor }, '', true, [], Math.min(80, Math.sqrt(extent) / 3));
      if (s) { this.labels[this.labels.length - 1].region = region; remember(s); }
    }
    for (const lot of lots(d.areas)) {
      const aliases = [lot.code, `Lot ${lot.code}`], extra = `parking lot ${lot.code} ${lot.use}`;
      let host = known(lot.name, lot.at, 600) ?? known(`Lot ${lot.code}`, lot.at, 600) ?? (lot.alias ? known(lot.alias, lot.at, 600) : undefined);
      if (!host && lot.garage) { const under = ctx.geo.buildingAt(lot.at[0], lot.at[1]); if (under?.kind === 'parking') host = this.byBuilding.get(under.id); }
      const titled = (n: string, what: string) => (n === `Lot ${lot.code}` ? what : `${what} · Lot ${lot.code}`);
      if (host) {
        const what = host.detail.split(' · ')[0], rest = host.detail.slice(what.length);
        host.lot = lot; host.detail = `${titled(host.name, what)}${rest}`;
        host.key = searchKey({ name: host.name, extra: `${host.detail} ${extra} ${host.building?.address ?? ''}`, aliases: [...(host.key?.aliasJoined ?? []), ...aliases] });
        continue;
      }
      const s = push({ id: `lot:${lot.code}`, cat: 'area', name: lot.name, detail: titled(lot.name, lot.garage ? 'Parking garage' : 'Parking'), at: lot.at, icon: 'parking', color: '#7f9cc0', weight: 2, quiet: true, lot }, extra, false, aliases);
      if (s) remember(s);
    }
    for (const { a, at, area } of areas) {
      if (a.tags?.lot || known(a.name!, at, 600)) continue;
      const lot = a.kind === 'parking', build = a.kind === 'construction', name = lot && isLotCode(a.name!) ? `Lot ${a.name}` : a.name!;
      if (known(name, at, 600)) continue;
      const ic = groundIcon(a.kind, a.sport) ?? kindStyle(a.sport || a.kind).icon;
      const s = push({
        id: `a:${a.id}`, cat: a.landmark ? 'landmark' : 'area', name, detail: kindName(a.sport || a.kind, 'Place'), at,
        icon: a.landmark ? 'star' : ic !== 'dot' ? ic : lot || build || a.kind === 'water' || a.kind === 'plaza' ? 'pin' : 'tree', color: a.landmark ? '#a9bdd4' : AREA_COLOR[a.kind] ?? '#8fb58c',
        weight: a.landmark ? 12 : Math.log10(area + 10) * 1.9 - (lot || build ? 3 : isMinorName(name) ? 4 : 0), quiet: lot || build, area: a, kinds: lot || build ? undefined : siteKinds(a.kind, name),
      }, '', true, [], Math.min(80, Math.sqrt(area) / 3));
      if (s) remember(s);
    }
    for (const s of d.businesses ?? []) {
      if (!s.name || !isXZ(s.at)) continue;
      const building = s.buildingId ? ctx.geo.buildings.get(s.buildingId) : undefined, cat = s.category ?? '';
      const st = businessStyle(cat, s.subcategory, s.name, kindStyle);
      const quiet = QUIET.test(cat), indoor = !!building?.name && INDOOR.test(s.storefront ?? '') && building.name !== s.name;
      const addr = shortAddress(s.address || building?.address), kinds = shopKinds(cat, s.subcategory ?? '', s.name);
      const what = s.subcategory && s.subcategory.length < 28 ? pretty(s.subcategory) : kinds.has('gas') ? 'Gas station' : kindName(cat, 'Shop');
      const icon = st.icon !== 'dot' ? st.icon : quiet ? (cat === 'auto' ? 'car' : 'building') : cat === 'salon' ? 'person' : cat === 'liquor' ? 'drink' : cat === 'hotel' || cat === 'entertainment' ? 'star' : 'bag';
      const twin = known(s.name, s.at, 120);
      const spot = push({
        id: `s:${s.id}`, cat: 'business', name: s.name, detail: [what, indoor && !/^\d/.test(building!.name!) ? `in ${building!.name}` : addr].filter(Boolean).join(' · '),
        at: s.at, yaw: s.yaw, icon, color: st.icon !== 'dot' ? st.color : quiet ? '#9aa4b2' : '#7fb3c8', weight: quiet ? 1.5 : FOOD.test(cat) ? 3.5 : 2.5,
        hours: s.hours, prov: s.provenance, building, quiet, indoor: INDOOR.test(s.storefront ?? ''), kinds,
      }, `${s.subcategory ?? ''} ${[...kinds].join(' ')} ${kinds.has('gas') ? 'gas station' : ''} ${s.brand ?? ''} ${kindName(cat, '')} ${cat} ${indoor ? building!.name : addr} ${FOOD.test(cat) && cat !== 'bar' ? 'food eat restaurant' : ''} ${cat === 'cafe' ? 'coffee cafe' : ''} ${cat === 'bar' ? 'bars' : ''}`, !twin, [], 0, [s.address || building?.address]);
      if (spot) this.shops.set(spot.id, s);
      if (spot && twin?.building) {
        if (!this.twins.has(twin.id)) { this.twins.set(twin.id, spot.id); this.twins.set(spot.id, twin.id); }
        if (twin.cat === 'landmark' || /academic|library|dorm|stadium|arena|religious/.test(twin.building.kind) || quiet) {
          this.folded.add(spot);
          twin.kinds = new Set([...(twin.kinds ?? []), ...kinds]);
        } else {
          twin.kinds?.forEach((k) => kinds.add(k));
          this.folded.add(twin);
          spot.addresses = merge(spot.addresses, twin.addresses);
          if (twin.otherNames) addNames(spot, twin.otherNames);
        }
      }
    }
    this.labels.sort((p, q) => q.weight - p.weight);

    this.lines = this.allLines = groupLines(d.transit?.routes ?? []);
    this.served = linesByStop(this.lines);
    this.stops = new Map();
    for (const st of d.transit?.stops ?? []) {
      const ls = this.served.get(st.id) ?? [];
      const s = push({ id: `t:${st.id}`, cat: 'transit', name: st.name, detail: ls.length ? `Bus stop · ${[...new Set(ls.map((l) => l.shortName))].slice(0, 8).join(', ')}` : 'Bus stop', at: st.at, icon: 'bus', color: '#6fa8dc', weight: 1.5, stop: st, kinds: BUS }, `transit mtd ${st.code ?? ''} ${ls.map((l) => l.name).join(' ')}`, false);
      if (s) this.stops.set(st.id, s);
    }
    this.streets = streetAnchors(d.roads ?? []);
    const street = new Map<string, StreetAnchor[]>();
    for (const a of this.streets) { const l = street.get(a.name); if (l) l.push(a); else street.set(a.name, [a]); }
    const seenRoads = new Set(street.keys());
    const addStreet = (name: string, at: XZ, dx: number, dz: number, rank: number) => push({ id: `r:${name}`, cat: 'street', name: shortStreet(name), detail: rank ? 'Street' : 'Path', at, yaw: yawFromDir(dx, dz), icon: 'road', color: '#9aa4b2', weight: rank >= 3 ? 4 + rank * 0.5 : 1 }, name, false);
    for (const [name, l] of street) {
      const c: XZ = [l.reduce((t, a) => t + a.at[0], 0) / l.length, l.reduce((t, a) => t + a.at[1], 0) / l.length];
      const a = l.reduce((m, q) => (dist(q.at, c) < dist(m.at, c) ? q : m));
      addStreet(name, a.at, Math.cos(a.angle), Math.sin(a.angle), a.rank);
    }
    for (const r of d.roads ?? []) if (r.name && !seenRoads.has(r.name) && ROAD_RANK[r.kind] >= 3 && r.points?.length > 1) {
      seenRoads.add(r.name);
      const [p, q] = r.points;
      addStreet(r.name, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q[0] - p[0], q[1] - p[1], ROAD_RANK[r.kind]);
    }
    this.later.idle();
  }

  private ofKind(k: string, s: Spot, d: number) {
    const near = 1300 - Math.min(d, 9000) / 10;
    if (k === 'home') return s.cat === 'home' ? near : null;
    if (k === 'race') return s.activity && /race/i.test(s.activity.kind) ? near - (s.done ? 50 : 0) : null;
    if (parks(k, s)) return near;
    if (s.kinds?.has(k)) return byFame(k) ? 400 + s.weight * 10 : k === 'library' ? near + s.weight * 6 : near + lean(k, s.name);
    const says = () => !!s.key && (hasWord(s.key.name, k) || hasWord(s.key.extra, k));
    if (onMenu(k)) return (s.kinds?.has('food') || s.kinds?.has('bar')) && says() ? near : null;
    return !this.shops.size && !byFame(k) && s.id.startsWith('b:') && !s.quiet && says() ? near : null;
  }

  addLandmarks() {
    for (const l of this.ctx.services.landmarks?.list ?? []) {
      const up = { cat: 'landmark' as const, icon: 'star', color: '#a9bdd4' };
      if (l.buildingId) {
        const s = this.byBuilding.get(l.buildingId);
        if (!s?.building || s.building.landmark) continue;
        const next = { ...up, icon: s.icon === 'book' ? 'book' : 'star', weight: s.weight + 4, quiet: false };
        Object.assign(s, next);
        const lab = this.labels.find((q) => q.id === s.id);
        if (lab) Object.assign(lab, next);
        continue;
      }
      if (!l.name || !isXZ(l.at)) continue;
      const key = searchKey({ name: l.name, extra: 'landmark' });
      if (this.spots.some((s) => { const was = this.later.hint(s, 'key'); return (was === undefined ? s.key?.joined : joined(was)) === key.joined; })) continue;
      const s: Spot = { id: `l:${l.key}`, name: l.name, detail: 'Landmark', at: l.at, weight: 12, key, ...up };
      this.spots.push(s); this.labels.push({ ...s, region: false, slack: 0 });
    }
    this.labels.sort((p, q) => q.weight - p.weight);
  }

  addInteriors() {
    if (this.interiors.length) return;
    const all = venues(this.ctx);
    if (!all.length) return;
    const byId = new Map(this.spots.map((s) => [s.id, s])), shops = [...this.shops.values()];
    const index = new InteriorIndex(shops, byId, this.byBuilding, this.labels, this.copies);
    const shown = (s: Spot | undefined) => (s && this.folded.has(s) ? byId.get(this.twins.get(s.id) ?? '') ?? s : s);
    for (const v of all) {
      const b = v.building, host = b.name ? this.byBuilding.get(b.id) : undefined, shop = businessOf(v, index.within(v.within));
      const own = shop && byId.get(`s:${shop.id}`), said = v.name || v.title;
      const whole = !!host && (!v.name ? !v.tenant : likeness(v.name, b.name) >= 2 || (v.tenant && likeness(v.title, b.name) >= 2));
      let s: Spot | undefined;
      if (whole) s = shown(host);
      else if (own && (v.tenant || v.name || !host)) s = shown(own);
      else if (host && !v.tenant) {
        s = shown(host);
        if (v.name && s && !s.interior) { const was = s.name; s.name = v.name; s.quiet = false; addNames(s, [was]); }
      }
      if (!s || s.interior) {
        const at = v.doors[0]?.at ?? labelPoint(b.polygon), addr = shortAddress(b.address);
        s = { id: `i:${v.id}`, cat: v.tenant ? 'business' : 'building', name: said || b.name || addr || 'Interior', detail: [v.tenant && b.name ? `in ${b.name}` : addr].filter(Boolean).join(' · ') || 'Interior', at, weight: 4, building: b, addresses: addressesOf(b.address), ...AUTHORED };
        s.key = searchKey({ name: s.name, extra: `${s.detail} ${b.address ?? ''}` });
        this.spots.push(s);
      }
      const interior = { id: v.id, doors: v.doors, tenant: v.tenant && !whole };
      const again: Spot[] = [];
      if (!interior.tenant) for (const o of index.within(v.within)) {
        const q = byId.get(`s:${o.id}`);
        if (q && q !== s && !q.interior && !this.twins.has(q.id) && sameAs(v, s.name, o)) again.push(q);
      }
      for (const q of index.annexes) if (q !== s && !q.interior && !this.folded.has(q) && annexOf(q.building, s.name) && dist(q.at, s.at) < 80 && !again.includes(q)) again.push(q);
      for (const q of again) {
        this.folded.add(q); index.copy(q.id, s.id);
        if (q.cat === 'business') { s.kinds = new Set([...(s.kinds ?? []), ...(q.kinds ?? [])]); s.hours ||= q.hours; }
      }
      const more = [...new Set([v.name, v.title, ...again.filter((q) => q.cat === 'business').map((q) => q.name)])].filter((n) => n && joined(n) !== s!.key!.joined && !s!.key!.aliasJoined.includes(joined(n)));
      if (more.length) addNames(s, more);
      if (!interior.tenant && host && host.name !== b.name) for (const q of index.housed) {
        if (q.detail.endsWith(`in ${b.name}`)) q.detail = `${q.detail.slice(0, -b.name!.length)}${host.name}`;
      }
      const mark = { interior, ...AUTHORED, quiet: false };
      Object.assign(s, mark);
      if (interior.tenant && v.doors[0] && dist(s.at, v.doors[0].at) > 40) s.at = v.doors[0].at;
      const twin = byId.get(this.twins.get(s.id) ?? '');
      if (twin && !twin.interior) Object.assign(twin, mark);
      for (const q of again) { Object.assign(q, mark); if (q.building && this.byBuilding.get(q.building.id) === q) this.byBuilding.set(q.building.id, s); }
      const tagged = index.labelsOf(s.id, twin?.id);
      for (const l of tagged.own) Object.assign(l, mark, { name: byId.get(l.id)!.name });
      for (const l of tagged.copies) Object.assign(l, mark);
      this.interiors.push(s);
    }
    this.interiors.sort((p, q) => q.weight - p.weight);
  }

  enterable(s: Spot) {
    if (s.interior) return true;
    const I = this.ctx.services.interiors;
    if (s.cat !== 'business') return !!s.building && !!I?.canEnter?.(s.building.id);
    const shop = this.shops.get(s.id), b = s.building ?? this.ctx.geo.buildingAt?.(s.at[0], s.at[1]);
    return !!b && shop?.storefront !== 'mobile' && !!I?.canEnter?.(b.id);
  }

  refreshTransit() {
    const { services, time } = this.ctx, T = services.transit;
    const key = Math.floor(services.env?.time ?? 0) * 1e6 + Math.floor(time / 30);
    if (!T?.lines || this.transitAt === key) return;
    this.transitAt = key;
    try {
      const byRoute = new Map<string, TransitRoute>();
      for (const [i, l] of T.lines().entries()) {
        let r = byRoute.get(l.route.id);
        if (!r) byRoute.set(l.route.id, (r = { ...l.route, patterns: [] }));
        r.patterns.push({ id: String(i), headsign: l.headsign, points: [...l.points], stops: l.stops.map((s) => s.id), headwaySec: l.headway });
      }
      this.lines = groupLines([...byRoute.values()]);
      this.served = linesByStop(this.lines);
      this.liveTransit = true;
      for (const s of T.stops?.() ?? []) { const spot = this.stops.get(s.stop.id); if (spot && isXZ(s.at)) spot.at = s.at; }
    } catch (e) { console.warn('[hud] transit', e); }
  }

  homeSpot(hm: Home): Spot | null {
    const building = this.ctx.geo.buildings.get(hm.buildingId), at = hm.spawn?.at ?? (building && labelPoint(building.polygon));
    if (!isXZ(at)) return null;
    return { id: `h:${hm.id}`, cat: 'home', name: hm.name || hm.address, detail: homeDetail(hm), at, icon: 'home', color: '#5fb98a', weight: 20, home: hm, building, prov: hm.provenance };
  }

  markers(custom: Iterable<Marker>): Spot[] {
    const out: Spot[] = [], S = this.ctx.services, marks: Spot[] = [];
    for (const m of custom) {
      if (/^(objective|goal|target)$/i.test(m.kind) && S.activities?.objective?.target) continue;
      if (/bus.?stop|transit.?stop/i.test(m.kind) || (typeof m.at === 'function' && /police|cop/i.test(m.kind) && S.police)) continue;
      if (!markShown(m, S.activities)) continue;
      let at: XZ;
      try { at = typeof m.at === 'function' ? m.at() : m.at; } catch { continue; }
      if (!isXZ(at)) continue;
      const st = kindStyle(m.kind, m.icon);
      marks.push({ id: `m:${m.id}`, cat: /home/i.test(m.kind) ? 'home' : /activ|mission|quest/i.test(m.kind) ? 'activity' : 'marker', name: String(m.label ?? ''), detail: pretty(m.kind), at, ...st, color: color(m.color, st.color), weight: 18, moving: typeof m.at === 'function' ? m.at : undefined });
    }
    for (const hm of S.homes?.homes ?? this.ctx.data.homes ?? []) {
      const s = this.homeSpot(hm);
      if (!s) continue;
      const mine = marks.find((m) => !m.home && (m.id === `m:${hm.id}` || (m.cat === 'home' && (m.id.endsWith(`:${hm.id}`) || dist(m.at, s.at) < 40))));
      if (mine) Object.assign(mine, { name: s.name, home: hm, building: s.building, detail: s.detail, prov: s.prov, cat: 'home' });
      else out.push(s);
    }
    for (const a of S.activities?.list ?? []) {
      if (!isXZ(a.at)) continue;
      const detail = [activityKind(a), a.done ? 'Completed' : a.reward > 0 ? money(a.reward) : ''].filter(Boolean).join(' · ');
      const free = (m: Spot) => !m.home && !m.activity;
      const mine = marks.find((m) => free(m) && (m.id === `m:${a.id}` || m.id.endsWith(`:${a.id}`))) ?? marks.find((m) => free(m) && dist(m.at, a.at) < 8);
      if (!actShown(S.activities, a)) { if (mine && (mine.id === `m:${a.id}` || mine.id.endsWith(`:${a.id}`) || mine.cat === 'activity')) marks.splice(marks.indexOf(mine), 1); continue; }
      if (retired(a) || placeless(a)) { if (mine) marks.splice(marks.indexOf(mine), 1); continue; }
      const spot: Partial<Spot> = { activity: a, detail, cat: 'activity', done: a.done, weight: a.done ? 8 : 16, ...activityIcon(a) };
      if (mine) Object.assign(mine, spot, { color: a.color ? spot.color : mine.color });
      else out.push({ id: `act:${a.id}`, name: a.name, at: a.at, ...spot } as Spot);
    }
    return [...out, ...marks];
  }

  businessOf(s: Spot) { const b = this.shops.get(s.id) ?? this.shops.get(this.twins.get(s.id) ?? ''); return b && (s.cat === 'business' || b.name.toLowerCase() === s.name.toLowerCase()) ? b.id : undefined; }
  about(s: Spot): About | undefined {
    const src = this.ctx.data.flavor;
    if (!this.details || this.details.from !== src) this.details = { from: src, map: this.indexAbout(Array.isArray(src) ? src : []) };
    const a = this.details.map.get(s.id);
    if (a || !s.interior) return a;
    for (const [copy, of] of this.copies) if (of === s.id && this.details.map.has(copy)) return this.details.map.get(copy);
    return undefined;
  }

  private indexAbout(flavor: Flavor[]) {
    const map = new Map<string, About>(), byId = new Map<string, Spot>();
    const keep = (id: string, a: About) => { map.set(id, a); const t = this.twins.get(id); if (t) map.set(t, a); };
    for (const s of this.spots) {
      byId.set(s.id, s);
      const shop = this.shops.get(s.id);
      if (shop && !map.has(s.id)) { const a = businessAbout(shop); if (a.note || a.offerings.length || (a.hours && this.twins.has(s.id))) keep(s.id, a); }
    }
    if (!flavor.length) return map;
    const named = (s: Spot | undefined) => !!s && !plainAddress(s) && !s.id.startsWith('lot:');
    const hosts = this.spots.filter((s) => !/transit|street/.test(s.cat) && named(s) && !this.folded.has(s))
      .map((s) => ({ id: s.id, name: s.name, at: s.at, aliases: s.key?.aliasJoined }));
    const find = hostFinder(hosts);
    for (const f of orderFlavor(flavor.filter((q) => q && typeof q === 'object'))) {
      const owned = f.businessId ? byId.get(`s:${f.businessId}`) : undefined;
      const bld = f.buildingId ? this.byBuilding.get(f.buildingId) : undefined;
      let host = owned ?? (named(bld) ? bld : undefined);
      if (!host) {
        const hit = find(f.place, f.at);
        host = hit ? byId.get(hit.id) : bld;
        if (!host && !f.place && isXZ(f.at)) { const under = this.ctx.geo.buildingAt(f.at[0], f.at[1]); if (under?.name) host = this.byBuilding.get(under.id); }
      }
      const l = host && lore(f, host.name);
      if (!host || !l) continue;
      let a = map.get(host.id);
      if (!a) keep(host.id, (a = businessAbout(undefined)));
      if (!a.lore.some((q) => q.text === l.text)) a.lore.push(l);
    }
    return map;
  }

  private shownAs(s: Spot) { const id = this.copies.get(s.id) ?? (this.folded.has(s) ? this.twins.get(s.id) : undefined); return (id && this.spots.find((o) => o.id === id)) || s; }
  private hid(s: Spot, cat: Category | 'all') { return ((cat === 'all' || cat === 'interior') && this.folded.has(s)) || this.copies.has(s.id); }

  search(q: string, cat: Category | 'all', live: Spot[], from: XZ, limit = 40): Spot[] {
    this.addInteriors();
    const ask = asking(tokens(q), live, { spots: this.spots, shops: this.shops, live: this.ctx.services.activities?.shops, shown: (s) => this.shownAs(s) }, cat === 'all'), { t, want } = ask, hits: { s: Spot; v: number }[] = [];
    if (this.interiors.length && (ASKS_INTERIORS.test(t.join(' ')) || (cat === 'interior' && !t.length))) {
      const mine = this.interiors.filter((s) => cat === 'all' || cat === 'interior' || s.cat === cat || alsoIn(cat, s));
      if (mine.length) return mine.map((s) => ({ s, d: dist(s.at, from) })).sort((a, b) => a.d - b.d).map((x) => x.s);
    }
    const aq = addressQuery(q), lq = lotQuery(q), codeOnly = !!lq && t.length > 1 && this.spots.some((s) => s.lot && lotScore(lq, s.lot.code)), matched = new Map<string, Address>();
    for (const list of [live, this.spots]) for (const s of list) {
      if (cat !== 'all' && s.cat !== cat && !alsoIn(cat, s)) continue;
      if (!s.name || this.hid(s, cat) || ask.hides(s)) continue;
      if (!t.length && s.quiet) continue;
      const d = dist(s.at, from);
      let v: number;
      const byLot = lq && s.lot ? lotScore(lq, s.lot.code) : 0;
      if (byLot) { hits.push({ s, v: (byLot === 100 ? byLot : byLot - s.lot!.code.length) - Math.min(d, 5000) / 2500 }); continue; }
      if (codeOnly) continue;
      if (aq) {
        let best = 0, hit: Address | undefined;
        const all = s.home ? addressesOf(s.home.address) : s.addresses ?? [];
        for (const a of all) { const n = addressScore(aq, a); if (n > best) { best = n; hit = a; } }
        if (hit && !spellsAlias(t, s)) {
          const odd = hit.text !== all[0].text, plain = plainAddress(s);
          matched.set(s.id, hit);
          const rank = s.cat === 'home' ? 12 : plain ? 0 : s.cat === 'business' ? (this.twins.has(s.id) ? 5 : -6) + s.weight * 0.5 : s.quiet ? 2 : 5 + Math.min(s.weight, 12) * 0.3;
          const view = !odd ? s : { ...s, found: hit.text, ...(plain ? { name: hit.text } : { detail: `${s.detail.split(' · ')[0]} · ${hit.text}` }) };
          hits.push({ s: view, v: best + rank + (s.interior ? 8 : 0) - Math.min(d, 5000) / 2500 });
          continue;
        }
        if (plainAddress(s)) continue;
      }
      const fits = ask.rank(s, d) ?? garageRank(t, s.id, 1300 - Math.min(d, 9000) / 10) ?? (want ? this.ofKind(want, s, d) : null);
      if (fits !== null) { hits.push({ s: ask.view(s), v: ask.strict ? 1300 - Math.min(d, 9000) / 10 : fits + (s.interior ? DETAILED : 0) }); continue; }
      if (t.length) { v = score(t, (s.key ??= searchKey({ name: s.name, extra: `${s.detail} ${s.cat}` }))); if (!v) continue;
        if (s.interior && named(t, s.key)) v += FIRST;
        if (aq && spellsAlias(t, s)) v += 100;
        else if (v === 100 && centre(q)) v += 5 * Number(centre(s.name));
        v += (plainAddress(s) && v < 100 && !/^\d/.test(t[0]) ? -4 : 0) + (s.cat === 'activity' || s.cat === 'marker' ? -2.5 : s.cat === 'home' ? 4 : s.weight * 0.3) + (cat === 'all' && s.cat === 'street' && v >= 10 ? 3 : 0); }
      else if (cat === 'all' && !(s.cat === 'home' || s.cat === 'activity' || s.cat === 'landmark')) continue;
      else v = cat === 'all' || cat === 'landmark' ? s.weight - Math.min(d, 5000) / 2500 : -d;
      const aka = t.length && s.otherNames ? akaFor(t, s) : undefined;
      hits.push({ s: aka ? { ...s, aka } : s, v: t.length ? v - Math.min(d, 5000) / 2500 : v });
    }
    hits.sort((a, b) => b.v - a.v);
    if (t.length) {
      if (hits.length < 3 && t.some((w) => w.length >= 5)) for (const s of this.spots) {
        if ((cat !== 'all' && s.cat !== cat && !alsoIn(cat, s)) || this.hid(s, cat) || ask.hides(s) || plainAddress(s) || hits.some((x) => x.s.id === s.id)) continue;
        const v = score(t, s.key!, true);
        if (v) hits.push({ s, v: v - 20 + s.weight * 0.3 + (s.interior ? 8 : 0) });
      }
      hits.sort((a, b) => b.v - a.v);
    }
    tidyHits(hits, from, (s) => matched.has(s.id));
    if (t.length) {
      const seen = new Set<string>();
      const taken = new Map<string, { a: Address; at: XZ }[]>();
      const claim = (s: Spot) => { const a = matched.get(s.id); if (a && s.cat !== 'business') taken.set(a.num, [...(taken.get(a.num) ?? []), { a, at: s.at }]); };
      for (const { s } of hits) if (!plainAddress(s)) claim(s);
      return hits.map((x) => x.s).filter((s) => {
        const a = plainAddress(s) ? matched.get(s.id) : undefined;
        if (a) { if (taken.get(a.num)?.some((o) => sameAddress(o.a, a) && dist(o.at, s.at) < 400)) return false; claim(s); }
        return s.cat !== 'transit' || cat === 'transit' || (!seen.has(stopGroup(s.name)) && !!seen.add(stopGroup(s.name)));
      }).slice(0, limit);
    }
    if (cat === 'all') {
      const order: Record<string, number> = { home: 0, activity: 1, landmark: 2 };
      const acts = hits.filter((x) => x.s.cat === 'activity' && !x.s.done).sort((a, b) => dist(a.s.at, from) - dist(b.s.at, from)).slice(0, 3);
      return [...hits.filter((x) => x.s.cat !== 'activity'), ...acts].sort((a, b) => order[a.s.cat] - order[b.s.cat]).slice(0, limit).map((x) => x.s);
    }
    return hits.slice(0, limit).map((x) => x.s);
  }

  arrival(s: Spot, live = false, skip: Way[] = []): Arrival {
    this.arrivals ??= new Arrivals(this.ctx);
    this.addInteriors();
    const { at } = s, goal: Goal = { at, yaw: s.yaw, area: s.area };
    const doors = s.interior?.doors.length ? (skip.length && s.interior.doors.length > skip.length ? s.interior.doors.filter((d) => !skip.includes(d)) : s.interior.doors) : s.cat === 'business' && !s.indoor ? this.shopDoor(s) : undefined;
    if (doors && s.building) Object.assign(goal, { building: s.building, doors, only: !!s.interior?.tenant || !s.interior });
    else if (s.building && (s.cat !== 'business' || s.indoor || s.interior)) goal.building = s.building;
    else if (s.cat === 'business' && s.yaw !== undefined) goal.back = 3;
    else if (s.cat === 'activity' || s.cat === 'marker') Object.assign(goal, { yaw: undefined, back: 2.6 });
    else if (s.cat === 'landmark' || s.cat === 'area') {
      const l = (this.ctx.services.landmarks?.list ?? []).find((q) => !q.buildingId && isXZ(q.at) && (s.id === `l:${q.key}` || q.key === s.sight || joined(q.name ?? '') === joined(s.name)));
      if (l) Object.assign(goal, { at: l.at, sight: { key: l.key, radius: l.radius || 4 } });
      else if (s.sight !== undefined && !s.area) goal.sight = { key: s.sight, radius: 1.5 };
    }
    if (s.cat === 'business' && !s.indoor && !s.interior) goal.shop = this.shops.get(s.id);
    return this.arrivals.find(goal, live);
  }

  private shopDoor(s: Spot): Way[] | undefined {
    const b = s.building, S = this.ctx.services;
    if (!b || !this.enterable(s)) return undefined;
    const front = S.signage?.get?.(s.id.slice(2)), from = front && isXZ(front.door) ? front.door : s.at;
    const ways = S.interiors.waysIn?.(b.id, true);
    const theirs = this.interiors.flatMap((o) => (o.interior!.tenant ? o.interior!.doors : []));
    const es: Way[] = ((ways?.length ? ways : S.buildings?.entrances(b) ?? b.entrances ?? []) as Way[]).filter((e) => isXZ(e?.at) && !theirs.some((d) => dist(d.at, e.at) < 1.5));
    const cost = (e: Way) => dist(e.at, from) - (likeness(e.name, s.name) ? 15 : 0) - (e.main ? 2 : 0);
    const near = es.filter((e) => dist(e.at, from) < (likeness(e.name, s.name) ? 30 : 18)).sort((p, q) => cost(p) - cost(q));
    return near.length ? near.slice(0, 2) : undefined;
  }

  arrived(s: Spot, at: XZ) {
    this.landed = s.name && (s.cat === 'business' || s.cat === 'building' || s.cat === 'landmark') && (s.building || s.cat === 'business') && !plainAddress(s) ? { s, at } : undefined;
  }

  here(p: XZ, was = ''): string {
    if (this.landed) {
      if (dist(p, this.landed.at) < 9) return plainName(this.landed.s.name);
      this.landed = undefined;
    }
    this.addInteriors();
    let best = '', low = Infinity;
    for (const s of this.interiors) for (const d of s.interior!.doors) {
      if (Math.abs(d.at[0] - p[0]) > 12 || Math.abs(d.at[1] - p[1]) > 12) continue;
      const n = plainName(s.name), r = dist(p, d.at) - (n === was ? 2.5 : 0);
      if (r < 7 && r < low) { low = r; best = n; }
    }
    if (best) return best;
    if (!this.fronts) {
      this.fronts = new Map();
      for (const s of this.spots) if (s.cat === 'business' && s.building && !s.indoor && !s.quiet) {
        const l = this.fronts.get(s.building.id);
        if (l) l.push(s); else this.fronts.set(s.building.id, [s]);
      }
    }
    for (const b of this.ctx.geo.buildingsNear?.(p[0], p[1], 8) ?? []) for (const s of this.fronts.get(b.id) ?? []) {
      const front = this.ctx.services.signage?.get?.(s.id.slice(2));
      if (front && front.mode !== 'full') continue;
      const r = dist(p, front?.door ?? s.at) - (s.name === was ? 2 : 0);
      if (r < 4.5 && r < low) { low = r; best = s.name; }
    }
    return best;
  }
}
