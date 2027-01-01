import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Floor } from './pass.ts';

export type Trade = 'warehouse' | 'store' | 'bulk' | 'feed' | 'hay' | 'dock' | 'mail' | 'shop' | 'garage' | 'shed' | 'stalls' | 'pens';
export interface Job {
  trade: Trade;
  has: Set<string>;
  archive: boolean;
  craft: 'metal' | 'wood' | 'light' | 'general';
  lifts: boolean;
  cars?: { w: number; l: number; most: number; apart: number };
}

const LEAST: Record<string, number> = { warehouse_floor: 60, warehouse: 60, service_bay: 50, barn_floor: 50, loading_dock: 70, workshop: 100, stockroom: 70, storage: 150 };

const KNOWN = new Set(['storage_shelf', 'workbench', 'pallet', 'tool_cabinet', 'animal_stall', 'pallet_rack', 'hay_bale', 'test_rig', 'tractor', 'storage_cabinet', 'car_lift', 'parking_stall', 'hvac_unit', 'prep_table', 'flat_file', 'filing_cabinet', 'folding_table', 'trash_bin', 'lockers', 'book_cart', 'cubbies', 'forklift', 'desk', 'chair', 'computer_workstation', 'electrical_panel', 'column', 'camera', 'stage_platform', 'artwork']);
const OTHER = /\b(vacant|vacated|disused|abandoned|unfurnished|unfinished|empty|decommissioned|for lease|closed)\b|self.?storage|storage units|\bbikes?\b|bicycle|\btrash\b|garbage|waste|recycl|landfill|tipping|baling|sterile|soiled|blood|cat care|kennel|sally ?port|prisoner|dealership|showroom|dealer|zamboni|car wash|wash (tunnel|bay)|automated car|greenhouse|headhouse|potting|conservation|preservation|herbari|insect|(?<!former )print(ing| production)|screen print|costume|brew|ceramic|kiln|harvest floor|curing|farrier|meat|server|crossover|backstage|crawl ?space|tunnel|mechanical and storage|storage and mechanical|furniture holding|clothing|apparel|rentals?|flex room|staff area|evidence|cooler|freezer|cold (room|vault)/;
const IDLE_HOST = /greenhouse|green house|substation|electric(al)? distribution|chiller|power plant|fire station|waste|burn building|rescue prop|isolation|police/;

const listed = (r: PRoom) => new Set((Array.isArray(r.src.furnishings) ? r.src.furnishings : []).map((f) => String(f?.item ?? '').toLowerCase()).filter(Boolean));

export function jobOf(f: Floor, r: PRoom): Job | undefined {
  if (r.kind !== 'storage' && r.kind !== 'workshop') return undefined;
  const s = r.src, raw = String(s.furnishingSet || s.kind).toLowerCase(), least = LEAST[raw];
  if (least === undefined || r.area < least || Math.min(rw(r.inner), rd(r.inner)) < 3.2 || r.h < 2.3) return undefined;
  if (Array.isArray(s.furniture) || s.unit || s.home || r.look?.set || r.faces || branded(r) || zoneOf(r) || curated(f.plan, r) || sportOf(s, r.kind)) return undefined;
  if (s.space && (!s.space.derived || s.space.features?.length || s.space.furniture?.length || s.space.layout)) return undefined;
  if (f.opts.local?.(r).length) return undefined;
  const has = listed(r);
  for (const w of has) if (!KNOWN.has(w)) return undefined;

  const name = (s.name ?? '').toLowerCase(), text = `${name} ${(s.use ?? '').toLowerCase()}`, host = `${f.b.name ?? ''} ${f.L.name ?? ''}`.toLowerCase(), kind = String(f.L.kind || f.b.kind || '').toLowerCase();
  const tenant = s.tenant ? f.tenant(s.tenant) : undefined, firm = `${tenant?.name ?? ''} ${tenant?.category ?? ''} ${tenant?.subcategory ?? ''}`.toLowerCase();
  if (OTHER.test(text.replace(/(high.?bay|cold|dry|bulk|secure|secured) closed/g, '$1')) || /\bunknown\b(?! occupant| tenant| owner)/.test(text) || /^former\b|\bformer (warehouse|freight|swimming|dormitory|firing)/.test(name) || /\bformer (warehouse|freight|swimming|dormitory|firing)/.test(text)) return undefined;
  if (has.has('stage_platform') && !/scene/.test(text)) return undefined;
  if (has.has('test_rig') && raw !== 'workshop') return undefined;

  if (/\b(police|sheriff|public safety)\b/.test(host)) return undefined;
  const cars = carsOf(f, r, raw, has, `${text}`.replace(/[_-]+/g, ' '), host.replace(/[_-]+/g, ' '), kind);
  const job = (trade: Trade, o: Partial<Job> = {}): Job => ({
    trade, has, cars: trade === 'garage' || trade === 'shed' ? cars : undefined, archive: /collection|archive|records|files|repository|museum/.test(text) || /^(library|museum)$/.test(kind) && !has.has('pallet_rack'),
    craft: /machin|metal|weld|plumb|steel|mechanical|instrument/.test(text) ? 'metal' : /wood|carpent|joiner|scene|cabinet|sculpt/.test(`${text} ${host}`) ? 'wood' : /electric|electronic|computer|\bsign|design|assembly|repair shop|tv|glass|process|library|museum/.test(`${text} ${kind}`) ? 'light' : 'general',
    lifts: false, ...o,
  });
  const barn = (t: string) => job(/stall|stanchion/.test(t) || (/stable|milking|dairy|cow/.test(t) && !/pen|loaf|calf|horse|heifer|swine|poultry|ward/.test(t)) ? 'stalls' : 'pens');
  const farmKit = has.has('tractor') || /implement|machinery|tractor|farm equipment|turf|groundskeeping|vehicle|drive.?(in|through)|equipment bay/.test(text);
  const auto = /auto|car_|tire|tyre|brake|lube|muffler|collision|body shop|transmission/.test(`${kind} ${firm}`) || has.has('car_lift');

  if (f.generated && raw === 'workshop' && f.use === 'industrial') {
    if (IDLE_HOST.test(host) || /greenhouse/.test(kind)) return undefined;
    if (/machine shed|machinery|implement|equipment/.test(host)) return job('shed');
    if (/chemical|pesticide/.test(host)) return job('bulk');
    if (/storage|warehouse|drying|receiving|surplus/.test(host)) return job(r.area >= 150 && r.h >= 3.2 ? 'warehouse' : 'store');
    if (/stall|heifer|loafing|horse|poultry|swine|cattle|calf|cow|dairy|animal/.test(host)) return barn(host);
  }
  if (/waste transfer|recovery facility/.test(host)) return undefined;

  switch (raw) {
    case 'barn_floor':
      if (/round barn/.test(host)) return undefined;
      if (/hay|loft|mow/.test(name)) return job('hay');
      if (farmKit || /equipment|storage/.test(name)) return job('shed');
      if (/feed alley|milking parl/.test(name)) return undefined;
      if (has.has('pallet')) return job('bulk');
      const j = barn(`${text} ${has.has('animal_stall') || /pen/.test(text) ? '' : host}`);
      return j.trade === 'pens' && !f.generated ? undefined : j;
    case 'service_bay':
      if (has.has('tractor') || /machinery|turf/.test(text)) return job('shed');
      return job('garage', { lifts: has.has('car_lift') || !(/ambulance|lube|drive.?through|glass|detailing|house/.test(`${text} ${host} ${kind}`) || /oil change/.test(name)) });
    case 'loading_dock':
      return job(farmKit ? 'shed' : 'dock');
    case 'warehouse_floor': case 'warehouse':
      if (farmKit || has.has('parking_stall')) return job(has.has('parking_stall') && !has.has('pallet_rack') ? 'garage' : 'shed');
      if (/carrier|mail(ing| sort| work)|sorting/.test(text) || has.has('cubbies')) return job('mail');
      if (/\bfeed\b/.test(text)) return job('feed');
      return job(r.h >= 3 && (r.area >= 140 || has.has('pallet_rack')) ? 'warehouse' : 'store');
    case 'workshop':
      if (auto) return job('garage', { lifts: true });
      if (has.has('tractor')) return job('shed');
      if (/attic|loft/.test(name) || (!text.trim() && kind === 'utility')) return undefined;
      return job('shop');
    default:
      if (has.has('parking_stall') || /\bgarages?\b/.test(name)) return job('garage');
      if (/\bhay\b/.test(text) || (has.has('hay_bale') && !has.has('pallet'))) return job('hay');
      if (/\bfeed\b|\bseed\b|coffee/.test(text)) return job('feed');
      if (farmKit) return job('shed');
      if (/mail(ing| sort| center| room)|carrier/.test(text)) return job('mail');
      if (/bulk|staging|packing|receiving/.test(name)) return job('bulk');
      if (/attic/.test(text) && !/storage/.test(text)) return undefined;
      if (has.has('pallet_rack') || (r.area >= 300 && r.h >= 3.2 && /warehouse|retail|grocery|wholesale/.test(kind) && !/parts/.test(text))) return job(r.h >= 3 && (r.area >= 140 || has.has('pallet_rack')) ? 'warehouse' : 'store');
      return job('store');
  }
}

function carsOf(f: Floor, r: PRoom, raw: string, has: Set<string>, said: string, host: string, kind: string): Job['cars'] {
  const bay = raw === 'service_bay';
  if ((!bay && !has.has('parking_stall') && !has.has('car_lift')) || has.has('tractor') || /\b(farm|machinery|implements?|tractors?|turf|harvest|former|boats?|aircraft|locomotive)\b/.test(said)) return undefined;
  const ground = f.L.floors.find((q) => q.level === 0 && !q.basement) ?? f.L.floors.find((q) => !q.basement) ?? f.L.floors[0];
  if (f.plan.floor !== ground && !r.doors.some((d) => d.kind === 'exit')) return undefined;
  const n = (per: number, most: number) => Math.min(most, Math.max(1, Math.round(r.area / per))), both = `${said} ${host}`;
  if (/\bambulances?\b|\bems\b|\bparamedic/.test(both)) return { w: 2.45, l: 6.7, most: n(100, 3), apart: 4 };
  if (/\bhouse\b/.test(`${kind} ${f.b.kind ?? ''}`) || /attached|private/.test(said)) return { w: 2.05, l: 5.1, most: /two car/.test(said) ? 2 : 1, apart: 2.9 };
  if (/\b(fleet|car pool|motor pool|grounds|public works|facilities|natural resources|water survey|hitch|maintenance vehicles)\b/.test(both) || (!bay && /warehouse/.test(kind))) return { w: 2.15, l: 6, most: n(110, bay ? 4 : 6), apart: 4.5 };
  return { w: 2.05, l: 5.1, most: n(90, 4), apart: 4.2 };
}
