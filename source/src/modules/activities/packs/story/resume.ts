import type { XZ } from '../../../../core/data.ts';
import { noteStory } from '../../free-roam/story.ts';
import type { Step } from '../../plan.ts';
import type { Stop } from './atlas.ts';
import type { Mark } from './pacing.ts';
import type { PropKind } from './props.ts';
import { CAST_KEY, restoreCast, writeCast } from '../../play-story/people.ts';
import type { Char, Stage } from './stage.ts';

export interface Resume {
  at?: XZ;
  car?: Stop;
  walk?: XZ;
  crew: Char[];
  gone?: Char[];
  load?: PropKind;
  setup?(st: Stage): void;
}
export interface Saved { id: string; index: number; total: number; marks: Mark[]; bonus: number; note: string; data: Record<string, unknown> }

const marks = new WeakMap<Step, Resume>();
export function checkpoint(r: Resume, step: Step): Step { marks.set(step, r); return step; }
export const resumeAt = (step: Step | undefined) => (step ? marks.get(step) : undefined);
export const spotOf = (r: Resume): XZ => r.walk ?? r.at ?? r.car!.lane;

export function save(id: string, index: number, total: number, st: Stage): Saved {
  writeCast(st.s.eco);
  const { s } = st;
  const k = { id, index, total, marks: [...st.marks], bonus: s.bonus, note: s.note, data: { saved: s.data.saved } };
  noteStory(k);
  return k;
}

export function restore(st: Stage, r: Resume, k: Saved) {
  const { s } = st;
  for (const m of k.marks) st.rate(m.v, m.w);
  s.bonus = k.bonus; s.note = k.note; s.data.saved = k.data.saved; s.data.resumed = k.index;
  restoreCast(s.ctx?.state?.flags?.[`activities.${CAST_KEY}`] ?? k.data.cast);
  delete k.data.cast;
  writeCast(s.eco);
  for (const w of r.gone ?? []) st.exit(w);
  if (r.car) {
    const v = st.lend(r.car), here = spotOf(r);
    if (v && !r.walk) {
      const o = st.ctx.services.vehicles;
      if (!o.enter(v)) st.after(0.1, () => { if (!st.P.vehicle) o.enter(v); });
      v.indicator = null;
      r.crew.forEach((w) => { st.cast(w, here); st.seat(w); });
      if (r.load) st.load(r.load);
    } else r.crew.forEach((w, i) => { const p = st.cast(w, st.beside(here, i)); p.watch = true; });
  } else r.crew.forEach((w, i) => { const p = st.cast(w, st.beside(spotOf(r), i)); p.watch = true; });
  r.setup?.(st);
}
