import { bakedDeck } from '../hillclimb/wplan-state.ts';
import { planned } from '../infra/bridges/index.ts';
import type { Bridge } from '../infra/bridges/survey.ts';
import { planOf } from '../infra/build.ts';
import { PATH_Y, isGap, type Street } from '../layout.ts';
import type { Model } from '../model.ts';
import { clamp } from '../util.ts';

interface Faces { quad(a: number[], b: number[], c: number[], d: number[]): void }
interface Edge { inset: number; top: number }

function edgeOf(b: Bridge, d: number): Edge | null {
  switch (b.style) {
    case 'through': return { inset: 0.4, top: clamp(1.75 - b.depth, 0.75, 1.35) };
    case 'slab': return { inset: 0.4, top: 0.91 };
    case 'precast': return { inset: 0.3, top: 1.36 };
    case 'girder': case 'beams': return { inset: 0.15, top: b.over && b.known.banner?.side === d ? 1.6 : 1.41 };
    default: return null;
  }
}

const decks = new WeakMap<Model, Map<Street, Bridge | null>>();
function decksOf(M: Model) {
  let m = decks.get(M);
  if (m) return m;
  decks.set(M, (m = new Map()));
  const plan = planOf(M);
  for (const b of (plan && planned.get(plan)?.all) || []) {
    if (b.cls !== 'rail' || !edgeOf(b, 1)) continue;
    m.set(b.st, b);
    for (const q of b.mates) m.set(q.st, null);
  }
  return m;
}

export function railDeck(M: Model, st: Street, s0: number, s1: number, ground: Faces, walls: Faces) {
  if (st.e.cls !== 'rail' || !st.e.bridge) return false;
  const kept = bakedDeck(M, st, s0, ground, walls);
  if (kept !== undefined) return kept;
  const b = decksOf(M).get(st);
  if (b === undefined) return false;
  if (!b) return true;
  const sides = b.sides.map((sd) => ({ d: sd.d, ...edgeOf(b, sd.d)! })).map((e, i) => ({ ...e, o: e.d * (b.sides[i].out - e.inset) }));
  const P = (s: number, o: number, up = 0) => b.A.P(s, o, b.deck(s) + PATH_Y + up);
  const ss = b.A.stations(s0, Math.min(s1, b.len), 4);
  for (let i = 0; i < ss.length - 1; i++) {
    const a = ss[i], c = ss[i + 1], [l, r] = sides;
    ground.quad(P(a, l.o), P(a, r.o), P(c, r.o), P(c, l.o));
    for (const { d, o, top } of sides) if (!isGap(st, (a + c) / 2, d)) walls.quad(P(a, o, -0.5), P(c, o, -0.5), P(c, o, top - PATH_Y), P(a, o, top - PATH_Y));
  }
  return true;
}
