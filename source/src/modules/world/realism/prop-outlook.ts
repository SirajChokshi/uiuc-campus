
import type { AssetEntry } from '../../../core/assets.ts';
import { outlook } from '../../../core/outlook.ts';
import { street } from '../../../core/hillclimb/walkin-street.ts';
import { keepNearWindow } from '../blur/props-window.ts';
import { fitView, type Choice, type Rung } from './proprender-plan.ts';

const TRIS = 200000, DRAWS = 30;

interface Level extends Rung { made?: unknown }
interface Model { lone?: boolean; e?: AssetEntry }
const NOTABLE = /landmark|fountain_variant|sculpt|statue|memorial|monument/;
const notable = new WeakMap<object, boolean>();

export function keepsOwnDraw(m: Model) {
  let k = notable.get(m);
  if (k === undefined) {
    const e = m.e;
    k = !!m.lone || !!e && (e.extra?.indoors === true || NOTABLE.test(e.subcategory ?? '') || !!e.tags?.some((t) => /^(art|artwork|sculpture|statue|monument|memorial|landmark|indoor)$/.test(t)));
    notable.set(m, k);
  }
  return k;
}

const own: Choice[] = [];
export function fitInside(picks: (Choice & { o: { p: { stream?: Model } } })[]) {
  if (!outlook.thin || street.props) return false;
  own.length = 0;
  for (const p of picks) {
    const R = p.rungs as readonly Level[], end = R.length - 1, last = R[end];
    if (!keepsOwnDraw(p.o.p.stream!) && last.draws === 0 && last.made) p.at = end;
    else own.push(p);
  }
  keepNearWindow(picks);
  fitView(own, TRIS, DRAWS);
  own.length = 0;
  return true;
}
