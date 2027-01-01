import type { Building, Business } from '../../../core/data.ts';

const KNOWN: Record<string, string> = {
  'Illini Union': 'Student union', 'Yeh Student Center': 'Student center', 'City Building': 'City hall', 'Armory': 'Indoor arena', 'Art and Design Building and Krannert Art Museum': 'Academic and museum',
  'Krannert Center for the Performing Arts': 'Performing arts center', 'Foellinger Auditorium': 'Auditorium', 'University of Illinois Observatory': 'Observatory',
  'McFarland Memorial Bell Tower': 'Bell tower', 'Illinois Terminal': 'Train and bus station', 'Orpheum Champaign': 'Children’s museum',
  'Japan House': 'Cultural center', 'La Casa Cultural Latina': 'Cultural center', 'Native American House': 'Cultural center',
  'Alice Campbell Alumni Center': 'Alumni center', 'Levis Faculty Center': 'Faculty club', 'Historic Cattle Bank': 'Historic building',
  'Lake House': 'Park building', 'Seward Staley Illini Grove': 'Grove', 'Wolfe School': 'Offices', 'University YMCA': 'Community center',
  'Channing-Murray Foundation': 'Campus ministry', 'Cohen Center for Jewish Life': 'Jewish center', "St John's Catholic Newman Center": 'Campus ministry',
  'Beckman Institute': 'Research center', 'National Center for Supercomputing Applications': 'Research center', 'NCSA Petascale Computing Facility': 'Supercomputing center',
  'University of Illinois Pollinatarium': 'Science center', 'Illini Union Bookstore': 'Bookstore', 'Illini Media Building': 'Offices',
  'Disability Resources and Educational Services': 'Student services', 'Admissions and Records Building': 'University offices',
  'Public Safety Building': 'Public safety', 'State Regional Office Building': 'Government offices', 'Champaign Police Department': 'Police station',
  'Kenney Gymnasium': 'Dance studios', 'Kenney Gymnasium Annex': 'Dance studios', 'Stock Pavilion': 'Livestock pavilion',
  'Champaign Armory': 'Event hall', 'ClarkLindsey': 'Senior living', 'CU Potters': 'Pottery studio',
  'Girls Rock! Champaign-Urbana': 'Music program', 'Don Moyer Boys & Girls Club': 'Youth club', 'Crisis Nursery': 'Child care',
  'Kavita and Lalit Bahl Smart Bridge': 'Bridge', 'Filler Marching Illini Instructional Tower': 'Band tower', 'College of Veterinary Medicine Equine Lameness Arena': 'Veterinary arena',
};

const GREEK = /^(?:(?:Alpha|Beta|Gamma|Delta|Epsilon|Zeta|Eta|Theta|Iota|Kappa|Lambda|Mu|Nu|Xi|Omicron|Pi|Rho|Sigma|Tau|Upsilon|Phi|Chi|Psi|Omega)\s*){2,3}/;
const SORORITY = /^(?:Alpha (?:Chi Omega|Delta Pi|Epsilon Phi|Gamma Delta|Omicron Pi|Phi|Xi Delta)|Chi Omega|Delta (?:Delta Delta|Gamma|Zeta)|Gamma Phi Beta|Kappa (?:Alpha Theta|Delta|Kappa Gamma)|Phi Mu|Pi Beta Phi|Sigma (?:Delta Tau|Kappa)|Zeta Tau Alpha)\b/;

const RULES: [RegExp, string][] = [
  [/\bround barn\b/i, 'Historic barn'], [/\bpower plant\b/i, 'Power plant'], [/\bpavilion\b/i, 'Pavilion'],
  [/\bmuseum$/i, 'Museum'], [/\btheat(?:er|re)$/i, 'Theater'], [/\bauditorium$/i, 'Auditorium'],
  [/\bice arena\b/i, 'Ice rink'], [/\brecreation center\b/i, 'Recreation center'], [/\btennis center\b/i, 'Tennis center'],
  [/\b(?:football|basketball|baseball|softball|golf) (?:facility|center|complex|house|training center)\b/i, 'Athletics facility'],
  [/\bconcessions\b/i, 'Concessions'], [/\blocker room\b/i, 'Locker rooms'],
  [/\bgymnasium$/i, 'Gymnasium'], [/\bcultural center\b/i, 'Cultural center'], [/\bcommunity center\b/i, 'Community center'],
  [/\b(?:elementary|middle|high|nursery) school\b/i, 'School'], [/\bcity hall\b/i, 'City hall'], [/\bcourthouse\b/i, 'Courthouse'],
  [/\bfire station\b/i, 'Fire station'], [/\bpost office\b/i, 'Post office'],
  [/\bstudent services\b/i, 'Student services'], [/\b(?:administration|administrative|personnel services)\b/i, 'Offices'],
  [/\bresearch (?:center|laboratory|lab)\b|\bcomputing facility\b/i, 'Research center'],
  [/\bfood service building\b|\bdining\b/i, 'Dining hall'], [/\bco-?op\b/i, 'Co-op house'],
];

const TRADE: Record<string, string> = { fitness: 'Gym', entertainment: 'Entertainment venue', restaurant: 'Restaurant', fast_food: 'Restaurant', cafe: 'Café', bar: 'Bar', store: 'Store', grocery: 'Grocery', salon: 'Salon', health: 'Clinic', hotel: 'Hotel', bank: 'Bank' };

const index = new WeakMap<readonly Business[], Map<string, Business[]>>();
function tenants(all: readonly Business[] | undefined, id: string): readonly Business[] {
  if (!all) return [];
  let m = index.get(all);
  if (!m) {
    m = new Map();
    for (const t of all) if (t?.buildingId) { const l = m.get(t.buildingId); if (l) l.push(t); else m.set(t.buildingId, [t]); }
    index.set(all, m);
  }
  return m.get(id) ?? [];
}

export function siteLabel(b: Pick<Building, 'id' | 'name' | 'kind'>, all: readonly Business[] | undefined, usual: string): string {
  const n = (b.name ?? '').trim(), k = b.kind as string;
  if (Object.hasOwn(KNOWN, n)) return KNOWN[n];
  if (k === 'parking' || k === 'library' || k === 'religious') return usual;
  if (k === 'residential' || k === 'greek_house' || k === 'house' || k === 'dorm') {
    if (/sorority/i.test(n) || SORORITY.test(n)) return 'Sorority house';
    if (/fraternity/i.test(n) || GREEK.test(n) || /^(?:Acacia|Farm ?House)$/.test(n)) return 'Fraternity house';
  }
  if (/^(?:academic|other|utility|canopy|dorm|dining|house)$/.test(k)) for (const [re, label] of k === 'utility' || k === 'canopy' ? RULES.slice(0, 3) : RULES) if (re.test(n)) return label;
  if (k === 'academic' || k === 'other' || k === 'residential') {
    const low = n.toLowerCase(), own = tenants(all, b.id).find((t) => t.name && (t.name.toLowerCase() === low || (k === 'other' && t.name.toLowerCase().startsWith(`${low} `))));
    if (own && Object.hasOwn(TRADE, own.category)) return TRADE[own.category];
  }
  return usual;
}
