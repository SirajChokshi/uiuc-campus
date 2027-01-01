import type { Business } from '../../../core/data.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { purposeOf, type RoomPurpose } from './sense-purpose.ts';
import { tradeOf as lineOf } from './sense-trades.ts';
import { hash } from './tpl-b-room.ts';

export type Line =
  | 'plain' | 'faculty' | 'lab' | 'tech' | 'design' | 'media' | 'music' | 'law' | 'finance' | 'realty' | 'counsel' | 'records'
  | 'medical' | 'vet' | 'therapy' | 'kids' | 'faith' | 'civic' | 'safety' | 'sport' | 'auto' | 'shopfloor' | 'farm'
  | 'retail' | 'grocery' | 'food' | 'beauty' | 'culture' | 'lodging' | 'post' | 'admin';

const BY_TRADE: Record<string, Line> = {};
const put = (l: Line, names: string) => { for (const n of names.split(' ')) BY_TRADE[n] = l; };
put('law', 'law'); put('finance', 'finance bank'); put('realty', 'real_estate'); put('tech', 'tech engineering electronics repair coworking');
put('lab', 'biotech'); put('design', 'design photo_studio craft pottery'); put('media', 'media printing'); put('music', 'instruments records music_school music_venue');
put('medical', 'medical dental optometry eyewear urgent_care donation pharmacy'); put('vet', 'veterinary pets'); put('therapy', 'physical_therapy chiropractic massage');
put('counsel', 'counseling psychic'); put('kids', 'pediatrics childcare tutoring'); put('sport', 'gym yoga climbing martial_arts group_fitness bikes skate');
put('auto', 'auto_repair car_wash car_dealer'); put('shopfloor', 'contractor hardware self_storage'); put('post', 'post_office');
put('retail', 'retail tailoring hobby books jewelry pawn flowers clothing furniture showroom gifts smoke discount'); put('grocery', 'grocery international_grocery convenience liquor butcher specialty_food');
put('beauty', 'hair barber nails tattoo tanning spa beauty'); put('culture', 'art museum theater event_venue escape_room tickets'); put('faith', 'funeral'); put('food', 'catering'); put('civic', 'transit'); put('sport', 'bowling'); put('shopfloor', 'laundry'); put('media', 'gaming_lounge');

const BY_BUILDING: Record<string, Line> = {
  government: 'civic', police: 'safety', fire_station: 'safety', post_office: 'post', transit: 'civic', funeral: 'faith', bank: 'finance',
  clinic: 'medical', hospital: 'medical', veterinary: 'vet', pharmacy: 'medical', auto: 'auto', workshop: 'shopfloor', warehouse: 'shopfloor', utility: 'shopfloor',
  barn: 'farm', greenhouse: 'farm', worship: 'faith', museum: 'culture', theater: 'culture', event: 'culture', gym: 'sport', arena: 'sport', stadium: 'sport',
  shop: 'retail', grocery: 'grocery', restaurant: 'food', cafe: 'food', bar: 'food', dining_hall: 'food', salon: 'beauty', hotel: 'lodging', apartments: 'lodging',
  arts: 'design', library: 'faculty', research: 'lab',
};

const WORDS: [RegExp, Line][] = [
  [/real estate|realty/, 'realty'],
  [/research subjects|research compliance|human resources|\bhr\b|benefits office|payroll|personnel/, 'admin'],
  [/learning resource|laboratory high school|\blab school/, 'faculty'],
  [/\bfsi\b|fire service/, 'safety'],
  [/painting|sculpture|printmaking|art studio/, 'design'],
  [/enterpriseworks|research park/, 'tech'],
  [/\bigb\b|beckman|carl r\. woese/, 'lab'],
  [/administrative information/, 'tech'],
  [/veterinar|animal (hospital|clinic|cancer|care)|wildlife medical|\b(dog|cat|pet)s?\b/, 'vet'],
  [/physical therapy|rehab|chiropract|massage/, 'therapy'],
  [/counsel|advis|coaching|casework|social work|psycholog|disabilit|career serv|veteran|student services|wellness/, 'counsel'],
  [/pediatric|child ?(care|development)|preschool|day ?care|nursery|kindergarten/, 'kids'],
  [/\blaw\b|legal|attorney|lawyer|public defender|courthouse|court ?house/, 'law'],
  [/\bbank|credit union|insur|financ|wealth|lending|mortgage|account|\btax\b|invest/, 'finance'],
  [/leasing|realty|real estate|property manag|resident services|housing office/, 'realty'],
  [/records|archives? (office|research)|university archives|admissions|registrar/, 'records'],
  [/athletic|basketball|softball|baseball|football|soccer|gymnas|fitness|recreation|\bcoach/, 'sport'],
  [/police|sheriff|fire (station|service|department)|\bifsi\b|security/, 'safety'],
  [/pastor|parish|\bchurch\b(?! (st|street)\b)|ministry|clergy|\brectory|ministries|institute of religion|chabad|hillel|synagogue|mosque|newman/, 'faith'],
  [/radio|\bfm\b|television|broadcast|news|journalis|\bpress\b|publish|media/, 'media'],
  [/record co|music|orchestra|choir|\bband\b/, 'music'],
  [/architect|design|ceramics|for the arts|fine (and|&) applied|landscape|art (and|&) design|photograph|dance/, 'design'],
  [/comput|software|info(rmation)? tech|technology|supercomput|\bncsa\b|wolfram|yahoo|engineer|electric|robot|siebel|coordinated science|innovation cent|at&t/, 'tech'],
  [/chem|biolog|physic|geolog|astronom|laborator|research|science|survey|genetic|genomic|biochem|microbio|entomolog|kinesiolog|scientific/, 'lab'],
  [/physician|provider|clinic|medical|health|hospital|nurs|patient|dentist|dental|admitting|dosimetry|oncolog|cardiolog|\bcarle\b/, 'medical'],
  [/\bfarm|dairy|milking|agronom|crop|usda|livestock|beef|swine|poultry/, 'farm'],
  [/bookstore/, 'retail'],
  [/facilit|maintenance|technician|plant staff|machin|fabricat|chiller|warehouse|supply|construction|estimating|motor pool|car pool/, 'shopfloor'],
  [/faculty|department of|professor|dean|graduate|studies|public affairs/, 'faculty'],
  [/administration|administrative|foundation|philanthrop|association|university office|university suite/, 'admin'],
];
const SHOPFRONT = new Set<Line>(['food', 'retail', 'grocery', 'beauty']);
const read = (t: string) => WORDS.find(([re]) => re.test(t))?.[1];
const soft = (l: Line | undefined) => l === 'faculty' || l === 'admin';

const FOODS = /^(restaurant|fast_food|cafe|campus_dining|dessert|bar)$/;
export function lineOfTenant(t: Business): Line | undefined {
  if (FOODS.test(t.category ?? '')) return 'food';
  const sub = `${t.subcategory ?? ''}`.toLowerCase();
  if (/auto parts/.test(sub)) return 'auto';
  if (/woodwork/.test(sub)) return 'shopfloor';
  if (/record label/.test(sub)) return 'music';
  if (/association/.test(sub)) return 'admin';
  return BY_TRADE[lineOf(t)] ?? read(`${t.subcategory ?? ''} ${t.name ?? ''}`.toLowerCase());
}

export interface Work { line: Line; purpose: RoomPurpose; tenant?: Business }

function occupant(f: Floor, r: PRoom, p: RoomPurpose): Business | undefined {
  const own = (r.src.tenant ? f.tenant(r.src.tenant) : undefined) ?? p.tenant;
  if (own) return own;
  const list = (f.tenants ?? []).filter((t) => t.category !== 'apartments');
  if (!list.length || /^(office|community|academic|research|dorm|apartments|house|greek|school|library|union|mixed_use|worship|government)$/.test(p.building)) return undefined;
  if (list.length === 1) return list[0];
  const first = lineOfTenant(list[0]);
  return first && list.every((t) => lineOfTenant(t) === first) ? list[0] : undefined;
}

const firmsOf = (f: Floor) => (f.tenants ?? []).flatMap((t) => {
  const l = lineOfTenant(t);
  return l && !SHOPFRONT.has(l) && /^(office|bank|health)$/.test(t.category ?? '') ? [{ t, l }] : [];
});

export function workOf(f: Floor, r: PRoom): Work {
  const purpose = purposeOf(f, r), tenant = occupant(f, r, purpose);
  const own = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase(), house = `${f.b.name ?? f.L.name ?? ''}`.toLowerCase();
  const said = read(own), b = purpose.building, fixed = BY_BUILDING[b];
  const upstairs = f.plan.floor.level > 0;
  const done = (line: Line): Work => ({ line, purpose, tenant });
  if (purpose.id === 'leasing_office') return done('realty');
  if (purpose.id === 'counseling_room') return done('counsel');
  let biz = tenant && lineOfTenant(tenant);
  if (biz && SHOPFRONT.has(biz) && (b === 'office' || b === 'community' || b === 'theater' || b === 'worship' || (upstairs && !r.src.tenant))) biz = undefined;
  if (biz) return done(said === 'counsel' || said === 'realty' ? said : biz);
  const guessed = !tenant && purpose.trade ? BY_TRADE[purpose.trade] : undefined;
  if (guessed && !SHOPFRONT.has(guessed)) return done(guessed);
  if (fixed && fixed !== 'lab' && fixed !== 'faculty' && fixed !== 'design' && fixed !== 'lodging') return done(said === 'therapy' || said === 'kids' || said === 'counsel' ? said : fixed);
  const named = /bank building/.test(house) ? undefined : read(house);
  if (said && !soft(said)) return done(said);
  if (named) return done(named);
  if (said) return done(said);
  if (b === 'research') { const firms = firmsOf(f); if (firms.length > 3 && firms.filter((q) => q.l === 'tech').length * 2 >= firms.length) return done('tech'); }
  if (fixed) return done(fixed);
  if (f.b.kind === 'religious') return done('faith');
  if (/^(academic|school|union|community)$/.test(b)) return done('faculty');
  if (b === 'office') {
    const all = firmsOf(f), firms = all.length > 1 ? all : [];
    if (firms.length && r.kind === 'office' && !/for lease/.test(own)) { const q = firms[hash(`${f.b.id}/${r.src.unit ?? r.src.id}`) % firms.length]; return { line: q.l, purpose: { ...purpose, trade: lineOf(q.t) }, tenant: q.t }; }
    const n = (l: Line) => firms.filter((q) => q.l === l).length, top = firms.map((q) => q.l).sort((p, q) => n(q) - n(p))[0];
    if (top && n(top) * 2 >= firms.length) return done(top);
    if (f.b.kind === 'academic') return done('admin');
  }
  if (b === 'mixed_use' && r.kind === 'lobby' && !/office/.test(own)) return done('lodging');
  if (b === 'mixed_use' && /management/.test(own)) return done('realty');
  return done('plain');
}
