import type { Side, Store } from '../../world/storefronts/fuel-store.ts';
import { pt2 } from '../mesh.ts';
import { raiseLettering } from './fuel-lettering.ts';
import type { Pen } from './store-pen.ts';

export function storeLettering(f: Pen, q: Side, st: Store) {
  if (!q.sign?.lettered || f.col) return;
  const { s, w, h, y } = q.sign;
  raiseLettering(f.m, { ...f.e, a: pt2(f.e, 0, q.out), b: pt2(f.e, f.e.len, q.out) }, s, f.y + y + h / 2, w, st.band.color, f.lod);
}
