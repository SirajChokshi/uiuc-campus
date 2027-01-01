import type { Business, XZ } from '../../../core/data.ts';
import type { ShopInfo } from '../../activities/api.ts';
import { askedKind, garageRank } from '../lookup.ts';
import type { Spot } from '../places.ts';
import { dist, tokens } from '../util.ts';

const singular = (w: string) => (w.length > 4 && w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.length > 3 && /[^su]s$/.test(w) ? w.slice(0, -1) : w);
const phrase = (t: readonly string[]) => t.map(singular).join(' ');

interface Seen { cat: string; trade: string; name: string;   shop: string; sells: string; site: string }

type Fit = 0 | 1 | 2;
interface Errand { fit?: (p: Seen) => Fit; mark?: (s: Spot) => Fit;   same?: string;   one?: boolean;   offers?: string;   worth?: number;   spare?: boolean }

const ASKS = new Map<string, Errand>();
const ask = (e: Errand, ...ways: string[]) => { for (const w of ways) ASKS.set(phrase(tokens(w)), e); return e; };
const yes = (b: boolean): Fit => (b ? 2 : 0);
const trade = (cats: RegExp, re: RegExp) => (p: Seen) => yes(cats.test(p.cat) && re.test(`${p.trade} ${p.name}`));

const MINE = 'm:garage:mine';
const lot = (s: Spot) => s.id.startsWith('m:garage:') && s.id !== MINE;
const dealer = (s: Spot) => /dealer/i.test(s.detail);
const anyLot = (s: Spot) => yes(lot(s));
const auto = (p: Seen) => /^(auto|automotive|car|vehicle)/i.test(p.cat.replace(/_/g, ' '));
const motors = (p: Seen) => (p.trade || p.name).toLowerCase();
const sellsCars = (p: Seen) => auto(p) && /dealer|sales/.test(motors(p));
const fixesCars = (p: Seen) => auto(p) && !sellsCars(p) && !/parts|wash|glass|rental|insurance/.test(motors(p)) && (/repair/.test(motors(p)) || !/detail|oil|lube/.test(motors(p)));

const each = (heads: string[], tails: string[]) => heads.flatMap((h) => tails.map((t) => `${h} ${t}`));
const CAR = ['car', 'auto', 'automobile', 'automotive', 'vehicle'];
ask({ spare: true, offers: 'Repairs', mark: anyLot, fit: (p) => yes(fixesCars(p)) }, 'mechanic', 'mechanics', 'repair', 'repairs', 'repair shop', 'body shop', 'bodyshop', 'auto body', 'auto body shop',
  'collision repair', 'collision center', 'service station', 'tune up', 'tuneup', 'tire shop', 'tyre shop', 'tires', 'tyres', 'tow truck', 'towing', 'tow',
  ...each(CAR, ['mechanic', 'repair', 'repair shop', 'shop', 'service', 'service center', 'fix', 'workshop', 'maintenance', 'body shop']),
  ...each(['fix', 'repair', 'service'], ['car', 'my car', 'the car', 'vehicle', 'my vehicle', 'truck', 'my truck']));
ask({ offers: 'Respray & upgrades', mark: anyLot }, 'respray', 'respray car', 'paint shop', 'car paint', 'paint car', 'paint my car', 'repaint', 'repaint car', 'car paint shop', 'paint and spray', 'pay n spray',
  'upgrades', 'car upgrades', 'upgrade car', 'upgrade my car', 'tuning', 'car tuning', 'tune car', 'mod shop', 'car mods', 'custom shop', 'customize car', 'customise car', 'nitro', 'underglow');
ask({ spare: true, offers: 'Cars for sale', mark: (s) => (lot(s) ? (dealer(s) ? 2 : 1) : 0), fit: (p) => yes(sellsCars(p)) }, 'dealership', 'new car', 'used cars', 'cars for sale', 'car lot', 'car store', 'car showroom',
  ...each(['car', 'auto', 'vehicle', 'used car'], ['dealer', 'dealership', 'sales']), ...each(['buy', 'purchase'], ['car', 'a car', 'new car', 'a new car', 'vehicle']), 'sell car', 'sell my car', 'sell a car');
ask({ mark: (s) => (s.id === MINE ? 2 : !s.activity && (s.id === 'm:hud:parked' || s.id === 'm:vehicles:starter' || s.id === 'm:veo:mine') ? 1 : 0) },
  'my car', 'your car', 'my vehicle', 'my ride', 'parked car', 'my parked car', 'own car', 'my own car');
const veo = (s: Spot) => yes(s.id.startsWith('m:veo:') && s.id !== 'm:veo:mine' && !s.id.startsWith('m:veo:to:'));
ask({ mark: veo }, 'veo', 'veos', 'bike share', 'bikeshare');
ask({ mark: veo, fit: (p) => yes(p.sells === 'Bike shop') },
  'bike rental', 'rent a bike', 'rent bike', 'rental bike', 'scooter', 'scooters', 'e scooter', 'scooter rental', 'rent a scooter', 'rent scooter', 'ebike', 'e bike');

const CARE = /urgent care|immediate care|convenient care|walk.?in (clinic|care)|primary care|family (medicine|practice|doctor)|health cent(er|re)|community health/i;
const doctor = (p: Seen): Fit => (p.shop === 'clinic' ? 2 : /^(health|medical)/.test(p.cat) && CARE.test(`${p.trade} ${p.name}`) && !/pediatric|reproductive|planned parenthood/i.test(`${p.trade} ${p.name}`) ? 1
  : p.site === 'medical' && /\bhealth cent(er|re)$|urgent care/i.test(p.name) && !/pediatric|planned parenthood/i.test(p.name) ? 1 : 0);
const stocked = (p: Seen) => p.sells === 'Corner store' || p.sells === 'Grocery';
ask({ fit: doctor }, 'doctor', 'doctors office', 'clinic', 'medical clinic', 'urgent care', 'walk in clinic', 'health center', 'health clinic', 'checkup', 'check up', 'nurse', 'medic');
ask({ worth: 400, fit: (p) => (p.shop === 'clinic' ? 2 : p.shop === 'pharmacy' ? 1 : 0) }, 'heal', 'healing', 'health', 'restore health', 'get health');
ask({ fit: (p) => yes(p.shop === 'clinic' || p.shop === 'pharmacy') }, 'health pack', 'healthpack', 'medkit', 'med kit', 'first aid', 'first aid kit', 'firstaid', 'aid kit');
ask({ worth: 200, fit: (p) => (p.shop === 'pharmacy' ? 2 : stocked(p) ? 1 : 0) }, 'bandage', 'bandaid', 'band aid', 'band aids');
ask({ fit: (p) => yes(p.sells === 'Corner store' || p.shop === 'pharmacy') }, 'energy drink', 'red bull');
ask({ fit: (p) => yes(stocked(p)) }, 'snack', 'bottled water', 'bottle of water');
ask({ worth: 300, fit: (p) => (p.shop === 'electronics' ? 2 : p.shop === 'pharmacy' ? 1 : 0) }, 'camera', 'buy camera', 'buy a camera', 'pocket camera');
ask({ fit: (p) => yes(/^(Bookstore|Used bookstore|Gift shop)$/.test(p.sells)) }, 'guidebook', 'guide book');
const CLOTHES = /cloth|apparel|boutique|fashion|thrift|menswear|womenswear/i;
ask({ fit: (p) => (p.shop ? ((p.shop === 'apparel' || p.shop === 'sports') && p.sells !== 'Gift shop' && p.sells !== 'Bike shop') ? (p.sells === 'Hat shop' ? 1 : 2) : 0 : yes(/^(store|shop|retail)/.test(p.cat) && CLOTHES.test(`${p.trade} ${p.name}`))) },
  'clothes', 'clothing', 'clothes store', 'clothing store', 'clothes shop', 'clothing shop', 'apparel', 'outfit', 'new outfit', 'buy clothes', 'wardrobe', 'fashion');
ask({ fit: (p) => yes(p.sells === 'Thrift shop' || (p.cat === 'store' && /thrift/i.test(p.trade))) }, 'thrift', 'thrift store', 'thrift shop', 'second hand', 'secondhand');
ask({ fit: (p) => yes(p.shop === 'fast' || (!p.shop && p.cat === 'fast_food')) }, 'fast food', 'takeout', 'take out', 'takeaway');

const same = (k: string, ...ways: string[]) => ask({ same: k }, ...ways);
ask({ fit: (p) => yes(/^(restaurant|fast_food|dining)$/.test(p.cat) || p.site === 'dining' || (p.cat === 'campus_dining' && /dining|restaurant|fast/i.test(p.trade))) }, 'lunch', 'dinner', 'meal', 'supper');
same('food', 'eats', 'something to eat', 'place to eat', 'places to eat', 'get food', 'hungry');
same('bar', 'drinks', 'tavern', 'nightlife', 'booze');
same('liquor', 'alcohol', 'bottle shop', 'wine shop');
same('atm', 'cash', 'cash machine', 'withdraw cash', 'cashpoint');
ask({ fit: (p) => (p.shop === 'pharmacy' ? 2 : p.cat === 'pharmacy' ? 1 : 0) }, 'medicine', 'chemist', 'drug store', 'prescription');
same('gas', 'filling station', 'refuel', 'fill up', 'petrol', 'gas pump');
same('coffee', 'espresso', 'latte', 'caffeine');
same('hotel', 'motel', 'lodging', 'place to stay');
same('convenience store', 'convenience', 'minimart', 'mini mart', 'bodega');
same('bookstore', 'books');
same('gym', 'work out', 'exercise');
same('hospital', 'er', 'emergency room');

ask({ one: true, mark: (s) => yes(s.id.startsWith('m:police:station')), fit: (p) => yes(!!p.site && /police (department|station|headquarters)$/i.test(p.name)) }, 'police', 'police station', 'police department', 'cops', 'cop shop');
ask({ fit: (p) => yes(/post office/i.test(p.trade) || (!!p.site && /post office$/i.test(p.name))) }, 'post office', 'mail', 'usps', 'send mail', 'postage');
ask({ one: true, fit: (p) => (p.site === 'station' || (/^(service|transit)/.test(p.cat) && /(rail|train|railway|railroad)(way)? station|amtrak/i.test(`${p.trade} ${p.name}`)) ? 2 : 0) },
  'train', 'train station', 'railway station', 'railroad station', 'rail station', 'amtrak', 'amtrak station');
ask({ fit: trade(/^(service|store|laundry)/, /laundr|dry clean/i) }, 'laundry', 'laundromat', 'launderette', 'dry cleaner', 'dry cleaning');
ask({ fit: trade(/^(bar|entertainment|nightclub)/, /night ?club|dance club/i) }, 'nightclub', 'night club', 'club', 'clubbing', 'dance club', 'dancing');
ask({ fit: trade(/^(salon|health)/, /\bspa\b|massage/i) }, 'spa', 'massage', 'day spa');
ask({ fit: trade(/^salon/, /\bnails?\b|manicure/i) }, 'nails', 'nail salon', 'manicure', 'pedicure');
ask({ fit: trade(/^(salon|store|service)/, /tattoo/i) }, 'tattoo', 'tattoo shop', 'tattoo parlor', 'tattoo parlour');
ask({ fit: trade(/^store/, /florist|flower/i) }, 'florist', 'flowers', 'flower shop');
ask({ fit: (p) => (p.shop === 'electronics' ? 2 : /^(store|service)/.test(p.cat) && /electronic|computer|wireless/i.test(p.trade) ? 1 : 0) }, 'electronics', 'electronics store', 'computer store', 'computer shop');

const LEAD = /^(?:(?:where(?:s| is| are| can i (?:find|get|buy))?|wheres|find(?: me)?|show(?: me)?|search(?: for)?|look(?:ing)? for|go to|take me to|i need|need|get|is there)\s+)?(?:(?:the|a|an|some|any)\s+)?(?:(?:nearest|closest|nearby)\s+)?/;
const TAIL = /\s+(?:near me|near here|nearby|near by|around me|around here|close by|close to me|in town|open now)$/;

export function reading(t: string[]): { t: string[]; errand?: Errand; want: string } {
  const read = (w: string[]) => {
    const want = askedKind(w);
    if (want) return { t: w, want };
    const e = ASKS.get(phrase(w)) ?? ASKS.get(w.join(' '));
    return e ? (e.same ? { t: w, want: e.same } : { t: w, errand: e, want: '' }) : null;
  };
  const plain = read(t);
  if (plain || t.length < 2) return plain ?? { t, want: '' };
  const all = t.join(' '), core = all.replace(LEAD, '').replace(TAIL, '');
  if (!core || core === all || /^(the|a|an|some|any) /.test(all) && core === all.slice(all.indexOf(' ') + 1)) return { t, want: '' };
  const w = core.split(' ');
  return read(w) ?? (garageRank(w, MINE, 0) !== null ? { t: w, want: '' } : { t, want: '' });
}

function guess(cat: string, trade: string, name: string): [string, string] {
  const s = `${trade} ${name}`;
  if (cat === 'pharmacy' && !/clinic pharm|specialty pharm/i.test(s)) return ['pharmacy', 'Pharmacy'];
  if (cat === 'convenience') return ['convenience', 'Corner store'];
  if (cat === 'grocery') return ['grocery', /butcher/i.test(trade) ? 'Butcher shop' : 'Grocery'];
  if (cat === 'health' && /urgent care|convenient care|immediate care|walk.?in/i.test(s) && !/pediatric/i.test(s)) return ['clinic', 'Clinic'];
  return ['', ''];
}

export interface MapIndex {
  spots: readonly Spot[];
  shops: ReadonlyMap<string, Business>;
  live?: readonly ShopInfo[];
  shown(s: Spot): Spot;
}

export interface Asking {
  t: string[];
  want: string;
  rank(s: Spot, d: number): number | null;
  hides(s: Spot): boolean;
  strict: boolean;
  view(s: Spot): Spot;
}

const NOTHING: Omit<Asking, 't' | 'want'> = { rank: () => null, hides: () => false, strict: false, view: (s) => s };

export function asking(t: string[], live: readonly Spot[], map: MapIndex, listed = true): Asking {
  const r = reading(t), e = r.errand;
  if (!e) return { ...NOTHING, t: r.t, want: r.want, strict: r.t !== t && t.some((w) => w === 'nearest' || w === 'closest') };
  const fits = new Map<string, Fit>(), hidden = new Set<string>();
  const put = (id: string, f: Fit) => { if (f > (fits.get(id) ?? 0)) fits.set(id, f); };
  const marks = listed && e.mark ? live.filter((s) => s.name && e.mark!(s)) : [];
  for (const s of marks) put(s.id, e.mark!(s));
  const places = new Map<string, Fit>();
  if (e.fit) {
    const stock = new Map((map.live ?? []).map((s) => [s.id, s]));
    for (const s of map.spots) {
      const b = map.shops.get(s.id);
      let p: Seen;
      if (b) {
        const cat = b.category ?? '', tr = typeof b.subcategory === 'string' ? b.subcategory : '', own = stock.get(b.id);
        const [shop, sells] = own ? [own.kind, own.category] : stock.size ? ['', ''] : guess(cat, tr, b.name);
        p = { cat, trade: tr, name: b.name, shop, sells, site: '' };
      } else if (s.building?.name && (s.cat === 'building' || s.cat === 'landmark')) p = { cat: '', trade: '', name: s.building.name, shop: '', sells: '', site: s.building.kind || 'other' };
      else if (s.id.startsWith('p:')) p = { cat: '', trade: '', name: s.name, shop: '', sells: '', site: s.detail.toLowerCase() };
      else continue;
      const f = e.fit(p);
      if (!f) continue;
      const to = map.shown(s);
      for (const id of [s.id, to.id]) if (f > (places.get(id) ?? 0)) places.set(id, f);
    }
  }
  if (e.spare && marks.length) for (const id of places.keys()) hidden.add(id);
  for (const m of marks) if (lot(m)) {
    const s = map.spots.find((q) => q.id === `s:${m.id.slice('m:garage:'.length)}`);
    if (s) { hidden.add(s.id); hidden.add(map.shown(s).id); }
  }
  if (e.one) {
    const taken: XZ[] = marks.map((m) => m.at);
    const list = map.spots.filter((s) => places.has(s.id) && map.shown(s) === s).sort((a, b) => places.get(b.id)! - places.get(a.id)!);
    for (const s of list) {
      if (taken.some((o) => dist(o, s.at) < 150)) hidden.add(s.id);
      else { taken.push(s.at); put(s.id, places.get(s.id)!); }
    }
  } else for (const [id, f] of places) if (!hidden.has(id)) put(id, f);
  if (!fits.size) return { ...NOTHING, t, want: '' };
  const far = (d: number) => Math.min(d, 9000) / 10;
  const marked = new Set(marks.map((m) => m.id));
  return {
    t: r.t, want: '', strict: false,
    hides: (s) => hidden.has(s.id),
    view: (s) => (e.offers && marked.has(s.id) && dealer(s) === (e.offers !== 'Cars for sale') ? { ...s, detail: `${s.detail} · ${e.offers}` } : s),
    rank(s, d) {
      const f = fits.get(s.id);
      if (!f) return null;
      if (marked.has(s.id)) return (f === 2 ? 4300 : 3300) - far(d);
      if (e.worth !== undefined) return 1300 - far(d) + (f === 2 ? e.worth / 10 : 0);
      return (f === 2 ? 2300 : 1300) - far(d);
    },
  };
}
