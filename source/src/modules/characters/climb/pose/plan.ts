import type * as THREE from 'three/webgpu';
import { LID_UP } from '../../detail/joints.ts';
import { bakedGeo } from './drape/relief.ts';
import { ATTR, LOOSE_STEP } from './folds/layout.ts';
import type { Lane, N } from './lane.ts';
import { isSwung, layoutOf, type Kept } from './store.ts';

export interface Plan {
  key: string;
  kept: readonly Kept[] | null;
  folds: boolean; hands: boolean; loose: boolean;
  lids: boolean;
  baked?: boolean;
  swing?: boolean;
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

function any(a: Attr | undefined, test: (a: Attr, i: number) => boolean) {
  if (!a) return false;
  for (let i = 0; i < a.count; i++) if (test(a, i)) return true;
  return false;
}
const onLid = (a: Attr, i: number) => {
  for (let c = 0; c < 4; c++) {
    const v = c ? a.getComponent(i, c) : a.getX(i) % 256;
    if (v <= 0) return false;
    const j = Math.floor(v / 2);
    if (j === LID_UP || j === LID_UP + 1) return true;
  }
  return false;
};

const plans = new WeakMap<object, Plan>();

export function planOf(g: THREE.BufferGeometry, own: boolean): Plan {
  const had = plans.get(g.attributes);
  if (had) return had;
  const A = g.attributes[ATTR] as Attr | undefined;
  let folds = !own, hands = false, loose = false;
  if (A) for (let i = 0; i < A.count; i++) {
    const w = A.getW(i);
    if (w > 0) folds = true; else if (w < 0) hands = true;
    if (!loose && A.getZ(i) >= LOOSE_STEP - 0.5) loose = true;
  }
  const kept = own ? layoutOf(g) : null, lids = !!g.userData.player && (!own || any(g.attributes.aDetail, onLid));
  const baked = !!kept && bakedGeo(g);
  const swing = own && isSwung(g);
  const p: Plan = { key: kept || hands || loose ? `${kept ? kept.join('+') || 'own' : ''}:${+folds}${+hands}${+loose}${+lids}${baked ? 'b' : ''}${swing ? 's' : ''}` : '', kept, folds, hands, loose, lids, baked };
  if (swing) p.swing = true;
  plans.set(g.attributes, p);
  return p;
}

export function runs(l: Lane<N, N>, p: Plan) {
  if (l.own) return !!p.kept && (l.attrs ?? []).some((a) => p.kept!.includes(a as Kept));
  switch (l.name) {
    case 'folds': return p.folds;
    case 'hands': return p.hands;
    case 'loose': return p.loose;
    default: return true;
  }
}
