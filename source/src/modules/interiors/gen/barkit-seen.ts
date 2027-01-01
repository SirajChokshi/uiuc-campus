
import type { Look } from '../character.ts';
import type { Plan, PRoom } from '../plan.ts';
import { branded } from './brands.ts';
import { curated } from './wares.ts';

export interface Seen {
  look?: Look;
  stone?: number;
  bench?: number; facing?: number; armchairs?: number;
  marble?: boolean;
  coffers?: number;
  mirror?: boolean;
  globes?: boolean;
  timber?: number;
  barrels?: boolean;
  standing?: boolean;
}

const SEEN: Record<string, Seen> = {
  'punch-bar-and-lounge': {
    look: { ceiling: 'painted_plaster', cc: 0x4a3020, trim: 0x3a281c, wall: 'painted_drywall', wc: 0x8a847a, floor: 'hardwood', fc: 0x4a3022, wainscot: 0x3e2a1e, accent: 0, rail: 0, signage: false },
    coffers: 0x5a3a24, stone: 0xd8c4a8, bench: 0x9a4a2a, facing: 0x2f5a40, armchairs: 0xe0d4bc, marble: true, mirror: true, globes: true,
  },
  'barrelhouse-34': {
    look: { floor: 'painted_concrete', fc: 0x7a4a40, wall: 'wood_panel', wc: 0x6a4c36, ceiling: 'wood_beam', cc: 0x4a3628, trim: 0x4e3624, rail: 0, signage: false },
    timber: 0x6e4c30, barrels: true, standing: true,
  },
};

export function seenIn(plan: Plan, r: PRoom): Seen | undefined {
  const t = r.src.tenant;
  if (r.kind !== 'bar' || !t || !Object.hasOwn(SEEN, t) || r.src.space || r.look?.set || branded(r) || curated(plan, r) || Array.isArray(r.src.furniture)) return;
  return SEEN[t];
}

export function dressBars(plan: Plan) {
  for (const r of plan.rooms) {
    const seen = r.kind === 'bar' ? seenIn(plan, r) : undefined, l = seen?.look;
    if (!l) continue;
    const look: Look = { ...r.look, ...l };
    if (!look.accent) delete look.accent;
    if (!look.rail) delete look.rail;
    r.look = look;
  }
}
