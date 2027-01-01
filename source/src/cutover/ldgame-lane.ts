import { sharing } from '../modules/vehicles/material.ts';
import type { Any, Lane } from './api.ts';
import { ldNote, ldOn } from './ld.ts';
import { joinBuilds, sharedSolid, shareStats } from './ldgame-share.ts';

export const lane: Lane = {
  open(ctx) {
    if (!ldOn('game') || ctx.config.quality === 'low') return;
    if (!joinBuilds(ctx.renderer)) return;
    sharing.solid = sharedSolid;
    (ldNote('game') as Any).share = shareStats;
  },
};
