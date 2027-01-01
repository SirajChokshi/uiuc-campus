import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import { Pace } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import type { Doorway } from './walkin-api.ts';
import { declaredAt, type Entry } from './walkin-leaf.ts';
import type { Rig } from './walkin-leaf-rig.ts';
import { skinOf } from './walkin-leaf-skin.ts';

export function exteriorsAt(ctx: Ctx, d: Doorway): THREE.Object3D[] {
  const H = ctx.services?.heroes, id = d.spec?.b?.id;
  if (!H?.list || !id) return [];
  const ids = [id, ...(fittingOf(d.spec)?.joined ?? [])], out = new Set<THREE.Object3D>();
  const take = (h: ReturnType<typeof H.get>) => { if (h?.object && !(h.lod > 0)) out.add(h.object); };
  for (const i of ids) take(H.get(i));
  for (const h of H.list) if (h.object && h.spec.inset && ids.includes(h.spec.inset.building)) take(h);
  return [...out];
}

const jobs = new WeakMap<Rig, { of: string; pace: Pace }>();

export function dress(ctx: Ctx, e: Entry, rig: Rig, now = false) {
  if (rig.F.kind !== 'swing') return;
  const roots = exteriorsAt(ctx, e.door);
  if (!roots.length) return;
  const of = roots.map((o) => `${o.id}.${o.children.length}`).join(), had = jobs.get(rig);
  if (had?.of === of) { if (now) had.pace.quicken(); return; }
  if (rig.hung) return;
  const job = { of, pace: new Pace() };
  if (now) job.pace.quicken();
  jobs.set(rig, job);
  rig.skin?.dispose(); rig.skin = null;
  job.pace.run(skinOf(rig.F, roots, declaredAt(e))).then((s) => {
    if (!s) return;
    if (jobs.get(rig) !== job || e.gone || e.rig !== rig) { s.dispose(); return; }
    if (rig.hung) { s.dispose(); jobs.delete(rig); return; }
    const S = ctx.services, id = e.door.spec.b.id, mark = S.heroes?.get(id)?.landmark;
    s.away = () => !!S.buildings?.isHidden?.(id) || (!!mark && !!S.landmarks?.get(mark)?.hidden);
    rig.skin = s;
  }, (err) => console.warn('[walkin] leaf', err));
}
