import type { Business } from '../../../core/data.ts';
import type { InteriorRoom } from '../api.ts';
import { KINDS, normKind, type Kind } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import type { Site } from './pass.ts';
import type { Layout } from './sense-layouts.ts';
import { senseOf, tenantType, type Sense } from './sense-type.ts';

interface Fix { raw: string; kind?: Kind; name?: string;   items?: string[]; set?: string }

export const about = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`.toLowerCase().replace(/’/g, "'");
export const listedIn = (r: InteriorRoom) => (Array.isArray(r.furnishings) ? r.furnishings.map((f) => String(f?.item ?? '').toLowerCase()) : []);
export const notOnlyChildren = (text: string) => /teaching space used by|\b(foundations|methods|introduction to|intro to|principles) of\b|\bteaching (elementary|early|children)|early childhood education\b|teacher (education|training)|\beducation(al)? wing\b|\b(or|and|&)\b.*(sunday school|adult|youth|fellowship|meeting)|(sunday school|adult|youth|fellowship|meeting).*\b(or|and|&)\b/i.test(text);
const tradeOf = (t: Business | undefined) => (t ? `${t.name ?? ''} ${t.subcategory ?? ''}`.toLowerCase() : '');

const HANDLED = /vacant|sublease|unassigned|covered drive|belfry|"grave"|organ loft|technical space|burn room|firefighter|hose-advance|drill room|tower (base|training)|theater support|sauna|ablution|pet wash|reflect|respite|lactation|outdoor (terrace|courtyard|communal|landscaped|therapeutic)|open-air|courtyard|porch|control (room|booth)|master control|projection booth|holding cell|interview room|orchestra pit/;
export const TALK = /counsel|psycholog|psychic|speech(-language)? therapy|audiolog|sound booth|group therapy/;
const EXAM = /^(exam_table|hospital_bed|dental_chair|massage_table|imaging_scanner)$/;
const KITCHENS = new Set(['hospital', 'school', 'workshop', 'community', 'shelter', 'dining_hall', 'restaurant', 'cafe', 'worship', 'event', 'clinic', 'veterinary']);

const lay = (l: Layout, raw: string, more: Partial<Fix> = {}): Fix => ({ raw, set: `sense_${l}`, ...more });
const OUTSIDE = /^(outdoor|open-air|open air)\b|\b(outdoor|open-air) (patio|terrace|seating|lounge|deck|roof|dining|amenity|brick)/;
const SOFT = /^(sofa|armchair|lounge_chair|coffee_table)$/;
const TABLES = /^(folding_table|dining_table|cafe_table|communal_table)$/;

function generated(r: PRoom, S: Sense, t: Business | undefined, first: boolean): Fix | undefined {
  const k = r.kind;
  if (t) {
    const type = tenantType(t);
    if (k === 'bank' && type === 'office') return { raw: r.area < 80 ? 'admin_suite' : 'open_office' };
    if (k === 'workshop' && type === 'office') return { raw: r.area < 80 ? 'admin_suite' : 'open_office' };
    if (k === 'workshop' && type === 'shop') return { raw: 'shop' };
    if (k === 'workshop' && type === 'auto') return { raw: 'service_bay' };
    if (k === 'clinic' && TALK.test(tradeOf(t))) return r.area > 60 ? { raw: 'lounge', name: r.src.name === t.name ? undefined : 'Counseling Room' } : lay('talk', 'lounge', { name: r.src.name === t.name ? undefined : 'Counseling Room' });
    if (k === 'bar' && type === 'event') return { raw: 'event_hall' };
    if (k === 'bar' && type === 'theater') return { raw: 'theater' };
    if (k === 'bar' && type === 'museum') return { raw: 'gallery' };
    if ((k === 'open_office' || k === 'office') && r.src.name === t.name) {
      if (type === 'shop') return { raw: 'shop' };
      if (type === 'school') return { raw: 'classroom' };
      if (type === 'workshop') return { raw: 'workshop' };
    }
    return undefined;
  }
  switch (S.type) {
    case 'fire_station':
      if (k === 'workshop') return { raw: 'apparatus_bay', name: 'Apparatus Bay' };
      if (k === 'lobby' && r.area > 120) return { raw: 'lounge', name: 'Day Room' };
      if (k === 'storage' && first) return { raw: 'home_kitchen', name: 'Kitchen' };
      if (k === 'mechanical' && first) return lay('bunks', 'dorm_room', { name: 'Bunk Room' });
      return undefined;
    case 'greenhouse':
      if (k === 'workshop' || k === 'lobby') return { raw: 'greenhouse', name: 'Greenhouse' };
      return k === 'office' ? { raw: 'storage', name: 'Potting Room' } : undefined;
    case 'barn':
      if (k === 'workshop' || k === 'lobby') return { raw: 'barn_floor', name: 'Barn', items: ['animal_stall', 'hay_bale'] };
      return k === 'office' ? { raw: 'storage', name: 'Feed Room' } : undefined;
    case 'utility':
      return k === 'workshop' || k === 'lobby' ? { raw: 'mechanical', name: 'Equipment Room' } : undefined;
    case 'warehouse': case 'drill': case 'workshop':
      return k === 'lobby' ? { raw: 'workshop', name: 'Shop Floor' } : undefined;
    case 'auto':
      return k === 'workshop' ? { raw: 'service_bay', name: 'Service Bay' } : undefined;
    case 'stadium':
      return k === 'cafe' ? { raw: 'concession', name: 'Concessions' } : undefined;
    default: return undefined;
  }
}

function undescribed(r: PRoom, S: Sense): Fix | undefined {
  const src = r.src, text = about(src), has = listedIn(src);
  if (HANDLED.test(text) || sportOf(src, r.kind)) return undefined;
  if (S.type === 'drill') return lay('bare', 'workshop', { items: /hall/.test(text) ? has : [...has, 'pallet'] });
  if (has.includes('animal_cage')) return lay('cages', 'workshop');
  if (has.includes('parking_stall')) return lay('bare', 'storage');
  if (OUTSIDE.test((src.use ?? '').toLowerCase()) || /\bpatio\b/.test(text)) return lay('patio', 'lounge');
  if (has.includes('teller_counter')) return { raw: 'bank_hall' };
  if (/nursery/.test(text)) return lay('nursery', 'lounge');
  if (/raw (unfinished )?shell|offered for lease|under conversion/.test(text)) return { raw: 'open_office' };
  if (/stores counter/.test(text)) return { raw: 'checkout' };
  if (/choir/.test(text)) return { raw: 'rehearsal_room' };
  if (/mother'?s room/.test(text)) return lay('talk', 'lounge', { items: [...has, 'refrigerator'] });
  if (/silo|steel bridges|light well/.test(text)) return lay('bare', 'storage');
  if (/bike|bicycle|service room|backstage|support space|equipment wash|dark ?room|enlarger|coat room|room beside the stage/.test(text)) return { raw: 'storage' };
  if (S.type === 'barn' || S.type === 'warehouse' || S.type === 'utility' || S.type === 'workshop') return { raw: r.area > 100 ? 'warehouse_floor' : 'storage' };
  if (/autoclave|\blab\b/.test(text)) return { raw: S.type === 'library' ? 'computer_lab' : 'research_lab' };
  if (/projection room|sound room|print area|research space/.test(text)) return { raw: 'office' };
  if (/(commercial|retail) (unit|space|suite)|storefront|restaurant bay/.test(text) && !has.length) return { raw: 'open_office' };
  if (/training room|teaching studio/.test(text)) return { raw: 'classroom' };
  return undefined;
}

function recorded(r: PRoom, S: Sense, t: Business | undefined): Fix | undefined {
  const src = r.src, raw = src.kind.toLowerCase(), text = about(src), has = listedIn(src);
  if (raw === 'other') return undescribed(r, S);
  const trade = t ? tenantType(t) : undefined, serves = trade === 'restaurant' || trade === 'cafe' || trade === 'bar';
  if (raw === 'kitchen' && r.area > 200 && KITCHENS.has(S.type) && /production|commissary|bakehouse/.test(text)) return lay('production', 'kitchen_pro');
  if (raw === 'kitchen' && r.kind === 'kitchen' && (serves || has.some((w) => /^(prep_table|pizza_oven)$/.test(w)) || ((S.type === 'mixed_use' || S.type === 'shop' || S.type === 'strip' || S.type === 'office') && r.area >= 30 && !/resident|community|common|shared|home/.test(text)))) return { raw: 'kitchen_pro' };
  if (raw === 'kitchen' && r.kind === 'kitchen' && KITCHENS.has(S.type) && r.area >= 35 && !/seating|demonstration|teaching|pantry|coffee bar/.test(text)) return { raw: 'kitchen_pro' };
  if (r.kind === 'clinic' && raw !== 'patient_room' && !has.some((w) => EXAM.test(w)) && !sportOf(src, r.kind)) {
    if (TALK.test(`${text} ${tradeOf(t)}`) || /therapy office/.test(text) || (has.includes('sofa') && has.includes('armchair'))) return r.area > 60 ? { raw: 'lounge' } : lay('talk', 'lounge');
    if (r.area > 60 && /donat|donor|dialysis|infusion|impactlife|plasma/.test(text) && has.some((w) => w === 'lounge_chair' || w === 'armchair')) return lay('donors', raw);
  }
  if (r.kind === 'clinic' && has.includes('imaging_scanner') && !has.some((w) => w !== 'imaging_scanner' && EXAM.test(w)) && r.area > 40) return lay('imaging', raw);
  if (raw === 'patient_room' && has.includes('animal_cage')) return lay('cages', raw);
  if (r.kind === 'clinic' && has.includes('animal_stall')) return { raw: 'barn_floor' };
  if (raw === 'auditorium' && /council chamber|courtroom/.test(text)) return lay('chamber', 'meeting', { items: has.filter((w) => w !== 'microphone') });
  if (raw === 'auditorium' && !r.faces && has.includes('fixed_lecture_seat') && !has.some((w) => /stage|theater_seat/.test(w))) return { raw: 'lecture_hall' };
  if (raw === 'classroom') {
    if (/infant|toddler/.test(text) || (has.includes('crib') && !has.some((w) => /table|desk/.test(w)))) return lay('nursery', raw);
    if ((has.includes('toy_shelf') || /preschool|pre-k|daycare|day care|child ?care/.test(text)) && !has.includes('student_desk') && !/practicum|education wing/.test(text)) return lay('preschool', raw);
    if ((S.type === 'police' || S.type === 'fire_station') && !has.some((w) => /desk|seat|tablet/.test(w))) return lay('briefing', raw);
    if (has.includes('folding_table') && !has.some((w) => /desk|seat|tablet/.test(w))) return lay('tables', raw);
    if (has.includes('computer_workstation') && !has.some((w) => /desk|table/.test(w))) return { raw: 'computer_lab' };
  }
  if ((raw === 'event_hall' && /\bplay ?room\b/.test(text)) || (r.kind === 'gym' && has.includes('play_structure'))) return lay('preschool', 'lounge');
  if (raw === 'chapter_room' && (/\b(den|parlou?r|living room|lounge)\b/.test(text) || r.area < 36)) return { raw: 'lounge' };
  if ((raw === 'warehouse_floor' || raw === 'stockroom' || raw === 'workshop') && /mail(ing)? (sorting|center)|sorting/.test(text) && /mail|post|carrier/.test(text)) return lay('sorting', raw, { items: ['cubbies', 'storage_shelf', 'pallet'] });
  if (raw === 'lounge' && (OUTSIDE.test((src.use ?? '').toLowerCase()) || /\bpatio\b|rooftop (terrace|lounge|deck)/.test((src.name ?? '').toLowerCase()))) return lay('patio', raw);
  if (raw === 'lounge' && has.some((w) => TABLES.test(w)) && !has.some((w) => SOFT.test(w) || w === 'booth_seating')) return lay('tables', raw);
  if (raw === 'theater' && S.group === 'homes' && r.area < 150 && !has.includes('theater_seat')) return lay('screening', 'lounge');
  if (raw === 'dorm_room' && r.area > 100 && has.includes('twin_bed')) return lay('bunks', raw);
  if (r.kind === 'lab' && !/anatomy/.test(text) && has.includes('exam_table') && !has.includes('lab_bench')) return lay('exams', 'treatment_room');
  if (r.kind === 'lab' && has.includes('computer_workstation') && !has.some((w) => /lab_bench|fume_hood|test_rig|workbench|cleanroom/.test(w))) return { raw: 'computer_lab' };
  if (raw === 'locker_room' && /shower room/.test(text) && !has.some((w) => /locker/.test(w))) return { raw: 'restroom', items: [...has, 'shower'] };
  if (raw === 'dining_room' && r.kind === 'dining' && !src.tenant && r.area < 120 && (S.type === 'greek' || S.type === 'dorm' || S.type === 'worship' || (r.area < 80 && (S.type === 'community' || S.type === 'shelter'))) && !has.some((w) => /counter|station|booth|vending/.test(w))) return lay('tables', raw);
  if (raw === 'studio' && !has.some((w) => /easel|drafting|camera|mixing|music|piano/.test(w))) {
    if (has.includes('massage_table')) return { raw: 'treatment_room' };
    if (/music (school|lesson)/.test(text)) return { raw: 'rehearsal_room' };
    if (has.includes('pottery_wheel') || /ceramic|pottery/.test(text)) return lay('craft', raw, { items: [...has, 'kiln'] });
    if (has.includes('workbench') || /sculpture/.test(text)) return lay('craft', raw);
    if (has.includes('computer_workstation')) return { raw: 'open_office' };
  }
  if (raw === 'suite' && has.some((w) => w === 'bed' || w === 'twin_bed')) return { raw: 'bedroom' };
  if (raw === 'bedroom' && has.includes('twin_bed') && (S.type === 'fire_station' || /fire/.test(String(src.tenant ?? '').toLowerCase()))) return lay('bunks', 'dorm_room');
  if (raw === 'dining_room' && r.kind === 'dining' && !t && /home|private dining|formal/.test(text)) return { raw: 'dining_room', kind: 'dining_room' };
  if (raw === 'dining_room' && r.kind === 'dining' && !src.tenant && S.type === 'hotel' && r.area < 80 && !/breakfast|buffet|restaurant/.test(text)) return { raw: 'dining_room', kind: 'dining_room' };
  return undefined;
}

let care = false;
export const keepCare = (on = true) => { care = on; };

export function fixRooms(s: Site, plan: Plan) {
  if (s.L.provenance?.status === 'verified') return;
  const S = senseOf(s), done = new Set<string>();
  const only = s.tenants.length === 1 ? s.tenants[0] : undefined;
  for (const r of plan.rooms) {
    const src = r.src;
    if (src.space || src.home || src.unit || src.furnishingSet || Array.isArray(src.furniture) || r.look?.set) continue;
    if (r.kind === 'reserved' || r.kind === 'stairs' || r.kind === 'elevator' || r.kind === 'corridor') continue;
    if (r.kind === 'garage' || /^(service_bay|apparatus_bay)$/.test(src.kind) || listedIn(src).some((w) => /^(fire_engine|car_lift|car|parked_car)$/.test(w))) continue;
    const t = src.tenant ? s.tenant(src.tenant) : undefined;
    let fix = s.generated ? generated(r, S, t ?? (r.kind === 'clinic' ? only : undefined), !done.has(r.kind)) : recorded(r, S, t);
    if (!fix && s.generated && !t && r.kind === 'workshop' && S.type === 'workshop' && /\bgarages?\b/i.test(s.b.name ?? '')) fix = { raw: 'service_bay', name: 'Service Bay' };
    if (!fix) continue;
    if (care && r.kind === 'clinic' && (fix.raw === 'lounge' || fix.set === 'sense_cages')) continue;
    if (/^(apparatus_bay|service_bay)$/.test(fix.raw) && !r.doors.some((d) => d.kind === 'exit') && (plan.floor.level !== 0 || plan.floor.basement)) continue;
    done.add(r.kind);
    const kind = fix.kind ?? normKind(fix.raw, s.L.kind);
    const next: InteriorRoom = { ...src, kind: fix.raw };
    if (fix.name) next.name = fix.name;
    if (fix.set) next.furnishingSet = fix.set;
    if (fix.set && !fix.items && !Array.isArray(src.furnishings)) next.furnishings = [];
    if (fix.items) next.furnishings = [...new Set(fix.items)].map((item) => ({ item }));
    if (src.finish === 'office' && (kind === 'storage' || kind === 'workshop')) delete next.finish;
    if (fix.set === 'sense_patio') next.floorMaterial ??= 'concrete';
    r.src = next; r.kind = kind;
    if (fix.name || !src.name) r.label = [src.number, next.name ?? KINDS[kind].label].filter(Boolean).join(' ');
    r.look = undefined;
  }
}
