import type { Mode } from './types.ts';

export type Pin = Mode | 'off';

export const PINS: Record<string, Pin> = {
  'ct-basin': 'lowered',
  'ct-cycle': 'lowered',
  'ct-north': 'lowered',
  'ct-sixth': 'lowered',
  'ct-stone': 'lowered',
  'ct-third': 'lowered',
  'ct-white': 'lowered',
  'nb-mid': 'lowered',
  'nb-north': 'lowered',
  'nb-univ': 'lowered',
  'nc-arch': 'lowered',
  'nc-east': 'lowered',
  'nc-goodwin': 'lowered',
  'nc-gregory': 'lowered',
  'nc-hall': 'lowered',
  'nc-lincoln': 'lowered',
  'nc-loomis': 'lowered',
  'nc-mid': 'lowered',
  'nc-mseb': 'lowered',
  'nc-west': 'lowered',
  'nc-wright': 'lowered',
  'ub-busey': 'lowered',
  'ub-coler': 'lowered',
  'ub-lincoln': 'lowered',
  'ub-mccullough': 'lowered',
  'ub-race': 'lowered',
  'ub-rail': 'lowered',
};
