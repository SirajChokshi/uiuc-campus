
import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { Seated } from '../ewperf/cause-seat.ts';
import { documented } from '../gen/fit-stack-kept.ts';
import { LEAST_CLEAR, LEAST_PITCH } from '../gen/fit-stack-mark.ts';
import { isRebuilt } from '../gen/rebuilt.ts';
import type { Choice, RestFix } from './walkin-rest.ts';

export const ARMORY = 'osm:relation/3317418';
export const ENTRY: XZ = [-1082.3, 221.6];
export const OVER = 2.8, PITCH = 2.9, EAVES = OVER + 2 * PITCH;
const SLAB = 0.3;
const ASIDE = 1.5, OFF = 0.15;

const spread = new WeakMap<InteriorFloor, number>();

const tied = (f: InteriorFloor) => f.openings.some((o) => o.kind === 'exit') || f.rooms.some((r) => r.tenant || r.home || r.verified || r.kind === 'reserved');
const clear = (pitch: number) => Math.max(LEAST_CLEAR, pitch - SLAB);

function overParking({ b, lead, base }: Choice) {
  return isRebuilt(b.id) && lead.drawn && Math.hypot(lead.e.at[0] - ENTRY[0], lead.e.at[1] - ENTRY[1]) < ASIDE && Math.abs(lead.y - base - OVER) <= OFF;
}

function restack(L: InteriorLayout, y: number) {
  const [low, up] = L.floors, was = up.y, pitch = OVER + PITCH - y;
  L.floors.splice(2);
  up.links = [];
  up.y = low.y + pitch;
  low.height = clear(pitch);
  up.height = clear(EAVES - OVER - PITCH);
  for (const f of L.floors) f.stack = { lid: EAVES, fitted: true };
  spread.set(up, up.y - was);
}

function noteSpread({ L }: { L: InteriorLayout }) {
  const up = L.floors[1] as (InteriorFloor & { seated?: Seated }) | undefined, more = up && spread.get(up);
  if (!up?.seated || more === undefined) return;
  spread.delete(up);
  up.seated = { ...up.seated, by: up.seated.by + more };
}

const fix: RestFix = {
  only: [ARMORY],
  seat(c) {
    const { L, b, floor, lead, base, generated } = c;
    if (!generated || !overParking(c) || Math.abs(b.height - EAVES) > OFF || documented(L)) return undefined;
    if (L.floors.length < 2 || L.floors[0] !== floor || L.floors.some((f) => f.basement || !f.stack) || L.floors.slice(2).some(tied)) return undefined;
    const y = lead.y - base;
    if (OVER + PITCH - y < LEAST_PITCH) return undefined;
    restack(L, y);
    return lead.y;
  },
  layout: noteSpread,
  ready: noteSpread,
};
export default fix;
