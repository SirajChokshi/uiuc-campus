import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import { partOf } from '../gen/apartments.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { purposeOf } from './sense-purpose.ts';
import type { KitName } from './tpl-home-stock.ts';
import type { Scheme, Skin } from './tpl-home-style.ts';

export type Household = 'students' | 'family' | 'couple' | 'retired' | 'crew';
export type Occupant = 'student' | 'gamer' | 'parents' | 'child' | 'baby' | 'teen' | 'couple' | 'guest' | 'elder' | 'crew';

const low = (...s: (string | undefined)[]) => s.filter(Boolean).join(' ').toLowerCase();
const roll = (seed: number, key: string) => makeRng(seed, key)();
const GREEK = /fraternity|sorority|^(alpha|beta|gamma|delta|epsilon|zeta|theta|kappa|lambda|sigma|phi|chi|psi|omega|tau|pi) (alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)\b/;
const ELDER = /senior (living|apartment|housing|center|communit|citizen)|retire|assisted living|memory care|independent living|nursing/;
const STUDENT = /student|by the bed|furnished|campus|yugo|university|\b[3-6][- ]?(bed|br)[a-z]*[ ,/&-]*(and )?[3-6][- ]?ba/;
const FAMILY = /family|families|townho|orchard (downs|place|south)|married/;

const nearCampus = ([x, z]: XZ) => x > -1350 && x < 1300 && z > -1100 && z < 1000;

function rooms(f: Floor, r: PRoom): PRoom[] {
  const part = partOf(r);
  if (part) return f.plan.rooms.filter((q) => q.kind === 'bedroom' && partOf(q)?.main === part.main).sort((a, b) => partOf(a)!.n - partOf(b)!.n);
  return f.plan.rooms.filter((q) => q.kind === 'bedroom' && q.src.unit === r.src.unit && q.reached).sort((a, b) => b.area - a.area || a.i - b.i);
}

export function householdOf(f: Floor, r: PRoom): Household {
  const p = purposeOf(f, r), part = partOf(r), name = low(f.b.name, f.L.name);
  if (p.id === 'bunk_room') return 'crew';
  const said = low(r.src.name, r.src.use, part?.unit.name, part?.unit.use);
  const leased = f.tenants.filter((t) => t.category === 'apartments').map((t) => low(t.name, t.subcategory)).join(' ');
  const all = `${name} ${leased} ${said}`;
  if (p.building === 'greek' || GREEK.test(name)) return 'students';
  if (ELDER.test(all)) return 'retired';
  const key = `${f.b.id}:${part?.main.src.id ?? r.src.unit ?? ''}`, v = roll(41, key), n = rooms(f, r).length;
  if (/director|staff|faculty|house ?(mother|director)|live-in|manager|caretaker|rector/.test(said)) return n > 1 && v < 0.6 ? 'family' : 'couple';
  if (/president's house|convent|rectory|monastery|parsonage|manse|newman|friary/.test(name) || p.building === 'worship') return 'couple';
  if (p.building === 'dorm' || p.building === 'shelter') return 'students';
  if (FAMILY.test(all)) return n > 1 && v < 0.7 ? 'family' : 'couple';
  if (STUDENT.test(all)) return 'students';
  const near = !!f.b.polygon?.[0]?.[0] && nearCampus(f.b.polygon[0][0]);
  if (p.building === 'house') {
    if (near && v < 0.35) return 'students';
    return n >= 2 ? (v < 0.75 ? 'family' : v < 0.9 ? 'couple' : 'retired') : v < 0.7 ? 'couple' : 'retired';
  }
  if (near) return v < (n >= 3 ? 0.9 : 0.6) ? 'students' : 'couple';
  if (n >= 2) return v < 0.6 ? 'family' : v < 0.85 ? 'couple' : 'retired';
  return v < 0.75 ? 'couple' : 'retired';
}

export function occupantOf(f: Floor, r: PRoom, h: Household): Occupant {
  const list = rooms(f, r), i = Math.max(0, list.indexOf(r)), v = roll(43, `${f.b.id}:${r.src.id}`), said = low(r.src.name, r.src.use);
  if (/nursery|baby|infant/.test(said)) return 'baby';
  if (/child|kid/.test(said)) return 'child';
  if (/guest/.test(said)) return 'guest';
  switch (h) {
    case 'crew': return 'crew';
    case 'students': return v < 0.35 ? 'gamer' : 'student';
    case 'retired': return i === 0 ? 'elder' : 'guest';
    case 'couple': return i === 0 ? 'couple' : 'guest';
    case 'family': {
      if (i === 0) return 'parents';
      const order: Occupant[] = roll(47, `${f.b.id}:${r.src.unit ?? ''}`) < 0.5 ? ['child', 'baby', 'teen'] : ['teen', 'child', 'baby'];
      return order[(i - 1) % 3];
    }
    default: { const never: never = h; return never; }
  }
}

interface Look { models: Partial<Record<KitName, string>>; art?: string[];   accents?: Skin[]; wall?: number }
const arts = (s: string) => s.split(' ').map((a) => (a.startsWith('home_poster') || a === 'home_portrait' ? a : `hd_art_${a}`));
const paint = (c: number): Skin => ({ m: 'paint', c });

const LOOKS: Record<Occupant, Look> = {
  student: { models: { full: 'hd_var_home_bed_full_b', rug: 'home_rug' }, art: arts('home_poster_a home_good_company home_poster_b'), accents: [paint(0x8a9bb0), paint(0xc8a86a), paint(0x9a8aa8)] },
  gamer: { models: { full: 'home_bed_full', queen: 'home_bed_queen', rug: 'hd_var_home_rug_a', deskChair: 'hd_var_acad_chair_task_b' }, art: arts('home_poster_b academic_nebula bar_night_street'), accents: [paint(0x4e5a70), paint(0x5e6e5e)] },
  parents: { models: {} },
  couple: { models: {} },
  child: { models: { full: 'hd_var_home_bed_full_b', dresser: 'hd_var_home_dresser_a', rug: 'home_rug' }, art: arts('academic_star_chart bar_tiger home_cranes'), accents: [paint(0x8fb0c8), paint(0xd8b46a), paint(0x9cc0a0)], wall: 0xe8e6dc },
  baby: { models: { dresser: 'hd_var_home_dresser_a', armchair: 'hd_var_home_armchair_a', rug: 'hd_var_home_rug_a' }, art: arts('home_cranes academic_star_chart'), accents: [paint(0xb8c8b0), paint(0xd8b8b0), paint(0xb4c4d4)], wall: 0xece6dc },
  teen: { models: { full: 'hd_var_home_bed_full_a', computer: 'hd_var_acad_monitor_keyboard_a' }, art: arts('home_poster_a bar_psych_sun home_poster_b'), accents: [paint(0x6a8a9a), paint(0xa87a8a), paint(0x7a8a60)] },
  guest: { models: { computer: 'hd_var_acad_monitor_keyboard_a' } },
  elder: { models: { queen: 'hd_var_home_bed_queen_a', full: 'hd_var_home_bed_full_a', armchair: 'hd_var_home_armchair_b', rug: 'hd_var_home_rug_b', dresser: 'home_dresser' }, art: arts('home_bouquet academic_river_valley bar_farm_sunset'), accents: [{ m: 'wallpaper', c: 0xb8a890 }, { m: 'wallpaper', c: 0x9aa894 }] },
  crew: { models: { twin: 'hd_var_home_dorm_bed_b', desk: 'acad_desk_office', deskChair: 'acad_chair_task' }, art: arts('academic_colonnade home_lake_dusk') },
};

const CREW: Scheme = { floor: { m: 'luxury_vinyl_plank' }, wall: paint(0xdcd8d0), ceil: { m: 'ceiling_tile', c: 0xe2e0da }, trim: 0x4e4c4a, feature: paint(0x8a4a40), lamp: 'troffer', warm: 0.6, power: 1.15 };

export function lookOf(o: Occupant, base: Scheme, art: string[], turn: number): { models: Partial<Record<KitName, string>>; art: string[]; scheme: Scheme } {
  const L = LOOKS[o];
  if (o === 'crew') return { models: L.models, art: L.art!, scheme: CREW };
  const scheme: Scheme = { ...base };
  if (L.accents) { scheme.feature = L.accents[turn % L.accents.length]; scheme.panels = false; }
  if (L.wall) scheme.wall = paint(L.wall);
  if (o === 'student' || o === 'gamer') { scheme.crown = false; scheme.dado = undefined; }
  return { models: L.models, art: L.art ?? art, scheme };
}
