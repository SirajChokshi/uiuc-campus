import { basisOf, sameBasis, stampsOf, type Basis } from '../../drive-hitches/same.ts';
import type { Part } from '../../model.ts';
import { tagged } from '../heavy/stock.ts';
import type { Drawn, Stage, Wreck } from '../state.ts';
import { boxesOf } from './heavy.ts';
import { refining, unrefine, type Refined } from './refine.ts';

const NEAR = 60, KEEP = 8, SLICE = 2;

export class Fine {
  src: Part[] | null = null; made: Refined | null = null; l = 0; stale = true; used = 0; tags = 0;
  work: Generator<void, Refined | null> | null = null; next: Refined | null = null;
  basis: Basis | null = null;
}

let stage: Stage | null = null, clock = 0, until = 0;
const live = new Set<Fine>();

function stop(F: Fine) { if (F.next) unrefine(F.next); F.work = F.next = null; }
function free(F: Fine) {
  stop(F);
  if (F.made) { stage?.drop(F.made.parts); unrefine(F.made); }
  F.made = null; F.src = null; F.basis = null; live.delete(F);
}

export const openFine = (s: Stage) => { stage = s; live.clear(); };
export const beginFine = () => { clock++; until = 0; };
export const dropFine = (F: Fine) => free(F);
export function releaseFine(parts: Part[]) { for (const F of live) if (F.src === parts || F.src?.some((p) => parts.some((q) => q.geo.attributes.position === p.geo.attributes.position))) free(F); }

export function tendFine(F: Fine, f: Drawn, hw: number, hl: number) {
  if (!stage || f.l > 1 || (!f.mine && f.dist > NEAR)) return;
  F.used = clock;
  if (F.tags !== tagged.n) { F.tags = tagged.n; if (F.basis && F.basis.stamps !== stampsOf(F.src)) F.stale = true; }
  let boxes: number[] | null = null;
  if (F.stale && F.src === f.parts && F.l === f.l && sameBasis(F.basis, f.parts, (boxes = boxesOf(f.w.data, hw, hl)))) F.stale = false;
  if (F.src !== f.parts || F.l !== f.l || F.stale) {
    if (F.src !== f.parts || F.l !== f.l) free(F); else stop(F);
    if (!live.has(F) && live.size >= KEEP) {
      let old: Fine | null = null;
      for (const o of live) if (!old || o.used < old.used) old = o;
      if (old && old.used >= clock - 1) return;
      if (old) free(old);
    }
    F.src = f.parts; F.l = f.l; F.stale = false; F.tags = tagged.n;
    live.add(F);
    F.next = { parts: [], own: [], lent: [], added: 0 };
    boxes ??= boxesOf(f.w.data, hw, hl);
    F.basis = basisOf(f.parts, boxes);
    F.work = refining(f.parts, boxes, f.l ? 0.36 : 0.28, boxes.length ? 9000 : 0);
  }
  if (!F.work) return;
  const now = performance.now();
  if (!until) until = now + SLICE; else if (now > until) return;
  for (let t = now, most = 0; ;) {
    const r = F.work.next();
    if (r.done) {
      if (F.made) { stage.drop(F.made.parts); unrefine(F.made); }
      F.made = r.value; F.work = F.next = null;
      return;
    }
    const then = t; t = performance.now();
    most = Math.max(most * 0.8, t - then);
    if (t + most >= until) return;
  }
}

export function fineOf(w: Wreck | null | undefined, parts: Part[], l: number): Part[] | null {
  const F: Fine | undefined = w?.own.dents?.fine;
  return F?.made && F.src === parts && F.l === l ? F.made.parts : null;
}

export function drawFine(f: Drawn, other: (f: Drawn) => boolean | undefined) {
  const parts = fineOf(f.w, f.parts, f.l), v = f.w.car;
  if (!parts || !stage || f.d[20] < 2) return false;
  if ((v.flap > 0 || v.leaves?.active) && !v.model?.doorTime) return false;
  if (other(f)) return true;
  stage.put(parts, f.l, f.base, f.d);
  return true;
}
