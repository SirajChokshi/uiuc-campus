import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { Leg as PaceLeg } from '../../ndoor1/course.ts';
import type { Trail } from '../../ndoor1/trail.ts';
import type { Gazetteer, Sight } from '../../packs/explore/gazetteer.ts';
import { along, bearing, gap } from '../../packs/explore/rules.ts';
import type { PackHost } from '../../packs.ts';
import { kit } from '../../plan.ts';
import type { Course } from '../../play-remix/orient/course.ts';
import { HOST, PIP, SVEN } from '../../play-remix/orient/lines.ts';
import { courseFor } from '../../play-remix/orient/rules.ts';
import { troupe, type Part } from './cast.ts';
import { flagPieces, Grounds, sameLayout, type Piece } from './grounds.ts';

const ORIENT = 'explore-compass', HUNT = 'explore-hunt';
export const postPiece = (at: XZ): Piece => ({ kind: 'tripod', at, yaw: at[0], color: 0x6fc3ff });

export function courseGrounds(c: Course) {
  const flags = c.legs.length ? c.legs.flatMap((l) => [l.flag, l.alt, l.decoy].filter((f) => !!f)) : c.flags;
  return new Grounds('orient:course', [...flags.flatMap((f) => flagPieces(f.at)), ...c.legs.flatMap((l) => (l.post ? [postPiece(l.post)] : []))]);
}

type Finish = { at: XZ; pennant: Piece } | null;
export const finishOf = (G: Gazetteer, c: PaceLeg): Finish => sameLayout(c, 'end', () => findFinish(G, c));
function findFinish(G: Gazetteer, c: PaceLeg): Finish {
  const back = bearing(c.zone, c.from);
  for (const k of [50, -50, 80, -80, 110, -110]) {
    const q = along(c.zone, back + k, c.r + 3);
    if (G.free(q, 1) && G.walkable(q, c.at)) return { at: q, pennant: { kind: 'pennant', at: along(q, back + k + 90, 1.2), yaw: k } };
  }
  return null;
}
export function paceGrounds(G: Gazetteer, c: PaceLeg[]) {
  const end = finishOf(G, c[c.length - 1]);
  return new Grounds('orient:course', [...c.flatMap((l) => [...flagPieces(l.at), ...(l.decoy ? flagPieces(l.decoy.at) : [])]), ...(end ? [end.pennant] : [])]);
}

export interface Stand { box: Piece; lid?: Piece }
export function trailStands(G: Gazetteer, t: Trail) {
  const desks = new Map<string, Stand>(), chests = new Map<string, Stand>(), last = t.clues.length - 1;
  t.clues.forEach((c, i) => {
    const from = i ? t.clues[i - 1].g.at : t.start;
    for (const g of c.options) {
      if (i < last) { if (!desks.has(g.key)) desks.set(g.key, { box: { kind: 'lectern', at: g.at, yaw: kit.yawTo(g.at, gap(g.at, g.site.center) > 2 ? g.site.center : from) } }); continue; }
      const side = bearing(from, g.at) + 90;
      const at = desks.has(g.key) ? [0, 180, 45, 135, -45, 225].map((k) => along(g.at, side + k, 1.6)).find((q) => G.free(q, 0.6)) ?? along(g.at, side, 1.6) : g.at;
      const yaw = kit.yawTo(at, from) + Math.PI;
      chests.set(g.key, { box: { kind: 'chest', at, yaw }, lid: { kind: 'lid', at: [at[0] - Math.sin(yaw) * 0.28, at[1] - Math.cos(yaw) * 0.28], yaw, up: 0.44 } });
    }
  });
  const all = [...desks.values(), ...chests.values()];
  return {
    grounds: new Grounds('trail:desks', all.flatMap((s) => (s.lid ? [s.box, s.lid] : [s.box]))),
    of: (g: Sight, i: number) => (i === last ? chests : desks).get(g.key)!,
    desks, chests,
  };
}
export type TrailStands = ReturnType<typeof trailStands>;

export function runnerLook(ctx: Ctx, name: string, l: Appearance & { outfit: 'athlete' | 'student' | 'casual' }, sex?: 'male' | 'female'): Appearance {
  try { return ctx.services.characters?.castFor?.({ name, id: `orient-${name}`, sex, outfit: l.outfit, shirt: l.shirt, backpack: l.backpack }) ?? l; } catch { return l; }
}
export const ODETTE = 'Odette';
export const looks = {
  mikko: (ctx: Ctx) => runnerLook(ctx, HOST, { seed: 7781, outfit: 'athlete' }, 'male'),
  sven: (ctx: Ctx) => runnerLook(ctx, SVEN.name, { seed: 4417, outfit: 'athlete', shirt: '#1f6fd1' }, 'male'),
  pip: (ctx: Ctx) => runnerLook(ctx, PIP.name, { seed: 9120, outfit: 'student', backpack: true }),
  odette: (ctx: Ctx) => runnerLook(ctx, ODETTE, { seed: 3121, outfit: 'casual', backpack: true }, 'female'),
};

export function castOutings(h: PackHost, forced: () => string | null) {
  const mates: Record<string, Part> = {};
  troupe(h, ORIENT, 'orient:course', () => ({ name: HOST, look: looks.mikko(h.ctx) }), () => {
    const m = courseFor(Math.max(h.eco.num(`turn.${ORIENT}`), h.completions(ORIENT)), forced());
    if (m === 'rival') return (mates.rival ??= { name: SVEN.name, look: looks.sven(h.ctx) });
    return m === 'shadow' ? (mates.shadow ??= { name: PIP.name, look: looks.pip(h.ctx) }) : null;
  });
  troupe(h, HUNT, 'trail:desks', () => ({ name: ODETTE, look: looks.odette(h.ctx) }));
}
