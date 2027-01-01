import type { Ctx } from '../../../core/types.ts';
import { EVADE } from '../evade/layers.ts';
import type { Host } from '../tactics/host.ts';
import type { Tactics } from '../tactics/tactics.ts';
import { attachPursuit } from './hub.ts';
import { PURSUIT } from './layers.ts';

export function installPursuit(tac: Tactics, ctx: Ctx, host: Host) { attachPursuit(tac, ctx, host, [...EVADE, ...PURSUIT]); }
