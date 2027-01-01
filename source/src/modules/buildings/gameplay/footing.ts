import type { MeshBuf } from '../mesh.ts';
import type { Model } from '../model.ts';
import { lowBalconies } from './balconies.ts';
import { columns } from './columns.ts';
import { jambs } from './jambs.ts';
import { Keep } from './keep.ts';
import { porch } from './porches.ts';

export function footing(b: MeshBuf, m: Model) {
  const keep = new Keep(m);
  for (const o of m.doors ?? []) {
    if (m.detail![o.mass].style.arch === 'canopy') continue;
    if (o.kind === 'porch') porch(b, keep, o);
    else if (o.kind === 'recess') jambs(b, keep, o);
  }
  for (const k of m.columns ?? []) columns(b, keep, k);
  lowBalconies(b, keep);
}
