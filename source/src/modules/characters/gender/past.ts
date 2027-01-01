import { makeRng } from '../../../core/load.ts';
import { authoredGender, idGender } from './body.ts';
import type { Gender } from './core.ts';

const OUTFITS = ['casual', 'student', 'police', 'staff', 'athlete', 'player'];

export const femaleShare = (outfit: string) => (outfit === 'police' ? 0.3 : 0.5);

export const drawnGender = (draw: number, outfit: string, hero = false): Gender => (!hero && draw < femaleShare(outfit) ? 'female' : 'male');

export const oldGender = (a: { outfit?: string }, seed: number, who?: { base?: string }): Gender => {
  const g = makeRng(seed, 'person'), r = g(), outfit = a.outfit && OUTFITS.includes(a.outfit) ? a.outfit : r < 0.65 ? 'student' : 'casual';
  return drawnGender(g(), who?.base ?? outfit);
};

const ids = (g: Gender, s: string) => Object.fromEntries(s.split(' ').map((k) => [`chr_${k}`, g])) as Record<string, Gender>;
const KNOWN: Readonly<Record<string, Gender>> = {
  ...ids('female', 'professor food_worker student_skirt dress_summer student_denim nurse_scrubs cashier researcher'),
  ...ids('male', 'student_orange_tee student_sweater casual_flannel campus_worker bus_driver police_officer athlete player_varsity student_shorts casual_plaid student_rainshell gameday_fan grad_student'),
};

export function gendersOf(entries: readonly { id: string; name?: string; tags?: readonly string[]; extra?: Record<string, unknown> }[]): Map<string, Gender> {
  const out = new Map<string, Gender>();
  for (const e of entries) {
    const kit = e.extra?.crowd_kit as { family?: string } | undefined;
    const g = authoredGender({ gender: e.extra?.gender, sex: e.extra?.sex, id: e.id, name: e.name, tags: e.tags, kit });
    if (g) out.set(e.id, g);
  }
  return out;
}

export const retiredGender = (id: string | null | undefined, known?: ReadonlyMap<string, Gender> | null): Gender | null =>
  id ? known?.get(id) ?? idGender(id) ?? (Object.hasOwn(KNOWN, id) ? KNOWN[id] : null) : null;
