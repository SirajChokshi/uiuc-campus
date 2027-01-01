import { CORNERS } from '../api.ts';
import type { Slice, Stage, Wreck } from '../state.ts';
import { Bursts } from './burst.ts';
import { driven, Lamps } from './lamps.ts';

let stage: Stage | null = null, bursts: Bursts | null = null, clock = 0;
const said = new Uint8Array(4);
let thrown = 0;

const broke = (l: Lamps, i: number, s: number) => {
  if (l.w.own.restoring) return;
  bursts?.add(l, i, s);
  if (l.heavy) said[i] = s;
  if (s > 2) stage?.tell(l.w.car, `lamp:${CORNERS[i]}`, 'broken');
  else if (s === 2) stage?.tell(l.w.car, `lamp:${CORNERS[i]}`, 'loose');
};

function of(w: Wreck): Lamps | null {
  if (w.own.lamps) return w.own.lamps;
  if (w.car.trailer || w.car.articulated || w.car.spec.two) return null;
  const l = new Lamps(w);
  l.broke = broke;
  if (l.heavy) l.heavy.broke = (i, s, at, burst) => {
    if (w.own.restoring) return;
    if (burst && 'ch' in at && thrown < 2) { thrown++; bursts?.addAt(l, s, at.x, at.y, at.z, at.ch); }
    if (s > said[i]) { said[i] = s; stage?.tell(w.car, `lamp:${CORNERS[i]}`, s > 2 ? 'broken' : 'loose'); }
  };
  return l;
}

export const slice: Slice = {
  open(s) { stage = s; bursts = new Bursts(s); driven.lamps = null; },
  blow(w, b) {
    const l = of(w);
    if (l?.heavy) { said.fill(0); thrown = 0; }
    if (l) { l.hit(b); l.tick(clock); }
  },
  worn(w, k) {
    const l = of(w);
    if (!l) return;
    if (k < 1) l.mend(k); else l.wear();
    l.tick(clock);
  },
  mend(w) { const l: Lamps | undefined = w.own.lamps; if (l) { bursts?.forget(l); l.drop(); } },
  frame(dt) { clock += dt; driven.lamps = null; bursts?.frame(dt); },
  pack(f) {
    const l = of(f.w);
    if (!l) return;
    l.follow(); l.tick(clock); l.pack();
    if (f.mine) driven.lamps = l;
  },
};
