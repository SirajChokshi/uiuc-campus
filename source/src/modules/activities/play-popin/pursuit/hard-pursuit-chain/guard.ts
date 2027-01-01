import type { Scene } from '../contract.ts';

export const aboard = (sc: Scene) => sc.driving;

export function clueStakes(sc: Scene, crept: boolean, need: number) {
  const lead = crept && sc.spec.index < sc.spec.count - 1;
  return {
    call: lead ? `Grab ${need} clues for a lead` : 'Grab clues to rattle them',
    hint: lead ? 'Grab the clues they dropped for a lead' : 'Grab the clues they dropped to rattle them',
    done: lead ? '' : 'All clues grabbed',
  };
}
