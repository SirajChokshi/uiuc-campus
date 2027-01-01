import type { Act } from '../../../core/keys/scheme.ts';

export interface Move {
  label: string;
  detail?: string;
  steps: readonly (readonly Act[])[];
}

export const HEAVY_CHORD: Move = { label: 'Heavy punch', detail: 'Breaks a raised guard', steps: [['jump'], ['attack']] };

const COUNTER: Move = { label: 'Counter', detail: 'Right after a dodge or a quick block', steps: [['attack']] };
const SHOVE: Move = { label: 'Shove', detail: 'Throws an off-balance foe', steps: [['back'], ['heavy']] };
const AWAY: Move = { label: 'Back away', detail: 'Hold, or sprint off', steps: [['back']] };

export const fightMoves = (heavy: boolean, shove: boolean): Move[] => [...(heavy ? [] : [HEAVY_CHORD]), COUNTER, ...(shove ? [SHOVE] : []), AWAY];

export function hasShove(melee: unknown): boolean {
  const parts = (melee as { fray?: { parts?: unknown } } | undefined)?.fray?.parts;
  return Array.isArray(parts) && parts.some((p: { shoved?: unknown; backing?: unknown } | null) => !!p && p.shoved instanceof WeakMap && typeof p.backing === 'function');
}

export const SKATE_MOVES: readonly Move[] = [
  { label: 'Flip in the air', detail: 'Add a direction for other flips', steps: [['interact']] },
  { label: 'Grind a curb or ledge', steps: [['interact']] },
  { label: 'Spin in the air', steps: [['left'], ['right']] },
  { label: 'Grab in the air', steps: [['sprint']] },
  { label: 'Manual', detail: 'Hold', steps: [['walk', 'interact']] },
];
