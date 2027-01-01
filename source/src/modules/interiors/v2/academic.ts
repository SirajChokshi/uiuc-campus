import type { Item } from '../furnish.ts';
import { rArea, rd, rw } from '../geom.ts';
import { tenantKind } from '../kinds.ts';
import { sportOf } from '../sport.ts';
import type { PRoom } from '../plan.ts';
import { drawAcademic } from './academic-draw.ts';
import { Fit } from './academic-fit.ts';
import { givenRole, mix, type Family } from './academic-mix.ts';
import { arrange, labOf, type Role } from './academic-rooms.ts';
import type { Floor, Laid, Pass, Site } from './pass.ts';

const HOSTS: Record<string, Family> = { academic: 'campus', lab: 'science', research: 'science', school: 'school', library: 'library', studio: 'arts' };
const APART = /police|\bfsi\b|fire service|\bwcia\b|\bweft\b|\bfm\b|japan house|tea ?house|barn|garage/i;

export function familyOf(s: Pick<Site, 'L' | 'b'>): Family | undefined {
  const host = String(s.L.kind || s.b.kind || '').toLowerCase(), name = `${s.L.name ?? ''} ${s.b.name ?? ''}`;
  if (!Object.hasOwn(HOSTS, host) || APART.test(name)) return undefined;
  return HOSTS[host];
}

const n = (items: Item[], re: RegExp) => { let c = 0; for (const i of items) if (re.test(i.kind)) c++; return c; };
const seated = (items: Item[]) => { let c = 0; for (const i of items) if (i.seat) c++; return c; };
const DESKS = /^(desk|cubicle)$/, TOPS = /^(table|cafe_table|round_table|conference_table|reading_table|high_table)$/, BENCH = /^(lab_bench|workbench|prep_table|desk|table)$/;
const KIDS = /\b(infants?|toddlers?|nursery|pre-?school|pre-?k|pre-?kindergarten|kindergarten|day ?care|child ?care)\b/;
const PRIMARY = /elementary|primary (school|class)|\b(first|second|third|fourth|fifth|[1-5](st|nd|rd|th)) grade/;
const GROWN = /training|seminar|methods|observation|research|graduate|plant|tree|greenhouse/;
const OWN = /vacant|unassigned|unfinished|shell space|clean ?room|wind tunnel|anechoic|mri|growth chamber|vivarium|holding|courtroom|moot|mock|simulat|clinic|piano|music|dance|rehears|recording|broadcast|radio|photograph|photo studio|darkroom|kiln|coffee|caf[eé]|gallery|exhibit|museum|entrance|lobby|reception area|waiting/;
const OWN_KIT = /piano|music_stand|camera|mixing_console|microphone|imaging_scanner|cleanroom|exam_table|hospital_bed|mannequin|treadmill|kiln|wind_tunnel|animal_stall|grow_bench|range$|bleachers|aquarium|column|mural|reception_desk/;

function roleOf(r: PRoom): Role | undefined {
  const raw = r.src.kind;
  switch (r.kind) {
    case 'office': return raw === 'office' ? (r.area > 60 ? 'workroom' : 'office') : undefined;
    case 'open_office': return raw === 'open_office' || raw === 'admin_suite' ? 'workroom' : undefined;
    case 'classroom': return 'classroom';
    case 'lecture': return raw === 'lecture_hall' || raw === 'lecture' ? 'lecture' : undefined;
    case 'computer_lab': return 'computers';
    case 'lab': return 'lab';
    case 'meeting': return raw === 'study_room' ? 'study' : 'meeting';
    case 'library': return raw === 'stacks' ? undefined : 'reading';
    case 'studio': return 'studio';
    case 'workshop': return raw === 'makerspace' ? 'maker' : undefined;
    case 'dining': return 'lunch';
    default: return undefined;
  }
}

function poor(f: Floor, r: PRoom, role: Role, items: Item[], wants: string[]): boolean {
  const A = Math.max(rArea(r.inner), r.area * 0.7), seats = seated(items);
  switch (role) {
    case 'office': { const d = n(items, DESKS); return !d || !n(items, /office_chair/) || (r.area >= 28 && d < 2); }
    case 'workroom': return seats < Math.max(1, Math.min(A / 22, 14));
    case 'lecture': return n(items, /seat_row/) * 4 < Math.min(A / 2.4, 240);
    case 'classroom': return (/turn and talk/.test(r.src.use?.toLowerCase() ?? '') && n(items, /seat_row/) > 0) || !n(items, /seat_row/) && seats < Math.min(r.src.capacity || 99, A / 4, 50);
    case 'computers': return seats < Math.min(r.src.capacity || 99, A / 7, 40);
    case 'lab': {
      const b = n(items, BENCH), kind = labOf(`${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase(), (f.L.name ?? '').toLowerCase(), wants);
      if (kind !== 'wet') return n(items, /fume_hood|lab_bench/) > 0 || b < A / 40;
      return b < Math.max(1, Math.min(A / 45, 8)) || (r.src.kind !== 'teaching_lab' && n(items, /stool/) > 4 * Math.max(1, b));
    }
    case 'meeting': case 'study': return seats < Math.max(2, Math.min(A / 10, 12));
    case 'reading': return seats < Math.max(2, Math.min(A / 12, 40)) || (A > 55 && n(items, TOPS) + n(items, /sofa|armchair/) < 2);
    case 'studio': return seats < Math.max(2, Math.min((r.src.capacity || 99) * 0.6, A / 16, 20));
    case 'maker': return n(items, BENCH) < Math.max(2, Math.min(A / 40, 8));
    case 'lunch': return seats < Math.min(A / 8, 30);
    case 'nursery': case 'primary': case 'carrels': case 'kitchen': case 'copy': case 'lounge': return true;
    default: { const never: never = role; return never; }
  }
}

function worth(role: Role, items: Item[]) {
  if (role === 'lab' || role === 'maker') return n(items, BENCH) * 3 + seated(items) * 0.3;
  if (role === 'office' || role === 'workroom') return Math.min(n(items, DESKS), seated(items)) * 3 + seated(items) * 0.2;
  if (role === 'lecture') return n(items, /seat_row/);
  return seated(items) + n(items, TOPS);
}

function furnish(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  if (!familyOf(f)) return undefined;
  const given = givenRole(r);
  if (given) { const a = new Fit(f, r); arrange(a, given); return a.laid(); }
  const s = r.src, sp = s.space;
  let role = roleOf(r);
  if (!role || r.area < 6 || Math.min(rw(r.inner), rd(r.inner)) < 1.8) return undefined;
  const preschool = s.furnishingSet === 'sense_preschool' && role === 'classroom';
  if (Array.isArray(s.furniture) || s.unit || (s.furnishingSet && !preschool) || r.faces || r.look?.set || (r.look && !sp)) return undefined;
  if (sp && (!sp.shared || sp.features?.length || sp.density === 'sparse')) return undefined;
  if (f.opts.local?.(r).some((w) => w !== 'chair' && !(w === 'tablet_arm_chair' && (role === 'classroom' || role === 'lecture'))) || sportOf(s, r.kind)) return undefined;
  const t = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase(), wants = (Array.isArray(s.furnishings) ? s.furnishings : []).map((q) => String(q?.item ?? '').toLowerCase());
  if (preschool || role === 'classroom' && (wants.includes('crib') || wants.includes('toy_shelf') || (KIDS.test(t) && !GROWN.test(t)))) role = 'nursery';
  else if (OWN.test(t) || wants.some((w) => OWN_KIT.test(w))) return undefined;
  const biz = s.tenant ? f.tenant(s.tenant) : undefined;
  if (biz && !/^(office|classroom|lab|studio|library|computer_lab|workshop)$/.test(tenantKind(biz) ?? 'office')) return undefined;
  if (role === 'studio' && wants.includes('computer_workstation') && !wants.includes('drafting_table')) role = 'maker';
  if (role === 'classroom' && r.area >= 25 && (PRIMARY.test(t) || (PRIMARY.test((f.L.name ?? '').toLowerCase()) && !GROWN.test(t)))) role = 'primary';
  if (role === 'classroom' && wants.includes('fixed_lecture_seat') && !wants.includes('study_table') && !/turn and talk/.test(t)) role = 'lecture';
  if (role === 'nursery' || role === 'primary') { const a = new Fit(f, r); arrange(a, role); return preschool && worth(role, a.items) < 3 ? undefined : a.laid(); }
  const was = usual();
  if (was.items.some((i) => i.kind === 'custom' && (i.solid || i.w * i.d > 2) && !(role === 'lecture' && i.y > 1))) return was;
  if (!poor(f, r, role, was.items, wants)) return was;
  if (sp && seated(was.items) > Math.max(2, r.area / 15)) return was;
  const a = new Fit(f, r);
  arrange(a, role);
  const dry = role === 'lab' && labOf(t, (f.L.name ?? '').toLowerCase(), wants) !== 'wet';
  const need = worth(role, was.items) * (role === 'lecture' ? 1.25 : 1);
  return worth(role, a.items) > (dry ? 2.5 : need) ? a.laid() : was;
}

export const pass: Pass = {
  plan(s, plan) { const fam = familyOf(s); if (fam) mix(s, plan, fam); },
  room: furnish,
  draw(f, stage) { if (familyOf(f)) drawAcademic(f.plan, stage.M); },
};
