import type { Gender } from '../../../characters/api.ts';
import { kit } from '../../plan.ts';
import { lastingLook, partGender, partName, regular, type Casters } from '../../play-uniforms/gender.ts';
import { rngFrom } from '../../sites.ts';
import { RORY, TESS, type Voice } from './banter.ts';

export interface SkateHost { name: string; role: string; gender: Gender; voice: Voice }

export function skateHostOf(name: string, role: string, voice: Voice, gender?: Gender): SkateHost {
  const g = partGender({ role, name, gender, id: `skate:${name}` });
  return { name: partName(name, g, `skate:${name}`), role, gender: g, voice };
}

export const HOSTS = { school: skateHostOf('Rory', 'skate coach', RORY), jam: skateHostOf('Tess', 'skate host', TESS) };

export function hostOf(kind: keyof typeof HOSTS, who?: string): SkateHost {
  const h = HOSTS[kind];
  return !who || who === h.name ? h : Object.values(HOSTS).find((q) => q.name === who) ?? skateHostOf(who, h.role, h.voice);
}

export const hostLook = (id: string, h: SkateHost, C?: Casters) =>
  lastingLook(C, regular({ name: h.name, id: `skate:${h.name}`, gender: h.gender, outfit: 'student', backpack: false }, h.role), kit.student(rngFrom(`skate:${id}`), { backpack: false }));
