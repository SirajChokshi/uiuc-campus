import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { buildRing } from '../../bugwalk/ring.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { questWorld, type QuestSet, type SetOpts } from '../index.ts';
import { missionAllowed } from '../../peaceful-missions/index.ts';

export const ringSet = (at: XZ, r: number): SetOpts => ({ key: 'quad:ring', area: { at, r: r + 5 }, layout: `${Math.round(at[0])},${Math.round(at[1])}` });

export function keepRing(set: QuestSet, h: Pick<PackHost, 'ctx' | 'ground'>, at: XZ, r: number) {
  if (!missionAllowed('sparring-club:ring')) return;
  set.keep('ring', { build: () => { const P = buildRing(h, at, r); set.root.add(P.root); return P; }, drop: (P) => P.dispose(), blocks: false });
  set.clear({ people: 0 });
}

export interface Member { id: string; at: XZ; anim: Anim; make: (unseen: boolean) => Actor | null }

const xz = (a: Actor): XZ => [a.position.x, a.position.z];

function post(a: Actor, m: Member, centre: XZ) {
  const settle = () => { a.face(centre); a.play(m.anim); };
  if (dist(xz(a), m.at) < 1) { settle(); return; }
  void a.walkTo(m.at, { within: 0.6 }).then((ok) => { if (ok) settle(); }, () => {});
}

export function member(set: QuestSet, ctx: Ctx, centre: XZ, m: Member): Actor | null {
  if (!missionAllowed('sparring-club:ring')) return null;
  const W = questWorld(ctx);
  return set.keep<Actor | null>(m.id, {
    at: (a) => xz(a!), size: 1, blocks: false,
    build: () => m.make(W.seen(m.at, 1)),
    alive: (a) => !!a && a.state !== 'removed',
    reuse: (a) => { ctx.services.player?.melee?.fighter(a!)?.release(); post(a!, m, centre); },
    rest: (a) => { ctx.services.player?.melee?.fighter(a!)?.release(); post(a!, { ...m, anim: m.anim === 'guard' ? 'idle' : m.anim }, centre); },
    drop: (a) => { if (a && a.state !== 'removed') a.remove(); },
  });
}

export function fixRing(h: PackHost, id: string, at: XZ, r: number, open: () => boolean, cast: (set: QuestSet) => void) {
  if (!missionAllowed(id) || !missionAllowed('sparring-club:ring')) return () => {};
  return questWorld(h.ctx).fixture({ ...ringSet(at, r), activity: id, open, stage: (set) => { keepRing(set, h, at, r); cast(set); } });
}
