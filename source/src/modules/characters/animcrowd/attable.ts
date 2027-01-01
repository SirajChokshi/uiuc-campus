import type { Ctx } from '../../../core/types.ts';
import type { Figure, Lively } from '../../interiors/hero-crowd.ts';
import type { HeroSpec } from '../../interiors/hero-spec.ts';
import { seatLift } from '../../interiors/int-interiors/stool-seats.ts';
import { normKind } from '../../interiors/kinds.ts';
import type { NpcOptions } from '../../pedestrians/api.ts';
import type { Anim } from '../api.ts';
import { mixFor } from '../climb/indoor/choose.ts';
import { isIndoor, isSeatActivity, isSeated } from '../climb/indoor/names.ts';
import { SEATED_EDGE, STANDING_EDGE, noteSurface, onSurface } from './ontable.ts';
import { readingOf, surfaceIn } from './tables.ts';

type Person = HeroSpec['people'][number];

export function atTables<L extends Lively>(ctx: Ctx, spec: HeroSpec, lively: L): L {
  const dress = lively.dress.bind(lively), venue = `${spec.layout?.kind ?? ''} ${spec.b?.kind ?? ''} ${spec.layout?.name ?? ''}`.toLowerCase();
  const given = new Map<Person, Anim>();
  let turn = 0;
  const has = (a: Anim) => !!ctx.services.characters?.clipInfo?.(a);

  const instead = (f: Figure): Anim => {
    const was = given.get(f.p);
    if (was) return was;
    const room = f.room?.room, mix = room ? mixFor(normKind(room.kind, spec.layout.kind), room.kind ?? '', room.name ?? '', venue)?.mix.filter((a) => a !== 'sit_talk' && has(a)) : undefined;
    const a: Anim = mix?.length ? mix[turn++ % mix.length] : 'sit';
    given.set(f.p, a);
    return a;
  };

  lively.dress = (f: Figure, o: NpcOptions) => {
    const before = o.anim ?? 'idle';
    dress(f, o);
    const p = f.p, a = o.anim ?? before, r = readingOf(p);
    if (!r) return;
    if (isIndoor(p.anim)) return;
    const seated = isSeated(before);
    if (!onSurface(a) && !(a === 'sit' && before === 'sit')) return;
    const lift = seated ? seatLift(p) || (lively.lift?.(f) ?? 0) : 0;
    const s = seated ? surfaceIn(r, lift, 0.64, 0.88, SEATED_EDGE) : surfaceIn(r, 0, 0.8, 1.06, STANDING_EDGE);
    if (!s) {
      if (onSurface(a)) o.anim = isSeatActivity(a) ? 'sit' : 'idle';
      return;
    }
    if (a === 'sit') o.anim = instead(f);
    if (onSurface(o.anim ?? '')) noteSurface(p.at[0], p.y + lift, p.at[1], s);
  };
  return lively;
}
