import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../buildings/api.ts';
import type {} from '../../heroes/api.ts';
import type {} from '../../landmarks/api.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import type { Doorway } from './walkin-api.ts';
import { Depths, gather, GLASS, has, median, OUTER, placed, plain, reaches, Soup, worldBox, type Frame, type Region, type Src } from './walkin-sill-probe.ts';

const SKIP = /^(shadow|caster)|decal|grime|glow|neon|halo|signage-signs|building-signs|signage-fixture-prop|foliage|leaves|plant|flower|ivy|glass|glaz|^emissive/i;
const ID = new THREE.Matrix4();
const baked = ((): { fillOutside?(S: Soup, d: Doorway, f: Frame, R: Region): void } | null => { try { return (Object.values(import.meta.glob('./walkin-sill-outer.ts', { eager: true }))[0] as never) ?? null; } catch { return null; } })();
let stand: THREE.MeshBasicMaterial | null = null;

function under(o: THREE.Object3D, box: THREE.Box3, out: Src[]) {
  if (!o.visible || o.userData.walkinSteps) return;
  const solids = o.userData.solids as ((b: THREE.Box3) => THREE.BufferGeometry[]) | undefined;
  if (solids) {
    for (const g of solids(box)) if (g.index?.count) out.push({ mesh: new THREE.Mesh(g, (stand ??= new THREE.MeshBasicMaterial())), kind: OUTER, M: ID });
    return;
  }
  if (plain(o)) {
    const m = o.material as THREE.MeshPhysicalMaterial, A = o.geometry.attributes;
    const body = A.srf?.itemSize === 4 && !!A.color && !!o.geometry.index && !/^shadow/.test(o.name);
    if (body || (!m.transparent && !(m.transmission > 0) && !(m.alphaTest > 0) && !SKIP.test(o.name) && !SKIP.test(m.name))) {
      const M = placed(o);
      if (reaches(o, M, box)) out.push({ mesh: o, kind: OUTER, M });
    }
  }
  for (const c of o.children) under(c, box, out);
}

export function exterior(ctx: Ctx, d: Doorway, box: THREE.Box3): Src[] {
  const out: Src[] = [], S = ctx.services, ids = [d.spec.b.id, ...(fittingOf(d.spec)?.joined ?? [])];
  const models = new Set<THREE.Object3D>();
  for (const h of S.heroes?.list ?? []) if (h.object && (ids.some((i) => S.heroes!.get(i) === h) || (h.spec.inset && ids.includes(h.spec.inset.building)))) models.add(h.object);
  for (const m of models) under(m, box, out);
  const shells = ids.map((i) => S.buildings?.shell?.(i)).filter((q) => !!q);
  for (const c of ctx.scene?.children ?? []) {
    if (!c.visible) continue;
    const n = c.name;
    if (n.startsWith('buildings:')) {
      for (const o of c.children) {
        if (!o.visible || !plain(o)) continue;
        const mine = shells.filter((q) => q.index === o.geometry.index?.array);
        if (!mine.length) continue;
        const M = placed(o);
        for (const q of mine) out.push({ mesh: o, kind: OUTER, M, from: q.start, to: q.end });
      }
    } else if (n.startsWith('signage:') && n !== 'signage:rooms') under(c, box, out);
    else if (n === 'landmarks') { const l = S.landmarks?.get(d.spec.b.id), g = l && c.children.find((o) => o.name === `landmark:${l.key}`); if (g) under(g, box, out); }
  }
  return out;
}

export function* drawnOut(ctx: Ctx, d: Doorway, f: Frame, s: number, a0: number, a1: number, lo: number, hi: number, cell: number): Steps<number[] | null> {
  const R: Region = [s - 0.4, lo, a0, s + 0.4, hi, a1], S = new Soup();
  if (baked?.fillOutside) { try { baked.fillOutside(S, d, f, R); } catch {   } }
  if (!S.n) {
    const list = exterior(ctx, d, worldBox(f, R));
    if (!list.length) return null;
    yield;
    yield* gather(S, list, f, R, (q) => {
      const g = q.mesh.geometry, A = g.attributes.srf, ix = g.index?.array;
      return A?.itemSize === 4 && ix ? (_v, i) => Math.round(A.getX(ix[i])) !== 17 : undefined;
    });
  }
  if (!S.n) return null;
  const D = new Depths(1, 0, 2, s - 0.3, s + 0.3, a0, a1, 0.15, cell).paint(S, 1, lo, hi, (k) => !(k & GLASS), 0.7);
  const out: number[] = [];
  for (let j = 0; j < D.h; j++) {
    const row = Array.from(D.d.subarray(j * D.w, (j + 1) * D.w)).filter(has);
    out.push(row.length * 2 >= D.w ? median(row) : NaN);
  }
  return out;
}
