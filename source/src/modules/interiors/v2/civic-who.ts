import type { Building, Business } from '../../../core/data.ts';
import type { Use } from '../kinds.ts';

export type Trade = 'hall' | 'post' | 'police' | 'fire' | 'office' | 'bank' | 'clinic' | 'dental' | 'therapy' | 'counsel';

const low = (s: unknown) => String(s ?? '').toLowerCase();

const SCHOOLING = /institute|academy|training|college|school of|faculty|museum|church|storage|prop\b|burn building|apartments?\b(?!.*office)|garage|chiller|generator/;
const CIVIC: [Trade, RegExp][] = [
  ['post', /post office|postal|\busps\b/],
  ['police', /\bpolice\b|sheriff|public safety|department of public safety/],
  ['fire', /fire (station|department|dept|house|company)|firehouse|engine (house|company)/],
  ['hall', /city hall|town hall|city building|municipal|courthouse|court house|federal building|county (building|courthouse|clerk|office)|township|assessor|state (regional )?office|regional office building|government (center|centre|building|office)|civic center|public defender|state'?s attorney|social security|secretary of state|\bdmv\b|driver services|housing authority|public works/],
];

export function civicNamed(name: string | undefined): Trade | undefined {
  const n = low(name);
  if (!n || (SCHOOLING.test(n) && !/post office/.test(n))) return undefined;
  return CIVIC.find(([, re]) => re.test(n))?.[0];
}

function care(s: string): Trade {
  if (/hospital/.test(s)) return 'clinic';
  if (/dent(al|ist)|orthodont|endodont|periodont|oral surg/.test(s)) return 'dental';
  if (/physical therapy|physiotherap|rehab|occupational therapy|sports recovery/.test(s)) return 'therapy';
  if (/counsel|psycholog|psychotherap|group therapy|speech|behavioral|massage|wellness coaching/.test(s) || (/\btherapy\b/.test(s) && !/radiation|infusion|iv /.test(s))) return 'counsel';
  return 'clinic';
}

const BANKING = /\bbank|credit union|savings|trust company/;
const CARE_NAME = /clinic|dental|dentist|orthodont|chiropract|pediatric|medical|health ?care|health center|urgent care|physician|optometr|dermatolog|oncology|orthopedic|surgery|therapy|counsel|hospital/;
const OFFICE_NAME = /\blaw\b|attorney|legal|insurance|accounting|\bcpa\b|realty|real estate|administration|administrative|personnel services|admissions and records|office building|\boffices?\b|headquarters|executive center/;

export function tradeOf(t: Business): Trade | undefined {
  const cat = low(t.category), sub = low(t.subcategory), name = low(t.name);
  const civic = civicNamed(sub) ?? (/^(service|office|government|civic|public)?$/.test(cat) ? civicNamed(name) : undefined);
  if (civic) return civic;
  if (/^(government|civic|public)/.test(cat)) return 'hall';
  if (/bank|financ|credit|insurance/.test(cat)) {
    if (sub) return BANKING.test(sub) && !/insurance|advis/.test(sub) ? 'bank' : 'office';
    return BANKING.test(name) ? 'bank' : 'office';
  }
  if (/health|medic|clinic|doctor|dent|hospital/.test(cat)) return care(sub || name);
  if (/office|legal|real_estate|property|agency|company/.test(cat)) return /warehouse|radio station|television station|machining/.test(sub) ? undefined : 'office';
  if (cat === 'service') return /cowork|serviced office/.test(sub) ? 'office' : undefined;
  if (cat === 'apartments') return /property management|real estate|brokerage|headquarters/.test(sub) ? 'office' : undefined;
  return undefined;
}

const settled = (t: Business) => !/mobile|kiosk|street/.test(low(t.storefront));

const NEVER = new Set<Use>(['stadium', 'arena', 'parking', 'library', 'dining', 'union', 'dorm', 'hotel', 'gym', 'museum', 'theater', 'worship', 'arts']);
const OTHER_PLANS = /workshop|warehouse|retail|studio|event_venue|academic|school|auto|restaurant|cafe|bar$|recreation|transit|utility|barn|museum|apartments|mixed_use|house|dorm/;

export function tradeOfBuilding(b: Building, tenants: Business[], use: Use, plan = ''): Trade | undefined {
  const n = low(b.name), kind = low(b.kind), lk = low(plan);
  const named = civicNamed(n);
  if (named) return named;
  if (NEVER.has(use)) return undefined;
  const here = tenants.filter(settled), ours = here.map(tradeOf).filter((q): q is Trade => !!q), rest = here.length - ours.length;
  const lead = here.find((t) => t.storefront === 'whole_building' && tradeOf(t));
  const main = (): Trade => {
    const l = lead && tradeOf(lead);
    if (l) return l;
    if (ours.includes('bank') && (ours.length <= 3 || BANKING.test(n))) return 'bank';
    const count = new Map<Trade, number>();
    for (const q of ours) count.set(q, (count.get(q) ?? 0) + 1);
    const [top, k] = [...count].sort((p, q) => q[1] - p[1])[0];
    return k * 2 > ours.length && (ours.length < 3 || top === 'office' || CARE_NAME.test(n)) ? top : 'office';
  };

  if (use === 'academic' || use === 'research') {
    if (ours.length && !rest && /clinic/.test(lk)) return main();
    return /administration|administrative|personnel services|admissions and records|^office (for|of)\b/.test(n) && (!lk || lk === 'office' || lk === 'civic') ? 'office' : undefined;
  }
  if (use === 'apartments' || use === 'house' || use === 'industrial') return undefined;

  if (use === 'medical') {
    if (/ambulance/.test(n)) return undefined;
    if (/^(academic|lab|event_venue)$/.test(lk)) return undefined;
    if (lk === 'office' || /leadership|administration|quality excellence/.test(n)) return 'office';
    const cares = ours.filter((q) => q !== 'office' && q !== 'bank');
    if (!cares.length && rest && ours.length) return 'office';
    return cares[0] ?? care(n);
  }
  if (use === 'civic') return ours.length ? main() : 'hall';
  if (OTHER_PLANS.test(lk) || (lk === 'community' && !/office/.test(n))) return undefined;
  if (lk === 'bank') return 'bank';

  if (use === 'office') {
    if (/club|depot|filling station|senior/.test(n)) return undefined;
    if (ours.length) {
      if (ours.length === 1 && (b.levels || 1) >= 4 && main() !== 'bank') return 'office';
      if (rest && (b.levels || 1) <= 2 && !lead && !/office/.test(n)) return undefined;
      return main();
    }
    if (rest && (b.levels || 1) <= 3 && !/office/.test(n)) return undefined;
    if (BANKING.test(n) && !rest) return 'bank';
    if (CARE_NAME.test(n)) return care(n);
    return 'office';
  }
  if (ours.length) return rest ? undefined : main();
  if (rest || !n || /historic|former|food bank|blood bank/.test(n)) return undefined;
  if (BANKING.test(n) && /bank\b|credit union/.test(n)) return 'bank';
  if (CARE_NAME.test(n)) return care(n);
  if (OFFICE_NAME.test(n) || /office/.test(kind)) return 'office';
  return undefined;
}
