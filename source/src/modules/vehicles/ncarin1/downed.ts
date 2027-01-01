import type { PlayerService } from '../../player/api.ts';

const UP = 0.6;

type Fallen = PlayerService & { floored?: boolean; wipingOut?: boolean };

export const offFeet = (tumbling: boolean, knocked: number, rising: number) => tumbling || knocked > 0 || rising >= UP;

export const downed = (p: PlayerService | undefined) => !!(p as Fallen | undefined)?.floored || !!(p as Fallen | undefined)?.wipingOut;
