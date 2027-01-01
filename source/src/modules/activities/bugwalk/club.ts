import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { definePack, type Pack, type PackHost } from '../packs.ts';
import { kit } from '../plan.ts';
import { canSpar, fixClub, planBout } from './bout.ts';
import { findGround, type Ground } from './ground.ts';
import { BOUTS } from './ladder.ts';

function clutter(ctx: Ctx) {
  return (p: XZ, r: number) => {
    const { nature, world } = ctx.services;
    const out = (nature?.treesNear(p[0], p[1], r) ?? []).map((t) => ({ x: t.x, z: t.z, r: 0.5 + (t.trunk || 0.3) }));
    for (const q of world?.propsNear?.(p[0], p[1], r) ?? []) if (q.kind !== 'crossing') out.push({ x: q.x, z: q.z, r: q.radius || (/statue|fountain|sculpt/.test(q.kind) ? 2.5 : 0.6) });
    return out;
  };
}

export const CLUB = 'sparring-club';
const RUNG = 'sparring.rung';

export const boutAt = (rung: number) => BOUTS[Math.max(0, Math.min(BOUTS.length - 1, Math.floor(rung)))];

export const clubPack: Pack = definePack({
  kinds: { sparring: { color: '#ff7b54', icon: 'bolt', fits: () => false } },
  build({ sites, ctx, existing, big }) {
    if (!big || (peacefulStarts() && ctx && !canSpar(ctx))) return [];
    const taken: XZ[] = [];
    for (const a of existing) {
      if (a.dynamic) continue;
      taken.push(a.at);
      if (a.pack) for (const q of a.plan(a.at, -1, () => 0.5)?.steps ?? []) taken.push(q.at);
    }
    const g = findGround(sites, taken, ctx ? clutter(ctx) : undefined);
    if (!g) return [];
    ground = g;
    const rung = () => Number(ctx?.state.flags[`activities.${RUNG}`]) || 0;
    return [{
      id: CLUB, kind: 'sparring', name: 'Boxing club', description: about(0), at: g.marker, reward: kit.wage(BOUTS[0].seconds, BOUTS[0].rate), meet: true, suggest: 3,
      available: (h: PackHost) => canSpar(h.ctx),
      plan: (_from, n) => n >= 0 && !peacefulStarts() ? null : planBout(g, boutAt(n < 0 ? 0 : rung()), n, (s) => s.eco.set(RUNG, Math.min(BOUTS.length, rung() + 1))),
    }];
  },
  setup(h) {
    const a = h.activities.find((q) => q.id === CLUB);
    if (!a || !peacefulStarts()) return;
    const show = () => { const r = h.eco.num(RUNG), b = boutAt(r); a.description = about(r); a.reward = kit.wage(b.seconds, b.rate); };
    show();
    if (ground) fixClub(h, CLUB, ground, () => boutAt(h.eco.num(RUNG)));
    h.ctx.events.on('activity:end', (e) => { if (e.activity.id === CLUB) show(); });
  },
});

let ground: Ground | null = null;
function about(rung: number) {
  const b = boutAt(rung), n = BOUTS.indexOf(b) + 1;
  return `${ground?.place ? `Outside ${ground.place}. ` : ''}Bout ${n} of ${BOUTS.length}, ${b.name}: ${b.about}`;
}
