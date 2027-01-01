import type { Polygon } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { noteCollider } from './walkstair-authored.ts';
import { fittedOf, markFitted } from './beside-plan.ts';
import { deepAt, keepOutMoves, keptOut, landingFault, shared, without } from './walkstair-dips.ts';
import { polyArea } from '../geom.ts';
import { authoredOn, baseOn, keepOut, outOn, refitLid } from './walkstair-lid.ts';
import { markIntruding, markWells, wellsOn } from './walkstair-plan.ts';
import type { WalkStair } from './walkstair-spec.ts';
import { lidRefusal, refuse } from './walkstair-why.ts';

export { keepWalkFloorOut, type KeepOut } from './walkstair-dips.ts';

interface Held { held: Polygon[]; walks: WalkStair[]; owner: (w: WalkStair) => string }
const holds = new WeakMap<InteriorFloor, Held>(), seen = new WeakMap<InteriorFloor, string>();

const hold = (f: InteriorFloor, h: Held) => {
  keepOut(f, keptOut(f, baseOn(f) + f.y, authoredOn(f), h.walks));
  return [...h.held, ...outOn(f)];
};

export function holdWalkFloor(f: InteriorFloor, held: Polygon[], walks: WalkStair[], owner: (w: WalkStair) => string): Polygon[] {
  const h = { held, walks, owner };
  holds.set(f, h);
  seen.set(f, `${authoredOn(f).length}:${keepOutMoves()}`);
  return hold(f, h);
}

export const noteWalkCollider = (spec: HeroSpec, l: { v: ArrayLike<number>; i: ArrayLike<number> } | null | undefined) => !!l && noteCollider(spec, l.v, l.i);

export function holdNow(f: InteriorFloor): { held: Polygon[]; refused: WalkStair[] } | null {
  const h = holds.get(f);
  if (!h) return null;
  const authored = h.walks[0]?.rooms?.() ?? [];
  const key = `${authored.length}:${keepOutMoves()}`;
  if (authored.length === authoredOn(f).length && seen.get(f) === key) return null;
  seen.set(f, key);
  const refused: WalkStair[] = [];
  for (const w of h.walks) {
    const why = landingFault(w, f.level, w.y, deepAt(f.level, w.y, f.height, authored), h.walks);
    if (!why) continue;
    refuse(h.owner(w), w.hop.id, lidRefusal(why));
    refused.push(w);
  }
  h.walks = h.walks.filter((w) => !refused.includes(w));
  refitLid(f, authored, h.walks);
  for (const w of h.walks) markIntruding(f, w, baseOn(f));
  if (refused.length && wellsOn(f).length) {
    const k = (f as InteriorFloor & { walks: { low: Polygon[]; high: Polygon[] } }).walks;
    markWells(f, wellsOn(f).filter((q) => !refused.some((w) => w.hop.id === q.id && h.owner(w) === q.hero)), k.low, k.high);
  }
  const held = hold(f, h), fit = fittedOf(f), out = outOn(f);
  if (fit && out.length) {
    const gone = new Set<string>(), rooms: InteriorFloor['rooms'] = [];
    for (const r of f.rooms) {
      if (!r.polygon?.[0]?.length || !out.some((o) => shared(o, [r.polygon], []) > 0.05)) { rooms.push(r); continue; }
      const left = without(r.polygon, out.map((o) => o[0])).sort((m, n) => polyArea(n) - polyArea(m))[0];
      if (!left || polyArea(left) < 1) gone.add(r.id); else rooms.push({ ...r, polygon: left });
    }
    f.rooms = rooms;
    if (gone.size) f.openings = f.openings.filter((o) => !o.between?.some((id) => gone.has(id)));
    markFitted(f, { ...fit, held: [...fit.held, ...out] });
  }
  return { held, refused };
}
export const dropHold = (f: InteriorFloor) => { holds.delete(f); seen.delete(f); };
