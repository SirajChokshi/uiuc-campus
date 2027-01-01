import type { Business } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { Look } from '../character.ts';
import { branded } from '../gen/brands.ts';
import { tenantKind, type Kind } from '../kinds.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid, Pass } from './pass.ts';
import { kitchen, type Cook } from './service-cook.ts';
import { drawService } from './service-draw.ts';
import { Fit } from './service-fit.ts';
import { washroom, type Wash } from './service-wash.ts';
import { laundry, type Washday } from './service-washday.ts';

const OWNED = new Set<Kind>(['restroom', 'bathroom', 'kitchen', 'kitchen_pro', 'laundry']);
const SHARED_HOUSE = /fraternity|sorority|co-?op|cooperative|convent|shelter|safe house|\binn\b|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|acacia|tau)\b/;
const WOMEN = /sorority|women|4-h house|presby|mckinley|busey|evans hall|alpha (chi omega|delta pi|gamma delta|kappa alpha|omicron pi|phi|xi delta)|chi omega|delta (delta delta|gamma|zeta)|gamma phi beta|kappa (alpha theta|delta|kappa gamma)|phi (mu|sigma sigma)|pi beta phi|sigma (delta tau|kappa)|zeta (phi beta|tau alpha)|theta phi alpha/;
const FOOD = /restaurant|fast_food|cafe|bar|dining/;
const SEXED = /\b(wo)?men'?s?\b|\b(fe)?male\b|gentlemen|gents|ladies|boys|girls/;
const NEUTRAL = /all.?gender|gender.?neutral|unisex|family|single|individual|private|inclusive/;

function hostOf(f: Floor) {
  const k = String(f.L.kind || '').toLowerCase();
  return f.generated ? f.use : k || f.use;
}
const low = (...s: (string | undefined)[]) => s.filter(Boolean).join(' ').toLowerCase().replace(/’/g, "'");

export function owns(f: Floor, r: PRoom): boolean {
  if (!OWNED.has(r.kind) || r.src.unit || r.src.home || r.src.space || Array.isArray(r.src.furniture) || r.src.furnishingSet || r.look?.set) return false;
  const src = r.src as { curated?: unknown; verified?: unknown };
  if (src.curated || src.verified || (r as { curated?: unknown }).curated) return false;
  const b = branded(r);
  if (b && b.role !== 'keep') return false;
  const host = hostOf(f), name = low(f.b.name, f.L.name);
  if (/^(house|residential)$/.test(host) && !r.src.tenant && !SHARED_HOUSE.test(name)) return false;
  if (/^(apartments|mixed_use)$/.test(host) && !r.src.tenant && (r.kind === 'bathroom' || /^unit\b/.test(low(r.src.name)))) return false;
  return r.area >= 2.5;
}

interface About { f: Floor; r: PRoom; host: string; text: string; listed: string; biz?: Business; trade: Kind | null; firm: string; lives: boolean }

function about(f: Floor, r: PRoom): About {
  const host = hostOf(f), biz = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  const listed = Array.isArray(r.src.furnishings) ? r.src.furnishings.map((q) => String(q?.item ?? '')).join(' ') : '';
  const firm = low(biz?.name ?? r.src.tenant, biz?.category, biz?.subcategory);
  return { f, r, host, text: low(r.src.name, r.src.use), listed, biz, trade: biz ? tenantKind(biz) : null, firm, lives: /^(dorm|greek_house|house)$/.test(host) };
}

const neighbours = (a: About) => a.r.doors.map((d) => a.f.plan.rooms[d.a === a.r.i ? d.b : d.a]).filter((q): q is PRoom => !!q);
const sexOf = (t: string) => (SEXED.test(t) ? (/\bmen'?s?\b|\bmale\b|gentlemen|gents|boys/.test(t) && !/women|female|ladies|girls/.test(t) ? 'm' : 'w') : '');

function washOf(a: About): Wash {
  const { r, f, text: t, listed, host } = a;
  const next = neighbours(a), guest = next.length > 0 && next.every((q) => q.kind === 'bedroom' || q.kind === 'dorm' || q.kind === 'apartment' || q.kind === 'living');
  const sport = /gym|recreation|fieldhouse/.test(host) || f.use === 'gym';
  const says = /shower/.test(`${t} ${listed}`);
  const publicName = /restroom|washroom|toilet|lobby|public|staff|guest/.test(t);
  const showers = says || (a.lives && !r.src.tenant && !publicName && (/bath/.test(t) || f.plan.floor.level !== 0));
  const homely = r.kind === 'bathroom' || guest || (a.lives && showers && r.area < 11);
  const single = (/single|individual|family|private|powder/.test(t) && r.area < 16) || (guest && r.area < 14) || (/accessible/.test(t) && !sexOf(t) && r.area < 13);
  let sex = sexOf(t);
  if (!sex && !NEUTRAL.test(t) && !showers && !WOMEN.test(low(f.b.name, f.L.name))) {
    const peers = f.plan.rooms.filter((q) => q.kind === 'restroom' && q.reached && !q.src.unit && q.area >= 13 && q.src.tenant === r.src.tenant && !sexOf(low(q.src.name, q.src.use)) && !NEUTRAL.test(low(q.src.name, q.src.use)));
    const i = peers.indexOf(r);
    if (i >= 0 && i % 2 === 0 && peers[i + 1]) sex = 'm';
  }
  return {
    showers: showers || (r.kind === 'bathroom' && !/powder|accessible/.test(t)) || (sport && /changing/.test(t)),
    homely, single, men: sex === 'm',
    crowd: /stadium|arena|event|performing|auditorium/.test(host),
    sinksOnly: listed === 'sink' && /sink|wash/.test(t),
  };
}

function cookOf(a: About): Cook {
  const { r, f, text, listed, host, firm } = a, raw = String(r.src.kind).toLowerCase(), all = `${text} ${listed}`;
  const c: Cook = { style: 'break', hot: false, lounge: false, vending: false, coffee: false, drinks: false, lockers: false, dish: false, serve: false, bake: false, fry: false, pizza: false, seats: Math.floor(makeRng(5, f.b.id)() * 3) };
  c.coffee = /coffee_bar|coffee bar|espresso/.test(all);
  c.drinks = /beverage_station|fuel station|nutrition/.test(all);
  if (raw === 'break_room' || /break ?room|staff (room|lounge)|kitchenette|snack room/.test(text)) {
    c.lounge = /lounge/.test(text);
    c.vending = /vending|snack/.test(all) || (r.area > 22 && /lab|workshop|warehouse|hospital|school|academic|research|industrial/.test(host));
    c.lockers = /workshop|warehouse|grocery|retail|industrial/.test(host);
    if (/community kitchen|shared kitchen|residents/.test(text) && !/kitchenette/.test(text)) { c.style = 'shared'; c.hot = true; c.vending = false; }
    return c;
  }
  const eats = a.trade === 'restaurant' || a.trade === 'cafe' || a.trade === 'bar';
  const next = neighbours(a).map((q) => q.kind);
  const communal = /community|shared|resident|student|crew|fire station|life.skills|teaching|cooking class|simulation|smart kitchen/.test(text);
  const trade = /commercial|catering|production|hospital|serving|prep|test kitchen|research|deli|bakery|eatery|banquet|grill|tavern/.test(text) || /prep_table|grill|pizza_oven/.test(listed);
  let pro: boolean;
  const serves = eats || /commercial|dish ?wash|back-of-house|commissary/.test(text);
  if (serves) pro = true;
  else if (communal || /seating|demonstration/.test(text)) pro = false;
  else if (trade || r.kind === 'kitchen_pro') pro = !(host === 'dorm' && !trade && !next.includes('dining') && r.area < 70);
  else if (/hospital|stadium|arena|grocery|convenience|lab|school|hotel/.test(host) || FOOD.test(host)) pro = r.area >= 25;
  else if (next.some((k) => k === 'restaurant' || k === 'cafe' || k === 'bar')) pro = true;
  else if (raw === 'kitchen' && /mixed_use|office|retail|worship|community/.test(host)) pro = r.area >= 35;
  else pro = r.area > 70 && !/fire station/.test(low(f.b.name));
  if (!pro) {
    c.style = 'shared'; c.hot = true;
    return c;
  }
  c.style = 'pro';
  const what = `${all} ${firm} ${FOOD.test(host) ? `${host} ${low(f.b.name)}` : ''}`;
  c.dish = /dish ?wash/.test(text);
  c.serve = /serving|servery/.test(text);
  c.bake = /bak|bread|pastry|crumbl|donut/.test(what);
  const cold = /back-of-house prep|\btea\b|no cooking|warming|catering support|smoothie|blending|ice.?cream|baskin|frozen yogurt|juice|boba|dessert|coffee|dunkin|starbucks/.test(what);
  const listedCold = !!listed && !/range|grill|oven|stove|fryer/.test(listed);
  c.hot = !c.dish && !listedCold && !(cold && !/range|grill/.test(listed));
  c.fry = c.hot && !c.bake && /fast_food|burger|chicken|wings|fries|fish|culver|mcdonald|wendy|cane's|popeye|kfc|\bpub\b|\bbar\b|tavern/.test(what);
  c.pizza = c.hot && r.area > 50 && /pizza_oven|wood.?fired|pizzeria/.test(what);
  if (/coffee|espresso|starbucks|dunkin/.test(what) || (a.trade === 'cafe' && !c.bake && !cold)) c.coffee = true;
  return c;
}

function washdayOf(a: About): Washday {
  const { text, firm, host, f, r } = a, what = `${text} ${firm}`;
  if (/pressing|ironing/.test(text)) return { style: 'press' };
  if (/cleaner|garment/.test(what)) return { style: 'cleaners' };
  if (/housekeeping|hospital|hotel laundry|team laundry/.test(text) || (host === 'hotel' && !/guest/.test(text))) return { style: 'works' };
  if (a.trade === 'laundry' || host === 'laundry' || /laundromat|coin/.test(what) || /laundr/.test(low(f.b.name))) return { style: 'coin' };
  if (r.area < 12 && /greek|house|apartments|mixed_use/.test(host)) return { style: 'home' };
  return { style: 'shared', quiet: /greek|house/.test(host) };
}

function furnish(f: Floor, r: PRoom): Laid | undefined {
  if (!owns(f, r)) return undefined;
  const a = about(f, r), F = new Fit(f, r, makeRng(31, `${f.b.id}:${f.plan.floor.level}:${r.src.id}`));
  if (!F.sides.length || !F.open) return undefined;
  const ok = r.kind === 'restroom' || r.kind === 'bathroom' ? washroom(F, washOf(a))
    : r.kind === 'laundry' ? laundry(F, washdayOf(a), /recycl/.test(a.text))
    : kitchen(F, cookOf(a));
  return ok ? { items: F.items, npcs: [] } : undefined;
}

export function refinish(f: Floor, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish | void {
  if (!owns(f, r) || r.look?.floor || r.look?.weave || fin.floor.startsWith('lib:own:')) return;
  const rec = (r.src.finish && f.L.finishes?.[r.src.finish]) || {};
  const floor = low(r.src.floorMaterial || rec.floor), wall = low(r.src.wallMaterial || rec.wall);
  let look: Look;
  if (r.kind === 'restroom' || r.kind === 'bathroom') {
    if (!/carpet|wood|plank/.test(floor)) return;
    look = { floor: 'ceramic_tile' };
  } else if (r.kind === 'kitchen' || r.kind === 'kitchen_pro') {
    if (floor !== 'quarry_tile' && (floor || r.kind !== 'kitchen_pro')) return;
    const style = cookOf(about(f, r)).style;
    if (style === 'pro') return;
    look = { floor: 'luxury_vinyl_plank' };
    if (wall === 'frp_panel' && !r.look?.wall) { look.wall = 'painted_drywall'; look.wc = 0xe6e0d4; }
  } else return;
  const src = { ...r.src, floorMaterial: look.floor, ...(look.wall ? { wallMaterial: look.wall } : {}) };
  const g = finishFor({ ...r, src }, { ...r.look, ...look });
  return { ...fin, floor: g.floor, fc: g.fc, turned: g.turned, ...(look.wall ? { wall: g.wall, wc: g.wc, wainscot: g.wainscot } : {}) };
}

export const pass: Pass = { room: furnish, finish: refinish, draw: (_f, stage) => drawService(stage) };
