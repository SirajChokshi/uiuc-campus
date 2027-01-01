import type { Business } from '../../../core/data.ts';
import { polyArea } from '../geom.ts';
import { useOf } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { tradeOf } from './sense-trades.ts';
import { senseOf, type BuildingType } from './sense-type.ts';

export type Work =
  | 'office' | 'admin' | 'faculty' | 'research' | 'letters' | 'social' | 'business' | 'math' | 'compute' | 'engineer' | 'physics'
  | 'chem' | 'bio' | 'geology' | 'water' | 'nature' | 'crops' | 'livestock' | 'farm' | 'astro' | 'psych'
  | 'art' | 'ceramics' | 'design' | 'music' | 'stage' | 'media' | 'print'
  | 'church' | 'jewish' | 'muslim' | 'faith'
  | 'medical' | 'dental' | 'eyes' | 'therapy' | 'vet' | 'speech' | 'counsel'
  | 'law' | 'finance' | 'realty' | 'civic' | 'police' | 'fire' | 'post'
  | 'sport' | 'fitness' | 'greek' | 'dorm' | 'culture' | 'community' | 'kids' | 'school' | 'library'
  | 'auto' | 'dealer' | 'works' | 'build' | 'warehouse' | 'retail' | 'food' | 'coffee' | 'hotel';

const STRIKING = new Set<Work>(['church', 'jewish', 'muslim', 'medical', 'dental', 'eyes', 'therapy', 'vet', 'police', 'fire', 'music', 'stage',
  'art', 'ceramics', 'design', 'geology', 'water', 'crops', 'farm', 'sport', 'fitness', 'auto', 'dealer', 'works', 'build',
  'warehouse', 'post', 'kids', 'greek']);
export const striking = (w: Work) => STRIKING.has(w);

const WORDS: [RegExp, Work][] = [
  [/research subjects|research compliance|human resources|payroll/, 'admin'],
  [/environmental health|health and safety|occupational safety/, 'works'],
  [/channing-murray/, 'faith'],
  [/\bncsa\b|supercomput|computing facility/, 'compute'],
  [/fire (station|service|dep|training|rescue)|\bi?fsi\b|firefight/, 'fire'],
  [/police|sheriff|public safety/, 'police'],
  [/post office|postal/, 'post'],
  [/jewish|synagogue|chabad|hillel|temple israel/, 'jewish'],
  [/mosque|islamic|muslim/, 'muslim'],
  [/unitarian|buddhist|hindu|bahai|interfaith/, 'faith'],
  [/\bchurch\b(?! (st|street|ave|road|rd)\b)|ministr(y|ies)|catholic|lutheran|methodist|baptist|presbyterian|newman center/, 'church'],
  [/veterinar|animal (hospital|clinic|cancer|care|emergency)|wildlife medical|\bpet (clinic|hospital)/, 'vet'],
  [/dental|dentist|orthodon/, 'dental'],
  [/optom|eye ?care|eyewear|ophthalm|vision (center|clinic)/, 'eyes'],
  [/speech (and|&|-)? ?(hearing|language)|speech therap|audiolog/, 'speech'],
  [/chiropract|physical therapy|rehabilitat|acupunct|massage/, 'therapy'],
  [/counsel|behavioral health|mental health|psychotherap|social work|disabilit|veterans? (center|services)|career (center|services)/, 'counsel'],
  [/psycholog|children's research/, 'psych'],
  [/lodging|hotel|motel/, 'hotel'],
  [/astronom|observatory|planetarium/, 'astro'],
  [/geolog|geoscien|earth science/, 'geology'],
  [/water survey|hydrolog|atmospheric|climat|weather|water resources/, 'water'],
  [/natural (resource|history)|ecolog|wildlife|entomolog|forestry|prairie research|environmental/, 'nature'],
  [/animal science|stock pavilion|livestock|dairy|milking|\bbeef|swine|poultry|equine|\bhorse|meat science/, 'livestock'],
  [/agricultur|agronom|\bcrop|soybean|horticult|plant (science|biology)|greenhouse|pest management|turf|seed/, 'crops'],
  [/\bfarm|\bbarn\b/, 'farm'],
  [/ceramic|pottery|kiln/, 'ceramics'],
  [/architect|landscape|urban planning|interior design|design (research|studio|center)|industrial design/, 'design'],
  [/\bdance|theat(er|re)|performing arts|drama/, 'stage'],
  [/music|orchestra|\bband\b|choir|record label|instrument store/, 'music'],
  [/painting|sculpture|printmaking|art (and|&) design|fine (and|&)? ?(applied )?arts|\bart (studio|building|museum|gallery)|gallery|museum|photograph(?!ic services)/, 'art'],
  [/print(ing)?\b|university press|archive press|publish|\bpress\b(?! box)/, 'print'],
  [/radio|television|broadcast|journalis|news|media/, 'media'],
  [/\blaw\b|legal|attorney|lawyer|public defender|courthouse|state's attorney/, 'law'],
  [/insur|financ|wealth|invest|loan|mortgage|account|\btax\b|credit union|\bbank\b(?! building)/, 'finance'],
  [/real estate|realty|leasing|property manag/, 'realty'],
  [/athletic|football|basketball|baseball|softball|soccer|stadium|volleyball|wrestling/, 'sport'],
  [/recreation|fitness|\bgym|kinesiolog/, 'fitness'],
  [/child ?(care|development)|preschool|pre-school|day ?care|early learning|nursery|montessori/, 'kids'],
  [/cultural|culture center|native american|american indian|japan house/, 'culture'],
  [/car dealer|auto sales|dealership|used car/, 'dealer'],
  [/\bauto|car wash|\btire|car pool|motor pool|body shop|transmission/, 'auto'],
  [/hvac|plumbing|heating|woodwork/, 'works'],
  [/construction|contractor|builder|roofing/, 'build'],
  [/hvac|plumbing|heating|chiller|maintenance|facilit|woodwork|machine shop|locksmith|hardware|repair|utilit|power plant|electric company/, 'works'],
  [/warehouse|storage|receiving|shipping|wholesale|supply|food stores/, 'warehouse'],
  [/mathemat|\bmath\b|statistic/, 'math'],
  [/physics|superconduct|nuclear/, 'physics'],
  [/engineer|aerodynam|aerospace|robot|fabricat|materials|mechanical|transportation|manufactur/, 'engineer'],
  [/comput|software|info(rmation)? tech|\bncsa\b|cyber|analytics|wolfram|administrative information|information center|data scien/, 'compute'],
  [/chem|bioprocess/, 'chem'],
  [/biolog|biotech|genom|genetic|microbio|physiolog|vivarium|life science|medical science|neuroscien|biochem/, 'bio'],
  [/medic|clinic|hospital|health|nursing|oncolog|plasma|urgent care|physician|pediatric|pharmac|carle\b/, 'medical'],
  [/english|literatur|linguist|philosoph|humanit|classics|language/, 'letters'],
  [/studies|sociolog|anthropolog|history|political|public affairs|government and|labor (&|and) employment|geograph|education/, 'social'],
  [/business|commerce|econom|marketing/, 'business'],
  [/library|archives/, 'library'],
  [/ymca|ywca|community cent|youth club|boys (&|and) girls|senior living/, 'community'],
  [/coffee|roast|cafe|café|espresso/, 'coffee'],
  [/bookstore|book store|market|grocery/, 'retail'],
  [/admissions|registrar|administration|administrative|student services|foundation|philanthrop/, 'admin'],
];
const read = (s: string) => WORDS.find(([re]) => re.test(s))?.[1];

const BY_TRADE: Record<string, Work> = {};
const put = (w: Work, names: string) => { for (const n of names.split(' ')) BY_TRADE[n] = w; };
put('law', 'law'); put('finance', 'finance bank'); put('realty', 'real_estate'); put('compute', 'tech'); put('engineer', 'engineering');
put('bio', 'biotech'); put('design', 'design'); put('art', 'art museum craft photo_studio'); put('ceramics', 'pottery'); put('media', 'media');
put('print', 'printing'); put('music', 'instruments records music_school music_venue'); put('stage', 'theater');
put('medical', 'medical urgent_care donation pharmacy pediatrics'); put('dental', 'dental'); put('eyes', 'optometry eyewear'); put('vet', 'veterinary');
put('therapy', 'physical_therapy chiropractic massage'); put('counsel', 'counseling'); put('kids', 'childcare'); put('school', 'tutoring');
put('fitness', 'gym yoga climbing martial_arts group_fitness'); put('auto', 'auto_repair car_wash'); put('dealer', 'car_dealer');
put('build', 'contractor'); put('works', 'hardware repair laundry bikes'); put('warehouse', 'self_storage'); put('post', 'post_office');
put('civic', 'transit'); put('coffee', 'coffee cafe bakery'); put('retail', 'tailoring'); put('hotel', 'lodging');

const EATS = /^(restaurant|fast_food|cafe|campus_dining|dessert|bar)$/;
const low = (s: unknown) => String(s ?? '').toLowerCase().replace(/[’‘]/g, "'").replace(/_/g, ' ');

function ofTenant(t: Business): Work {
  const cat = low(t.category).replace(/ /g, '_'), sub = low(t.subcategory), trade = tradeOf(t);
  if (/car dealer|auto sales|dealership/.test(sub)) return 'dealer';
  if (/auto parts/.test(sub)) return 'auto';
  if (/record label/.test(sub)) return 'music';
  if (/lodging|hotel/.test(sub)) return 'hotel';
  if (/agricultur|farm equipment/.test(sub)) return 'farm';
  if (/hvac|plumbing|heating|woodwork/.test(sub)) return 'works';
  if (/printing/.test(sub)) return 'print';
  if (/jewel/.test(sub)) return 'retail';
  if (/wholesale|supply/.test(sub) && !/beauty|print/.test(sub)) return 'warehouse';
  if (EATS.test(cat)) return BY_TRADE[trade] ?? 'food';
  if (/speech/.test(sub)) return 'speech';
  const known = BY_TRADE[trade];
  if (known) return known;
  if (/^(store|grocery|convenience|liquor|salon)$/.test(cat)) return 'retail';
  return read(sub) ?? read(low(t.name)) ?? 'office';
}

const BY_TYPE: Partial<Record<BuildingType, Work>> = {
  government: 'civic', transit: 'civic', police: 'police', fire_station: 'fire', post_office: 'post', community: 'community', shelter: 'community',
  apartments: 'realty', mixed_use: 'realty', dorm: 'dorm', greek: 'greek', hotel: 'hotel',
  academic: 'faculty', union: 'admin', school: 'school', research: 'research', library: 'library', arts: 'art', dining_hall: 'food',
  shop: 'retail', grocery: 'retail', salon: 'retail', pharmacy: 'medical', restaurant: 'food', bar: 'food', cafe: 'coffee', laundry: 'works',
  worship: 'church', museum: 'art', theater: 'stage', gym: 'fitness', arena: 'sport', stadium: 'sport',
  bank: 'finance', clinic: 'medical', hospital: 'medical', veterinary: 'vet', auto: 'auto', workshop: 'works', utility: 'works', warehouse: 'warehouse',
  barn: 'farm', greenhouse: 'crops', parking: 'works',
};
const SETTLED = new Set<BuildingType>(['police', 'fire_station', 'post_office', 'dorm', 'greek', 'hotel', 'library', 'bank', 'dining_hall', 'gym', 'stadium', 'parking']);
const CAMPUS = new Set<string>(['academic', 'research', 'library', 'worship', 'civic', 'union', 'dorm', 'apartments']);
const ROOM: [RegExp, Work][] = [[/counsel/, 'counsel'], [/leasing|property manag/, 'realty'], [/pastor|parish/, 'church']];

export function workOf(f: Floor, r: PRoom): Work {
  const type = senseOf(f).type, use = useOf(f.b, f.tenants ?? [], polyArea(footprintOf(f.b))), name = low(f.b?.name || f.L.name), room = low(`${r.src.name ?? ''} ${r.src.use ?? ''}`);
  const own = r.src.tenant ? f.tenant(r.src.tenant) : undefined;
  const all = f.tenants ?? [], lone = !own && all.length === 1 && !CAMPUS.has(use) ? all[0] : undefined;
  const t = own ?? lone;
  if (t && t.category !== 'apartments') {
    const w = ofTenant(t);
    if (own || !((w === 'food' || w === 'coffee' || w === 'retail') && use === 'office')) return w;
  }
  const said = ROOM.find(([re]) => re.test(room))?.[1];
  if (/fraternity|sorority/.test(name)) return 'greek';
  if (use === 'worship' || (type === 'worship' && use !== 'house')) {
    const w = read(name);
    return w === 'jewish' || w === 'muslim' || w === 'faith' ? w : 'church';
  }
  if (r.src.kind === 'leasing_office') return 'realty';
  if (said && said !== 'church') return said;
  if (use === 'dorm') return type === 'greek' ? 'greek' : 'dorm';
  if (use === 'library') return 'library';
  if (use === 'apartments') return 'realty';
  if (use === 'house') return type === 'greek' ? 'greek' : 'office';
  if (SETTLED.has(type) && type !== 'dorm' && type !== 'library') return BY_TYPE[type]!;
  if (type === 'veterinary') return 'vet';
  const w = read(name);
  if (type === 'school') return w === 'kids' ? w : 'school';
  if (type === 'clinic' || type === 'hospital' || use === 'medical') return w && /^(dental|eyes|therapy|vet|speech|counsel)$/.test(w) ? w : 'medical';
  if (w) {
    if ((type === 'warehouse' || type === 'utility') && /warehouse|storage|receiving|stores/.test(name)) return 'warehouse';
    if (use === 'industrial' && (w === 'admin' || w === 'faculty' || w === 'business' || w === 'social')) return BY_TYPE[type] ?? 'works';
    if (w === 'admin' && type === 'government') return 'civic';
    if (w === 'admin' && type === 'arts') return 'art';
    if (w === 'library' && use !== 'academic' && use !== 'research' && use !== 'office') return BY_TYPE[type] ?? 'office';
    if (w === 'social' && use !== 'academic' && use !== 'research') return BY_TYPE[type] ?? 'office';
    return w;
  }
  if (use === 'academic' && (type === 'office' || type === 'union')) return 'faculty';
  if (use === 'research' && type === 'office') return 'research';
  if (use === 'industrial' && !BY_TYPE[type]) return 'works';
  if (use === 'office' && type !== 'bank' && type !== 'research') return 'office';
  return BY_TYPE[type] ?? 'office';
}
