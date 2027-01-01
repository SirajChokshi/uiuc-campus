import { fillPronouns, roleGender, type Appearance } from '../../../characters/api.ts';
import { DRUMLINE } from '../../missions/regulars.ts';
import { genderLook, lastingLook, partGender, partName, regular, standRole, type Casters } from '../../play-uniforms/gender.ts';

export const HOST = 'Theo';
export interface Club { name: string; short: string; color: string }

export const hostName = (club: Pick<Club, 'name' | 'short'>) => partName(HOST, partGender({ role: standRole(club.name, club.short), name: HOST }), HOST);

export const hostLook = (C: Casters | undefined, club: Club) =>
  lastingLook(C, regular({ name: HOST, id: `fair:${hostName(club)}`, shirt: club.color }, standRole(club.name, club.short)), { seed: 6061, outfit: 'student', shirt: club.color });

export const keeperLook = (club: string, seed: number) => genderLook({ seed, outfit: 'student' }, { role: standRole(club) });

export function visitorLook(seed: number, look: Appearance = {}, club?: Pick<Club, 'name' | 'short'>) {
  const g = club ? roleGender(standRole(club.name, club.short)) : null;
  return genderLook({ ...look, seed }, { role: g ? fillPronouns('{women|men} recruited', g) : 'fair visitor' });
}

export const rivalName = (r: { name: string; club: string; short?: string }) => partName(r.name, partGender({ role: standRole(r.club, r.short), name: r.name }, `rival:${r.name}`), `rival:${r.name}`);

export const rivalLook = (C: Casters | undefined, r: { name: string; club: string; short?: string }, seed: number, shirt: string) =>
  lastingLook(C, regular({ name: r.name, id: `rival:${r.name}`, outfit: 'athlete', shirt, backpack: false }, standRole(r.club, r.short)), { seed, outfit: 'athlete', shirt });

export const judgeLook = (C?: Casters) => lastingLook(C, regular({ name: 'Judge', id: 'fair:judge', age: 'adult', outfit: 'staff', jobs: ['professor'], backpack: false }, 'fair judge'), { seed: 7311, outfit: 'staff', occupation: 'professor' });

export const DRUMMERS = DRUMLINE.map((d, i) => regular(d, d.role ?? (i ? 'drummer' : 'drumline captain')));

export const drummerLook = (C: Casters | undefined, i: number) =>
  lastingLook(C, DRUMMERS[i], { seed: 4100 + i * 311, outfit: 'student', shirt: DRUMMERS[i].shirt }, DRUMMERS);

export const fanLook = (i: number) => genderLook({ seed: 7300 + i * 97, outfit: 'casual', backpack: i === 2 }, { role: 'drumline fan' });

