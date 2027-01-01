import type { Building, Facade } from '../../../core/data.ts';
import { clamp } from '../geom.ts';
import { KINDS, type Kind, type Use } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';

export type Family = 'home' | 'flats' | 'office' | 'civic' | 'shop' | 'works';

export interface Pattern { w: number; bay: number; y0: number; y1: number }

export const LIVED = new Set<Kind>(['bedroom', 'living', 'dorm', 'apartment']);
const DOMESTIC = new Set<Kind>(['bedroom', 'living', 'dorm', 'apartment', 'dining_room', 'kitchen', 'hall']);
const FRONTAGE = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon']);
const LET = new Set<Kind>(['dining', 'lobby', 'lounge', 'fitness', 'counter', 'bank']);

const CIVIC = /\bcity (building|hall)\b|courthouse|court house|post office|municipal|township|county|federal building|police|fire (station|department)|town hall|public safety|government/i;

export function familyOf(b: Building, use: Use): Family {
  if (use === 'civic' || CIVIC.test(b.name ?? '')) return 'civic';
  switch (use) {
    case 'house': return 'home';
    case 'apartments': case 'dorm': case 'hotel': return 'flats';
    case 'commercial': return 'shop';
    case 'industrial': case 'parking': return 'works';
    case 'academic': case 'library': case 'union': case 'worship': case 'museum': case 'theater': case 'arts': return 'civic';
    case 'research': case 'office': case 'medical': case 'dining': case 'gym': case 'arena': case 'stadium': return 'office';
    default: { const never: never = use; return never; }
  }
}

const SHUT = new Set(['ice_rink', 'bowling_alley']);
const SHUT_NAME = /\b(dark ?rooms?|clean ?rooms?|x-?ray (rooms?|suites?)|radiograph(y)?( rooms?| suites?)?|mri( rooms?| suites?| scanner)?|operating (rooms?|theat(er|re)s?)|surgery (suites?|rooms?)|surgical suites?|holding cells?|cell block|interrogation( rooms?)?|walk-?in (cooler|freezer)|cinema|screening room|projection (room|booth)|server rooms?|data cent(er|re)s?|(bank|radiation) vault|burn room|fire room)\b/i;
const BESIDE = /\b(former|formerly|ex-|converted|offices?|staff|lounge|lobby|waiting|reception|greenhouse|outpatient|non-surgical)\b/i;

const PUBLIC = new Set<Kind>(['lobby', 'classroom', 'computer_lab', 'lab', 'library', 'lounge', 'dining', 'meeting', 'open_office', 'office', 'bank', 'clinic', 'cafe', 'restaurant', 'shop', 'salon', 'bar', 'fitness', 'ballroom', 'studio', 'music', 'worship', 'lecture', 'mailroom', 'counter']);
const ODD = /\b(courtyard|patio|terrace|porch|outdoor|open-air|parking|yard|silo|belfry|control room|drive-through|sauna|tanning|simulated|drill)\b/i;
const SEALED = /\b(burn building|smoke (training|house)|training prop|chiller plant|chemical storage|silo|bell tower)\b/i;

export const wantsLight = (r: PRoom, b: Building) => PUBLIC.has(r.kind) && !SEALED.test(b.name ?? '') && !(r.src.kind === 'other' && ODD.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`));

export function windowless(r: PRoom) {
  if (SHUT.has(r.src.kind)) return true;
  if (LIVED.has(r.kind) || r.kind === 'lobby' || r.kind === 'corridor' || r.kind === 'office' || r.kind === 'open_office' || r.src.kind === 'greenhouse' || FRONTAGE.has(r.kind)) return false;
  const name = (r.src.name ?? '').trim(), said = name || (r.src.use ?? '');
  if (r.kind === 'clinic' && /\bscreening room\b/i.test(said)) return false;
  return SHUT_NAME.test(said) && !BESIDE.test(said);
}

export function shopfront(r: PRoom, fam: Family, trade: Kind | null, storefront: boolean) {
  if (FRONTAGE.has(r.kind)) return true;
  if (!r.src.tenant || fam === 'home') return false;
  if (trade && FRONTAGE.has(trade) && LET.has(r.kind)) return true;
  if (storefront) fam = 'shop';
  if (LET.has(r.kind)) return fam === 'shop' || fam === 'flats' || (fam === 'office' && r.kind !== 'lobby' && r.kind !== 'bank');
  return fam === 'shop' && r.area > 40 && (r.kind === 'clinic' || r.kind === 'open_office' || r.kind === 'office' || r.kind === 'studio');
}

export const stocked = (r: PRoom) => r.kind === 'shop' || r.kind === 'counter' || r.kind === 'salon';

const BASE: Record<Family, Pattern> = {
  home: { w: 1.0, bay: 3.2, y0: 0.8, y1: 2.15 },
  flats: { w: 1.4, bay: 3.4, y0: 0.85, y1: 2.25 },
  office: { w: 1.8, bay: 3.4, y0: 0.85, y1: 2.6 },
  civic: { w: 1.4, bay: 3.6, y0: 0.9, y1: 3.0 },
  shop: { w: 1.6, bay: 4.0, y0: 0.9, y1: 2.6 },
  works: { w: 2.2, bay: 5.0, y0: 1.2, y1: 2.9 },
};
const RANGE: Record<Family, [number, number, number, number, number, number]> = {
  home: [0.85, 1.6, 1.2, 1.7, 2.6, 4],
  flats: [1.0, 2.2, 1.2, 1.7, 2.8, 4.5],
  office: [1.1, 3.0, 1.3, 2.2, 2.8, 5],
  civic: [1.0, 2.4, 1.6, 3.0, 2.8, 5],
  shop: [1.1, 2.6, 1.3, 2.0, 3.2, 6],
  works: [1.4, 3.0, 1.3, 2.0, 4, 6.5],
};

export function lidOf(r: PRoom) {
  const L = r.look;
  return r.h - (L && (L.classic || L.drape !== undefined || L.stained) ? clamp(r.h * 0.2, 0.5, 1.1) : L?.accent !== undefined ? clamp(r.h * 0.16, 0.45, 0.8) + 0.02 : 0.35);
}

export function roomFamily(fam: Family, r: PRoom): Family {
  if (fam === 'home') return fam;
  if (fam === 'flats') return DOMESTIC.has(r.kind) || r.kind === 'lounge' || r.kind === 'corridor' || r.area < 40 ? fam : 'office';
  if (LIVED.has(r.kind) || (r.src.unit && DOMESTIC.has(r.kind))) return 'flats';
  if (fam === 'works' && r.kind !== 'workshop' && r.kind !== 'garage') return 'office';
  return fam;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);

const sparseBay = (fam: Family) => (fam === 'home' || fam === 'flats' ? 4.5 : fam === 'works' ? 8 : 5.5);
export function onSide(P: Pattern, fam: Family, f: Partial<Facade>): Pattern {
  return f.windowStyle === 'sparse' ? { ...P, bay: Math.max(P.bay, sparseBay(fam)) } : P;
}

export function patternOf(fam: Family, f: Partial<Facade>, b: Building): Pattern {
  const base = BASE[fam], [w0, w1, h0, h1, b0, b1] = RANGE[fam], st = f.windowStyle ?? 'punched';
  const old = (b.yearBuilt ?? 2000) < 1945;
  if (st === 'curtain' && fam !== 'home') return { w: 2.9, bay: 3.2, y0: fam === 'flats' ? 0.6 : 0.5, y1: 3.0 };
  if (st === 'ribbon' && fam !== 'home' && fam !== 'flats') return { w: 3.0, bay: 3.4, y0: 0.95, y1: 2.5 };
  let w = num(f.windowWidth) ?? base.w, h = num(f.windowHeight) ?? base.y1 - base.y0 + (old ? 0.2 : 0), bay = num(f.bayWidth) ?? base.bay;
  if ((st === 'paired' || st === 'grouped') && !f.widthIsGroup && w < 1.2) w = w * 2 + 0.1;
  if (st === 'storefront') { w = base.w; h = base.y1 - base.y0; bay = base.bay; }
  w = clamp(w, w0, w1); h = clamp(h, h0, h1);
  bay = clamp(bay, Math.max(b0, w + 0.9), Math.max(b1, w + 1.2));
  if (st === 'sparse') bay = Math.max(bay, sparseBay(fam));
  const y0 = fam === 'works' ? base.y0 : clamp(num(f.sillHeight) ?? base.y0, base.y0 - 0.1, base.y0 + 0.1);
  return { w, bay, y0, y1: y0 + h };
}

export function frontPattern(r: PRoom, f: Partial<Facade>): Pattern {
  const big = r.area > 500;
  return { w: clamp(num(f.windowWidth) ?? 2.8, 2.2, 3.4), bay: big ? 4.5 : 3.4, y0: r.kind === 'bar' || r.kind === 'restaurant' ? 0.6 : 0.45, y1: 3.0 };
}

export function under(P: Pattern, lid: number): Pattern | null {
  if (lid < 1.9) return null;
  const h = Math.min(P.y1 - P.y0, lid - 0.45), y1 = Math.min(P.y1, lid), y0 = Math.min(P.y0, Math.max(Math.min(P.y0, 0.75), y1 - Math.min(h, 1.1)));
  return y1 - y0 < 0.7 ? null : { ...P, y0, y1 };
}

export function forRoom(P: Pattern, r: PRoom, fam: Family, plan: Plan): Pattern {
  const k = r.kind, src = r.src.kind, lid = lidOf(r);
  const raise = (y0: number, more: Partial<Pattern> = {}): Pattern => ({ ...P, y0: Math.max(P.y0, Math.min(y0, lid - 0.9)), y1: Math.max(P.y1, Math.min(lid, y0 + 1.1)), ...more });
  if (src === 'greenhouse') return { w: 2.9, bay: 3.2, y0: 0.6, y1: Math.min(lid, 3.4) };
  if (k === 'gym') {
    const y1 = Math.min(r.h - 0.6, 9);
    return y1 >= 4 ? { w: 2.4, bay: 4.5, y0: Math.max(2.6, y1 - 1.6), y1 } : { w: 2.0, bay: 4.5, y0: Math.max(1.3, lid - 1.0), y1: lid };
  }
  if (k === 'workshop' && src !== 'makerspace') { const W = BASE.works, y1 = Math.max(W.y1, Math.min(lid - 0.5, 4.5)); return { ...W, w: Math.max(W.w, P.w), bay: Math.max(W.bay, P.bay), y0: y1 - 1.7, y1 }; }
  if (k === 'worship') return { w: clamp(P.w, 1.0, 1.6), bay: clamp(P.bay, 3.4, 5), y0: 1.2, y1: clamp(r.h - 1, 2.8, 6) };
  if (k === 'kitchen') return r.area > 40 ? raise(1.1) : raise(1.1, { w: Math.min(P.w, 1.4), bay: Math.max(P.bay, 3.6) });
  if (k === 'laundry') return r.area > 40 ? raise(1.2) : raise(1.3, { w: Math.min(P.w, 1.4), bay: Math.max(P.bay, 5) });
  if ((src === 'exam_room' || src === 'treatment_room' || k === 'clinic') && r.area < 40) return raise(1.15, { w: Math.min(P.w, 1.6), bay: Math.max(P.bay, 4) });
  if (k === 'lab') return raise(1.05);
  if (src === 'practice_room') return raise(1.3, { w: 1.0, bay: 6 });
  if (src === 'dance_studio') return raise(2.0, { w: 2.0 });
  if (k === 'lecture') return raise(1.2, { bay: Math.max(P.bay, 4.5) });
  if (src === 'stacks') return { ...P, bay: P.bay * 1.3 };
  if (src === 'pool') return { ...P, w: Math.max(P.w, 2.2), bay: 3.6 };
  if (k === 'living' || k === 'apartment') return { ...P, w: Math.max(P.w, fam === 'home' ? 1.5 : 1.6), bay: Math.max(P.bay, 3.0) };
  if (src === 'hotel_room') return { ...P, w: Math.max(P.w, 1.9), bay: 4.5, y0: 0.7 };
  if ((k === 'lobby' || k === 'library' || k === 'ballroom' || k === 'bank') && (fam === 'civic' || k === 'bank' || r.h > plan.height + 1) && r.h > 3.4) return { ...P, y1: Math.max(P.y1, Math.min(lid, P.y0 + (r.h > plan.height + 1 ? 3.4 : 2.6))) };
  return P;
}

export function glazed(r: PRoom) {
  if (KINDS[r.kind].windows) return true;
  if (r.kind === 'lecture') return r.area <= 220 && !r.faces && r.src.kind !== 'chapter_room';
  return r.kind === 'mailroom' && /\blobby\b|post office|postal/i.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`);
}
