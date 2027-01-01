import type { Gender } from '../../../characters/api.ts';
import { roleAt } from '../../persona.ts';
import { partGender, partName, type Part } from '../../play-uniforms/gender.ts';

export interface Host { name: string; role: string; gender?: Gender }

export const HOSTS = {
  hoops: { name: 'Darius', role: 'basketball player' },
  disc: { name: 'Imani', role: 'disc player' },
  kicks: { name: 'Coach Reyes', role: 'football coach', gender: 'male' },
  volley: { name: 'Marisol', role: 'volleyball player' },
} satisfies Record<string, Host>;

export const SPECTATOR = 'spectator';

export function hostAt(host: Host, place?: string): Part & { name: string; gender: Gender } {
  const role = place && !/^(near|off|beside) /.test(place) ? roleAt(host.role, place) : host.role;
  const id = `pastimes:${host.name}`, gender = partGender({ ...host, role, id });
  return { name: partName(host.name, gender, id), role, gender, id };
}
