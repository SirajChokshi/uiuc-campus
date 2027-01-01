import { clearFor, layerOf } from '../play-world/story/lanes.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../pedestrians/api.ts';
import '../api.ts';
import { dist } from '../graph.ts';
import { attempt } from '../packs/story/hooks.ts';
import type { PackHost } from '../packs.ts';
import { watchStory } from './quiet.ts';

interface Start { at: XZ; host: XZ }

const ROOM = 3;
const GONE = 45;
const TRAVEL = 20;

let held: { start: Start; off: () => void } | null = null;
let opening: { start: Start; arrived: boolean; t: number } | null = null;

export function clearing({ at, host }: Start) {
  return { x: (at[0] + host[0]) / 2, z: (at[1] + host[1]) / 2, r: Math.min(dist(at, host), 16) / 2 + ROOM };
}

function hold(ctx: Ctx, start: Start | null) {
  if ((held?.start ?? null) === start) return;
  held?.off(); held = null;
  if (!start) return;
  const { x, z, r } = clearing(start);
  const off = attempt(() => (layerOf(ctx) ? clearFor(ctx, { people: 0 }, { at: [x, z], r }) : ctx.services?.pedestrians?.keepOut?.(x, z, r)));
  if (off) held = { start, off };
}

export function guardApproaches(h: PackHost) {
  const ctx = h.ctx;
  hold(ctx, null); opening = null;
  watchStory(() => ctx.services?.activities?.active?.kind === 'story');
  ctx.events.on('activity:checkpoint', () => { if (opening) closeApproach(h); });
}

export function openApproach(h: PackHost, start: Start | undefined) {
  opening = start ? { start, arrived: false, t: 0 } : null;
  hold(h.ctx, start ?? null);
}
export function closeApproach(h: PackHost) { opening = null; hold(h.ctx, null); }

export function tendApproach(h: PackHost, dt: number, waiting?: Start) {
  if (opening) {
    opening.t += dt;
    if (dist(h.here, opening.start.host) < GONE) opening.arrived = true;
    else if (opening.arrived || opening.t > TRAVEL) opening = null;
  }
  hold(h.ctx, opening?.start ?? (h.active ? null : waiting ?? null));
}
