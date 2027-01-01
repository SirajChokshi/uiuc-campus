import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, lerp } from '../../util.ts';
import { raised, stemOf, uOf } from './furnish.ts';
import { Frame } from './geo.ts';
import { crownOf } from './heavy.ts';
import { trussRise } from './light.ts';
import { isHeavy, type Bridge } from './survey.ts';

const RAISED = 3;
const RAIL = 1.2;
const LIP = 0.15;
const STEP = 10;

const rectOf = (f: Frame, u0: number, u1: number, w0: number, w1: number): XZ[] => [f.xz(u0, w0), f.xz(u1, w0), f.xz(u1, w1), f.xz(u0, w1)];

function riseOf(b: Bridge) {
  if (b.style === 'truss') { const [h, camber] = trussRise(b); return h + camber + 0.1; }
  if (b.cls === 'rail') return b.style === 'through' || b.style === 'slab' ? crownOf(b) : Math.max(crownOf(b), 0.3) + RAIL;
  return Math.max(...b.sides.map((sd) => sd.h + (sd.guard === 'none' ? 0 : RAIL)), b.top);
}

export function masses(b: Bridge, add: (ring: XZ[], lo: number, hi: number) => void) {
  if (b.ramp || !(isHeavy(b) || b.style === 'truss' || b.high >= RAISED)) return;
  const G = -Infinity, rise = riseOf(b);
  const banner = b.over ? b.known.banner : undefined;
  const side = (i: number) => b.sides[i].out + LIP + (banner?.side === b.sides[i].d ? 0.35 : 0);
  const ss = b.A.stations(0, b.len, STEP);
  for (let i = 0; i + 1 < ss.length; i++) {
    const s0 = ss[i], s1 = ss[i + 1], top = Math.max(b.deck(s0), b.deck(s1), b.deck((s0 + s1) / 2));
    add([b.A.xz(s0, -side(0)), b.A.xz(s0, side(1)), b.A.xz(s1, side(1)), b.A.xz(s1, -side(0))], G, top + (banner ? Math.max(rise, 2.05) : rise));
  }
  if (isHeavy(b)) for (const en of b.ends) {
    if (!raised(b, en)) continue;
    const adv = Math.abs(en.s - (en.k ? b.len : 0));
    const [u0, u1] = [uOf(en, -(b.sides[0].out + 0.45)), uOf(en, b.sides[1].out + 0.45)];
    add(rectOf(stemOf(b, en), u0, u1, -adv - 0.5, 0.5), G, b.deck(en.s) + (b.cls === 'rail' ? Math.min(crownOf(b), 0.8) + 0.34 : 0.1));
  }
  for (const w of b.wings) {
    const f = Frame.between(w.a, w.b), n = dist(w.a, w.b), sh = Math.min(1.2, n * 0.25);
    const at = (u: number) => (u <= sh ? w.top0 : lerp(w.top0, w.top1, clamp((u - sh) / (n - sh), 0, 1)));
    const cuts = Math.max(1, Math.round(n / 1.5));
    for (let k = 0; k < cuts; k++) add(rectOf(f, (n * k) / cuts, (n * (k + 1)) / cuts + (k === cuts - 1 ? 0.1 : 0), -w.face * 0.55, w.face * 0.1), G, at((n * k) / cuts) + 0.05);
  }
}
