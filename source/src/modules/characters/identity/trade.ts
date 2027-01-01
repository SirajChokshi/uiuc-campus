import type { Appearance } from '../api.ts';
import { inSeason, type Model, type Wardrobe } from '../authored.ts';
import { decideGender, femaleShare, soleGender, type Gender } from '../gender/index.ts';
import { bodyFitsRole } from '../gender/register.ts';
import { workUniform } from '../kit/workwear.ts';
import { isOfficer, shownBy } from './gender.ts';
import { uniformed } from './officer.ts';

const norm = (s: string) => s.toLowerCase().trim().replace(/[\s-]+/g, '_');
const EVERYDAY = new Set(['student', 'casual', 'athlete', 'staff', 'player']);

export const oneGender = (list: readonly Model[]) => {
  const shown = list.map(shownBy);
  return !!soleGender(shown.includes('female'), shown.includes('male'));
};

export function bodiesFor(w: Wardrobe, job: string): Model[] {
  const j = norm(job);
  if (isOfficer(j)) return w.models.filter((m) => m.role !== 'player' && uniformed(m) && inSeason(m.season, w.season));
  const kits = (w.kits?.() ?? []).filter((m) => !!workUniform(m.kit!, j)), crew = w.crew?.(j) ?? [];
  const own = w.models.filter((m) => !m.kit && m.role !== 'player' && inSeason(m.season, w.season));
  const exact = own.filter((m) => m.job === j || (!!m.roles && bodyFitsRole(m.roles, j)));
  return [...kits, ...crew, ...(exact.length ? exact : own.filter((m) => m.tags.includes(j)))];
}

export function oneGenderJob(w: Wardrobe, a: Appearance): boolean {
  if (a.outfit === 'player' || a.skin) return false;
  if (a.role) {
    const made = [...(w.reserved ?? []), ...w.models].filter((m) => !m.for && !!m.roles && bodyFitsRole(m.roles, a.role));
    if (made.length) return oneGender(made);
  }
  if (a.outfit === 'police') return oneGender(bodiesFor(w, 'police'));
  if (a.occupation) return oneGender(bodiesFor(w, a.occupation));
  return !!a.role && !EVERYDAY.has(norm(a.role)) && oneGender(bodiesFor(w, a.role));
}

export function oneGenderPost(w: Wardrobe, jobs: readonly string[], mixed = false): boolean {
  const list = jobs.map((j) => bodiesFor(w, j));
  return oneGender(mixed ? list.flat() : list.find((l) => l.length) ?? []);
}

export const tradeGender = (a: Appearance, seed: number): Gender => decideGender({ seed, share: femaleShare(a.outfit === 'police' || isOfficer(a.occupation) ? 'police' : 'staff') });
