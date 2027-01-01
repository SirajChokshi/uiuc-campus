import type { Business } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { lookOf } from '../character.ts';
import { clamp, type Rect } from '../geom.ts';
import { normKind, type Kind, type Use } from '../kinds.ts';
import { sportOf } from '../sport.ts';
import type { Grain } from './scale-divide.ts';

export interface Fill { kind: string; name?: string }
export interface Scheme extends Grain {
  over: number;
  as?: string;
  fill: Fill[];
  again: number;
  broad: Fill;
  nook?: Fill;
  spare: Fill;
  home?: boolean;
  split?: boolean;
  pooled?: Rect;
  ensuite?: boolean;
  outward: boolean;
}

export interface Where { L: InteriorLayout; b: { name?: string; landmark?: string }; use: Use; generated: boolean; floor: number; level: number; tenant?: Business; has: (k: Kind) => boolean }

const F = (kind: string, name?: string): Fill => (name ? { kind, name } : { kind });
const STORE = F('storage'), OFFICE = F('office'), MEET = F('conference_room', 'Meeting Room'), OPEN = F('open_office'), BREAK = F('break_room', 'Break Room');
const EXAM = F('exam_room', 'Exam Room'), WARD = F('patient_room', 'Patient Room'), TREAT = F('treatment_room', 'Treatment Room');

const OUTDOORS = /outdoor|open[- ]air|roof|patio|terrace|courtyard|garden|\bdeck\b|porch|canopy|portico|plaza|breezeway|covered (drive|walk)|balcony/i;
const GRAND = /atrium|rotunda|pavilion|two[- ]stor|double[- ]height|great hall|gathering|event|banquet|ballroom|auditorium|galleria|commons|concourse|control (room|booth)|dispatch|call cent|newsroom/i;
const SHARED_SLEEP = /dormitory|congregate|sleeping (hall|porch|dorm)|shared sleeping|bunk ?house|barracks|cold dorm|open dorm|shared|quarters|firefighter/i;
const OPEN_CARE = /donor|donat|plasma|dialysis|infusion|therapy gym|sports medicine|athletic training|open (ward|bay)|animal|equine|cattle|livestock|canine|kennel|ward\b|\bmri\b|tesla|trauma|rehab|physical therapy|occupational therapy/i;
const BIG_SHOP = /pharmac|drug|grocer|supermarket|market|furniture|mattress|hardware|showroom|department|warehouse|thrift|consign|salvage|appliance|auto|bicycle|cycle|rug|bookstore|textbook|dollar|target|walmart|cvs|walgreens|home goods|sporting|dispensary/i;
const SMALL_SHOP = /vape|smoke|tobacco|wireless|phone|mobile|jewel|florist|flower|boutique|gift|tea|optical|repair|tailor|alteration|kiosk/i;

const scheme = (over: number, keep: number, cell: number, fill: Fill[], o: Partial<Scheme> = {}): Scheme =>
  ({ over, keep, cell, fill, again: 0, lead: false, behind: false, hall: 2.6, side: 3, broad: OPEN, spare: STORE, outward: true, ...o });

const rimmed = (over: number, o: Partial<Scheme> = {}) => scheme(over, 0, 22, [MEET, OFFICE, OFFICE, BREAK], { lead: true, behind: true, rim: true, outward: false, ...o });

function around(w: Where): { fill: Fill[]; cell: number; broad: Fill; again?: number } {
  const host = String(w.L.kind ?? '').toLowerCase();
  const plainOffice = { fill: [MEET, BREAK, OFFICE, OFFICE, MEET, OFFICE], cell: 28, broad: OPEN, again: 2 };
  if (/restaurant|fast_food|cafe|bar|dining/.test(host) || w.use === 'dining') return { fill: [OFFICE, STORE, OFFICE, STORE], cell: 24, broad: STORE };
  if (/barn|greenhouse/.test(host)) return { fill: [F('locker_room'), STORE], cell: 30, broad: STORE, again: 1 };
  if (/hospital|clinic|medical/.test(host) || (w.use === 'medical' && !/event|office/.test(host))) return { fill: [EXAM, EXAM, OFFICE, EXAM, TREAT, EXAM], cell: 24, broad: TREAT };
  if (/lab|research/.test(host) || w.use === 'research') return { fill: [F('research_lab'), OFFICE, F('research_lab'), MEET], cell: 55, broad: F('research_lab') };
  if (/academic|school/.test(host) || w.use === 'academic') return { fill: [F('classroom'), OFFICE, MEET, F('classroom')], cell: 50, broad: F('classroom') };
  if (/worship|community/.test(host) || (w.use === 'worship' && host !== 'office')) return { fill: [F('classroom'), OFFICE, MEET, F('classroom')], cell: 40, broad: F('classroom') };
  if (/hotel/.test(host) || w.use === 'hotel') return w.level > 0 ? { fill: [F('hotel_room')], cell: 36, broad: MEET } : { fill: [OFFICE, ...(w.has('computer_lab') ? [] : [F('computer_lab', 'Business Center')]), MEET, MEET], cell: 26, broad: MEET, again: w.has('computer_lab') ? 1 : 2 };
  if (/greek/.test(host)) return { fill: [F('reading_room', 'Library'), F('study_room', 'Study Room'), F('living_room', 'Sitting Room'), F('study_room', 'Study Room')], cell: 28, broad: F('living_room', 'Sitting Room'), again: 3 };
  if (/dorm/.test(host) || w.use === 'dorm') return w.level > 0 ? { fill: [F('dorm_room')], cell: 22, broad: F('study_lounge', 'Study Lounge') } : { fill: [F('game_room'), F('laundry'), F('study_room', 'Study Room')], cell: 36, broad: F('study_lounge', 'Study Lounge'), again: 2 };
  if (/apart|mixed|resid/.test(host) || w.use === 'apartments') {
    if (w.level > 0) return w.generated ? { fill: [F('apartment')], cell: 60, broad: F('apartment') } : { fill: [F('apartment_unit')], cell: 75, broad: F('apartment_unit') };
    if (w.floor < 1200 && w.L.floors.length < 5) return { fill: [F('mailroom'), F('laundry'), STORE], cell: 30, broad: STORE, again: 2 };
    return { fill: [F('mailroom'), F('fitness_room'), F('game_room'), F('study_room', 'Study Room'), F('study_lounge', 'Study Lounge'), F('study_room', 'Study Room')], cell: 50, broad: F('study_lounge', 'Study Lounge'), again: 3 };
  }
  if (/warehouse|workshop|industrial|utility|barn|greenhouse/.test(host) || w.use === 'industrial') return { fill: [OFFICE, BREAK, F('locker_room'), STORE], cell: 36, broad: STORE, again: 3 };
  if (/recreat|gym|field/.test(host) || w.use === 'gym') return { fill: [F('fitness_room'), OFFICE, F('locker_room')], cell: 60, broad: F('fitness_room') };
  if (/library/.test(host) || w.use === 'library') return { fill: [F('study_room', 'Study Room'), F('study_room', 'Study Room'), OFFICE], cell: 24, broad: F('reading_room') };
  if (/studio|arts/.test(host) || w.use === 'arts') return { fill: [F('studio'), F('studio'), OFFICE], cell: 45, broad: F('studio') };
  return plainOffice;
}

export const LEAST = 24;

export function schemeFor(r: InteriorRoom, area: number, w: Where): Scheme | null {
  if (area < LEAST) return null;
  const s = judge(r, area, w);
  if (!s) return null;
  const strict = r.space && !r.space.shared && !r.space.derived ? 3 : r.space || r.verified ? 2 : 1;
  return area > s.over * strict ? s : null;
}

function judge(r: InteriorRoom, area: number, w: Where): Scheme | null {
  const raw = String(r.kind).toLowerCase(), host = String(w.L.kind ?? '').toLowerCase(), k = normKind(raw, host);
  const name = (r.name ?? '').trim(), text = `${name} ${r.use ?? ''}`;
  if (r.home || Array.isArray(r.furniture) || (r as { curated?: unknown }).curated || raw === 'void') return null;
  if (OUTDOORS.test(text) || /open_to|sky|open_air/.test(String(r.ceilingMaterial ?? w.L.finishes?.[r.finish ?? '']?.ceiling ?? ''))) return null;
  if (r.space && ((r.space.spanLevels ?? 1) > 1 || r.space.stair || r.space.ceilingShape === 'open_air')) return null;
  if (sportOf(r, k)) return null;
  if (!w.generated) { const look = lookOf(w.b, r, k); if (look && (look.set || look.height || look.columns)) return null; }
  const gen = w.generated, plain = !name || /^(the )?(main |front |rear |upper |lower )?(offices?|lobby|lounge|waiting room|conference room|meeting room|study room|break room|restroom|bathroom|bedroom|kitchen|living room|shop|storage|exam room)( \d+)?$/i.test(name);
  const t = w.tenant, trade = `${t?.category ?? ''} ${t?.subcategory ?? ''} ${t?.layout ?? ''} ${t?.name ?? ''} ${text}`;
  const venue = !!t || (!plain && (raw === 'clinic' || raw === 'bank' || raw === 'shop' || raw === 'salon'));
  const grow = clamp(w.floor / 1500, 0.8, 1.4);
  const home = (over: number, keep: number, cell: number, fill: Fill[], o: Partial<Scheme> = {}) =>
    scheme(over, keep, cell, fill, { hall: 1.9, side: 3.1, home: true, outward: false, broad: F('bedroom', 'Bedroom'), spare: F('storage', 'Closet'), ...o });
  const bed = F('bedroom', 'Bedroom'), bath = F('bathroom', 'Bathroom');
  const house = gen ? !t : /^(house|residential)$/.test(host) && !t;
  const greek = /greek/.test(host);
  const dining = normKind('dining_room', host) === 'dining_room' ? F('dining_room', 'Dining Room') : null;

  switch (raw) {
    case 'office': {
      if (GRAND.test(text) || /large|coach|open|bullpen|workroom|cubicle/i.test(text)) return null;
      if (area > 120) return area > 450 ? null : rimmed(48, { as: 'open_office' });
      if (area <= 48) return scheme(r.number ? 70 : 36, area / 2, area / 2, [OFFICE], { hall: 2.2, side: 3, split: true, apart: true });
      if (area < 90) return scheme(r.number ? 70 : 48, 20, 20, [OFFICE, OFFICE, OFFICE, MEET], { hall: 2.2, side: 2.9, split: true, apart: true });
      return scheme(48, 22, 22, [OFFICE, MEET, OFFICE, BREAK, OFFICE], { again: 4 });
    }
    case 'leasing_office': return scheme(95, 50, 22, [OFFICE, MEET, OFFICE], { lead: true, again: 2, outward: false });
    case 'admin_suite':
      if (GRAND.test(text) || /operations|cashier/i.test(text)) return null;
      return area > 450 ? null : rimmed(150);
    case 'open_office':
      if (GRAND.test(text) || /workroom|collaborat|tutor|investigation/i.test(text + trade) || /lab/.test(t?.layout ?? '')) return null;
      return area > 450 ? null : rimmed(gen ? 160 : 280);
    case 'bedroom':
      if (SHARED_SLEEP.test(text) || /master|primary/i.test(text) && area < 50) return null;
      if (area < 60) return home(36, 18, 17, [bed], { split: true, side: 3.1, apart: true });
      return home(36, 20, 20, [bed], w.has('bathroom') ? {} : { nook: bath, small: 9 });
    case 'hotel_room':
      if (/suite/i.test(text)) return null;
      if (area <= 65) return scheme(32, 28, 28, [F('bathroom', 'Bathroom')], { lead: true, behind: true, ensuite: true, outward: false, broad: F('hotel_room') });
      return scheme(65, 34, 34, [F('hotel_room')], { broad: F('hotel_room'), hall: 2.4, split: area < 100, apart: true });
    case 'dorm_room': case 'dorm':
      if (SHARED_SLEEP.test(text) || /suite|study|triple|quad|accessible|with (private |its own )?bath/i.test(text)) return null;
      return scheme(r.number ? 60 : 45, 20, 20, [F('dorm_room')], { broad: F('dorm_room'), hall: 2.2, split: area < 70, apart: true });
    case 'bathroom':
      if (/shared|community|stalls|cluster|bathrooms/i.test(text) || !house) return null;
      if (area < 36) return home(24, 10, 14, [bed], { split: true });
      return home(24, 12, 16, [bed], { nook: F('laundry', 'Laundry'), small: 8 });
    case 'restroom': {
      if (/community|shared|cluster|bathrooms|restrooms|washrooms/i.test(text) || w.floor > 6000) return null;
      const a = around(w);
      return scheme(gen ? 40 : 60, 22, Math.max(22, Math.min(a.cell, 36)), [a.fill[0], STORE, ...a.fill], { broad: a.broad, again: 2, split: area < 70 });
    }
    case 'break_room': {
      if (/large|lounge/i.test(text)) return null;
      const a = around(w);
      return scheme(65, 32, Math.min(a.cell, 32), [a.fill[0], ...a.fill.slice(1)], { broad: a.broad, split: area < 100 });
    }
    case 'home_kitchen': case 'kitchen':
      if (k !== 'kitchen' || !(house || (raw === 'home_kitchen' && !t)) || /class|fire|community|commercial|shared|reception|catering/i.test(text) || (!gen && !plain)) return null;
      return home(gen ? 40 : 60, 20, 18, dining ? [dining, bed] : [bed], { lead: true, behind: true, again: dining ? 1 : 0, broad: dining ?? F('living', 'Sitting Room'), nook: F('laundry', 'Laundry'), small: 8 });
    case 'living': case 'living_room': {
      if (!gen || greek || w.use === 'dorm') return null;
      const fill: Fill[] = [];
      if (dining) {
        if (!w.has('kitchen')) fill.push(F('home_kitchen', 'Kitchen'));
        if (!w.has('dining_room')) fill.push(dining);
      } else if (!w.has('kitchen')) fill.push(F('home_kitchen', 'Kitchen'));
      fill.push(bed);
      return home(62, 32, 18, fill, { lead: true, behind: true, again: fill.length - 1, split: area < 80, ...(w.has('bathroom') || area < 80 ? {} : { nook: bath, small: 9 }) });
    }
    case 'exam_room':
      if (OPEN_CARE.test(text) || /veterin/i.test(w.b.name ?? '')) return null;
      if (area < 42) return scheme(30, area / 2, area / 2, [EXAM], { broad: TREAT, hall: 2.3, side: 2.8, split: true, apart: true });
      if (area < 80) return scheme(42, 18, 18, [EXAM], { broad: TREAT, hall: 2.2, side: 2.8, split: true, apart: true });
      return scheme(42, 22, area > 300 ? 28 : 22, [EXAM, EXAM, OFFICE, EXAM, EXAM, TREAT, EXAM], { broad: TREAT, again: 3 });
    case 'patient_room':
      if (OPEN_CARE.test(text) || /veterin|rehab/i.test(`${w.b.name ?? ''} ${text}`)) return null;
      return scheme(70, 26, 26, [WARD, WARD, F('nurse_station', 'Nurse Station'), WARD, F('storage', 'Supply Room'), WARD], { broad: WARD, again: 5, split: area < 110, side: 3.2 });
    case 'treatment_room':
      if (OPEN_CARE.test(text) || /veterin/i.test(w.b.name ?? '') || /gym|recreat/.test(w.use + host)) return null;
      if (/counsel|offices/i.test(text)) return scheme(70, 40, 20, [OFFICE, OFFICE, EXAM, OFFICE], { lead: true, outward: false, again: 1 });
      if (area < 220) return /operating|surg|nuclear|pet\b|imaging|radiolog|catheter/i.test(text) ? null : scheme(t || !plain ? 130 : 100, 45, 40, [TREAT, EXAM, TREAT], { broad: TREAT, split: area < 150, outward: !t });
      return scheme(100, 55, 50, [TREAT, F('storage', 'Supply Room'), TREAT, TREAT, EXAM], { broad: TREAT, again: 2 });
    case 'clinic':
      if (/rehab|physical therapy|dialysis|plasma|donat/i.test(trade) && area < 400 && venue && !/exam room/i.test(name)) return scheme(150, 100, 24, [EXAM, OFFICE, EXAM], { lead: true, again: 2, outward: false, broad: TREAT });
      if (/exam room|treatment/i.test(name) || (!venue && !t)) return scheme(45, 20, 20, [EXAM, EXAM, OFFICE, EXAM], { broad: TREAT, outward: !t, again: 1, split: area < 80 });
      return scheme(70, clamp(area * 0.35, 30, 50), 18, [EXAM, EXAM, OFFICE, F('storage', 'Supply Room'), EXAM, EXAM, EXAM, TREAT], { as: 'waiting_room', lead: true, again: 4, outward: false, broad: TREAT });
    case 'nurse_station': return scheme(100, 40, 28, [WARD, OFFICE, WARD, F('storage', 'Supply Room'), WARD], { lead: true, behind: true, broad: WARD, again: 4 });
    case 'waiting_room': return scheme(plain ? 150 : 260, 80, 26, [EXAM, OFFICE, EXAM, EXAM, TREAT, EXAM], { lead: true, broad: TREAT, again: 2 });
    case 'lobby': {
      if (GRAND.test(text)) return null;
      const own = { lead: true, behind: true, outward: false, side: 2.8, hall: 2.4, split: area < 200 };
      if (/hotel/.test(host) && !/resort|convention|conference/i.test(`${w.b.name ?? ''} ${text}`)) {
        const a = around(w);
        return scheme(Math.max(110, w.floor * 0.05), clamp(area * 0.6, 70, 160), a.cell, a.fill, { ...own, broad: a.broad, again: a.again ?? 0 });
      }
      if (!gen && /office|civic|clinic|medical|bank/.test(host) && w.floor < 4500 && !/preschool|child|exhibit|museum|hall\b/i.test(text)) {
        const a = around(w), keep = clamp(Math.max(w.floor * 0.03, area * 0.5), 50, 110);
        const fill = a.broad === OPEN ? [OFFICE, MEET, OFFICE, OFFICE] : a.fill;
        return scheme(Math.max(95, w.floor * 0.04), keep, Math.min(a.cell, 26), fill, { ...own, broad: a.broad, again: a.broad === OPEN ? 2 : a.again ?? 0 });
      }
      if ( /hotel|theat|perform|event|student|museum|union|transit|library/.test(host) || ['hotel', 'theater', 'union', 'library', 'museum'].includes(w.use)) return null;
      const a = around(w), keep = clamp(w.floor * 0.08, 35, 120);
      const over = gen ? Math.max(70, keep * 2) : Math.max(plain ? 140 : 300, keep * 2.2, w.floor * 0.15);
      return scheme(over, keep, a.cell, a.fill, { lead: true, broad: a.broad, again: a.again ?? 0 });
    }
    case 'lounge': {
      if (GRAND.test(text) || /club|hosting|part(y|ies)|reception|cocktail/i.test(text) || /cafe|bar|restaurant|event|student/.test(host)) return null;
      if (greek && !gen && plain && w.level === 0) {
        const a = around(w);
        return scheme(115, 75, a.cell, a.fill, { lead: true, behind: true, outward: false, broad: a.broad, again: a.again ?? 0, split: true, hall: 2.2 });
      }
      if (!gen && (!plain || greek || /recreat|gym/.test(host + w.use))) return null;
      const a = around(w);
      return scheme((gen ? 100 : 170) * Math.max(1, grow), clamp(70 * grow, 50, 100), a.cell, a.fill, { lead: true, behind: true, broad: a.broad, again: a.again ?? 0 });
    }
    case 'other': {
      if (!/vacant|shell|sublease|excess|upper floor|unknown|unidentified|unassigned|available/i.test(text) || /auditorium|warehouse|belfry|organ|tower|drill|burn/i.test(text)) return null;
      const a = around(w);
      const big = a.broad.kind === 'open_office' ? [OPEN, MEET, OFFICE, BREAK, OPEN, OFFICE, MEET, OPEN] : [a.broad, ...a.fill];
      return scheme(150, Math.min(90, area * 0.4), Math.max(a.cell, area > 500 ? 55 : 40), big, { lead: true, as: a.broad.kind, broad: a.broad, again: a.broad.kind === 'open_office' ? 4 : 1 });
    }
    case 'conference_room': case 'meeting': case 'seminar_room': {
      if (GRAND.test(text) || /event|center|centre|training|board/i.test(host + ' ' + text) || !plain || r.number) return null;
      const a = around(w);
      return scheme(gen ? 75 : raw === 'seminar_room' ? 150 : 120, 55, 40, [MEET, ...a.fill.slice(1, 3), MEET], { broad: MEET, again: 1, split: area < 160 });
    }
    case 'study_room':
      if (!plain || greek || /learning|instruction/i.test(text)) return null;
      return scheme(50, 20, 20, [F('study_room', 'Study Room')], { broad: F('study_lounge', 'Study Lounge'), hall: 2.3, split: area < 80 });
    case 'laundry':
      if (t || !/apart|dorm|greek|mixed|resid|commercial/.test(host) || /hospital/i.test(text)) return null;
      const small = /apart|mixed|resid|commercial/.test(host) && w.floor < 1200 && w.L.floors.length < 5;
      return scheme(70, 35, 25, [STORE, small ? F('mailroom') : F('study_room', 'Study Room'), STORE], { broad: STORE, split: area < 110, again: 2 });
    case 'storage': {
      if (!plain || r.use || t || area > w.floor * 0.5 || !/office|academic|apart|mixed|dorm|clinic|school|civic|community/.test(host)) return null;
      const a = around(w);
      return scheme(150, 50, Math.max(a.cell, 30), a.fill, { broad: a.broad, again: a.again ?? 0 });
    }
    case 'shop': case 'sales_floor': {
      const stock = F('stockroom', 'Stockroom'), back = [stock, OFFICE, BREAK, stock];
      if (!gen) {
        if (t || !/vacant|available|leas|unconfirmed|unknown|retail suite|tenant space|retail space/i.test(text)) return null;
        return scheme(350, Math.max(180, area * 0.45), Math.max(60, area * 0.18), [stock, OFFICE, stock], { across: true, lead: true, behind: true, broad: stock, outward: false, again: 2, side: 3.5 });
      }
      if (BIG_SHOP.test(trade)) return null;
      const small = SMALL_SHOP.test(trade);
      const keep = Math.max(small ? 85 : 140, area * 0.45);
      return scheme(small ? 130 : 220, keep, Math.max(35, (area - keep) / 3), back, { across: true, lead: true, behind: true, broad: stock, outward: false, again: 3, side: 3.2 });
    }
    case 'bank_hall':
      if (GRAND.test(text) || /historic|landmark/i.test(text)) return null;
      return scheme(160, clamp(area * 0.5, 100, 180), 24, [OFFICE, MEET, OFFICE, OFFICE, BREAK, OFFICE, OFFICE, MEET], { lead: true, behind: true, again: 5, outward: false, side: 2.8, hall: 2.4 });
    case 'bank':
      if (!gen) return null;
      return scheme(110, 60, 22, [OFFICE, MEET, BREAK, OFFICE, OFFICE, OFFICE, MEET], { lead: true, again: 3, outward: false });
    case 'salon':
      if (!gen) return null;
      return scheme(/spa|massage/i.test(trade) ? 120 : 180, /spa|massage/i.test(trade) ? 70 : 120, 20, [BREAK, STORE, F('treatment_room', 'Treatment Room')], { lead: true, again: 2, outward: false, broad: F('salon') });
    default: return null;
  }
}
