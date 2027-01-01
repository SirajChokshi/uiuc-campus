import type { Doorway } from './walkin-api.ts';
import { stoopAt } from './walkin-dh-merge.ts';
import type { Rise } from './walkin-dh-open.ts';
import { surfaceAt } from './walkin-dh-stoop.ts';
import type { Fitted } from './walkin-portal-fit.ts';
import { SOLID, Soup, type Axes } from './walkin-portal-scan.ts';
import { cleanAt, footOn, reachOut } from './walkin-rest-authored-sill.ts';

export { cleanAt, reachOut };

export function landingAt(d: Pick<Doorway, 'spec' | 'exit'>, f: Axes): Soup | null {
  const s = stoopAt(d.spec.id, d.exit.id);
  if (!s || s.sure === 'surface' || s.nx * f.nx + s.nz * f.nz < 0.95) return null;
  const a = (s.x - f.x) * f.nx + (s.z - f.z) * f.nz, y = surfaceAt(s, 0.2) - f.y, out = new Soup(), w = 6;
  out.add([a - 1, -w, y, a + 2, -w, y, a + 2, w, y], SOLID, 1);
  out.add([a - 1, -w, y, a + 2, w, y, a - 1, w, y], SOLID, 1);
  return out;
}

export function standOn(d: Pick<Doorway, 'spec' | 'exit'>, f: Axes, F: Fitted, out: Soup, R: Rise | null) {
  const was = F.door.y0;
  footOn(F, out, R);
  if (F.door.y0 !== was) return;
  const L = landingAt(d, f);
  if (L) footOn(F, L, R);
}
