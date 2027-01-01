
import type { Bounds } from '../../../../core/data.ts';
import { zoneBox, zoneTri, type Zone } from '../../areas.ts';
import type { Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { planOf } from '../../realism/trails-plan.ts';
import { boundsOf, cutterOf, cuttersOf, meets, outside, trim, within, type Cutter, type Tris } from './clip.ts';

export interface Cover { tri: Tris; cutters: Cutter[] }

const cache = new WeakMap<Zone, [Cover | null | undefined, Cover | null | undefined]>();
const cutters = new WeakMap<object, Cutter[]>();

const paved = (z: Zone) => !z.water && !z.front && !z.laid && (z.hard || !!z.patch || z.a.kind === 'pitch');
const aligned = (z: Zone) => z.a.kind === 'plaza' || z.a.kind === 'field' || z.a.kind === 'pitch';
const raised = (z: Zone) => z.hard || z.a.kind === 'pitch';

function alike(a: Zone, b: Zone) {
  if (a.s.layer !== b.s.layer || a.s.tint !== b.s.tint || aligned(a) !== aligned(b)) return false;
  if (!aligned(a)) return true;
  const p = zoneBox(a), q = zoneBox(b);
  return Math.abs(p.ux - q.ux) < 1e-6 && Math.abs(p.uz - q.uz) < 1e-6;
}

function cuttersFor(key: object, make: () => Cutter[]) {
  let c = cutters.get(key);
  if (!c) cutters.set(key, (c = make()));
  return c;
}

function find(M: Model, z: Zone, far: boolean): Cover | null {
  const plan = far ? undefined : planOf(M), b: Bounds = z.b;
  const near = M.zones.grid.box(b.minX, b.minZ, b.maxX, b.maxZ);
  const list: Cutter[] = [];
  for (const u of near) {
    if (u === z || u.pri <= z.pri || !paved(u) || !meets(u.b, b)) continue;
    const f = plan?.byZone.get(u);
    if (f) {
      if (f.under || f.bank) continue;
    } else if ((far && u.size < 400) || alike(z, u) || (raised(z) && !raised(u))) continue;
    for (const c of cuttersFor(u, () => cuttersOf(zoneTri(u)))) if (meets(c.b, b)) list.push(c);
  }
  if (plan) for (const k of plan.banks) {
    if (!k.fields.some((f) => f.z.pri > z.pri)) continue;
    for (const c of cuttersFor(k, () => [cutterOf(k.ring)])) if (meets(c.b, b)) list.push(c);
  }
  if (!list.length) return null;
  const base = zoneTri(z), tris: number[][][] = [];
  for (let i = 0; i < base.idx.length; i += 3) tris.push([base.pts[base.idx[i]], base.pts[base.idx[i + 1]], base.pts[base.idx[i + 2]]]);
  const boxes = tris.map(boundsOf), hit = list.filter((c) => tris.some((q, i) => meets(boxes[i], c.b) && within(q, c).length > 0));
  if (!hit.length) return null;
  const { t, cut } = trim(base, hit);
  return cut < 0.01 ? null : { tri: t, cutters: hit };
}

export function coverOf(M: Model, z: Zone, lod: number): Cover | null {
  if (!paved(z)) return null;
  const far = lod >= 2, k = far ? 1 : 0;
  let c = cache.get(z);
  if (!c) cache.set(z, (c = [undefined, undefined]));
  return (c[k] === undefined ? (c[k] = find(M, z, far)) : c[k])!;
}

export function underCover(g: Mesh, cover: Cover, draw: () => void) {
  const drape = g.drape, own = Object.hasOwn(g, 'drape');
  g.drape = (poly) => {
    const parts = poly.length < 3 ? null : outside(poly, cover.cutters);
    if (!parts) return drape.call(g, poly);
    for (const q of parts) drape.call(g, q);
  };
  try { draw(); } finally { if (own) g.drape = drape; else delete (g as Partial<Mesh>).drape; }
}
