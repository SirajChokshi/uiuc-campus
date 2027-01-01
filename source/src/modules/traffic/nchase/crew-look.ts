import type { Appearance, CharactersService } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export function crewLook(C: CharactersService | undefined, v: Vehicle, i: number, look: Appearance): Appearance {
  if (look.model || look.occupation || look.skin) return look;
  const lead = C?.driver?.(v, { seed: v.id * 7919, outfit: 'staff', backpack: false });
  if (!i && lead) return lead;
  return { ...look, outfit: 'staff', occupation: v.kind === 'firetruck' ? 'firefighter' : 'paramedic' };
}
