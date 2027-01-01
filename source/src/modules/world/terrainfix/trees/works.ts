import type { XZ } from '../../../../core/data.ts';
import type { Tris } from '../../../nature/built.ts';
import { solid, type Solid } from '../../../nature/volumes.ts';
import { planOf } from '../../infra/build.ts';
import { Kit } from '../../infra/kit.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import type { Sink } from '../../infra/types.ts';
import { Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';

const GROUND = /^earthworks\.(cover|fringe)$/, MASS = /^(construction\.(net|sign)|industry\.mesh|bridges\.signs)$/;

const SLENDER = new Set(['power']);

export const worksOf = (M: Model | undefined) => (M ? planOf(M) : null);

export function drawWorks(plan: InfraPlan, wanted: (x: number, z: number, half: number) => boolean, mass: (t: Tris) => void, ground: (t: Tris) => void) {
  const t = plan.M.t, kit = () => new Kit(t).paint('concrete');
  let n = 0;
  for (const jobs of plan.jobs.values()) for (const j of jobs) {
    if (SLENDER.has(j.part) || !wanted(j.x, j.z, j.b ? (j.b.maxX - j.b.minX) / 2 : 80)) continue;
    const own = new Map<string, Kit>(), spare = kit();
    const o: Sink = {
      lod: 0, quality: plan.quality, big: kit(), mid: kit(), flat: kit(), world: { g: new Mesh(t), s: new Mesh(t), lod: 0, took: plan.took }, near: false,
      fine: () => spare, put() {},
      own(name) { let k = own.get(name); if (!k) own.set(name, (k = kit())); return k; },
    };
    try { j.draw(o); } catch { continue; }
    const give = (m: Mesh, to: (t: Tris) => void) => { if (m.idx.length) { to({ pos: m.pos, idx: m.idx }); n++; } };
    give(o.big, mass); give(o.mid, mass); give(o.world.s, mass);
    give(o.world.g, ground);
    for (const [name, k] of own) if (GROUND.test(name)) give(k, ground); else if (MASS.test(name)) give(k, mass);
  }
  return n;
}

export function worksSolids(plan: InfraPlan): Solid[] {
  const out: Solid[] = [];
  for (const b of plan.bodies) {
    if (b.type !== 'box' || b.kind === 'fence' || Math.min(b.w, b.d) < 1 || b.h < 2) continue;
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), at = (u: number, v: number): XZ => [b.x + u * c + v * s, b.z - u * s + v * c];
    const w = b.w / 2, d = b.d / 2;
    out.push(solid([[at(-w, -d), at(w, -d), at(w, d), at(-w, d)]], b.y, b.y + b.h));
  }
  return out;
}
