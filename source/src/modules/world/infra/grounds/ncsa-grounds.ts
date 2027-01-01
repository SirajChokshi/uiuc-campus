import { NCSA_GROUNDS } from '../../ncsa-grounds.ts';
import { inRing } from '../../util.ts';
import type { Kit } from '../kit.ts';
import type { InfraPlan } from '../plan.ts';
import type { Part } from '../types.ts';

const R = 0.15, H = 1;

function bollard(k: Kit, lod: number) {
  k.paint('tinted', 0xa59e92, 1.05, 0.15);
  if (lod) k.lathe(0, 0, 0, [[R, -0.15], [R, H], [0.001, H]], 6);
  else k.lathe(0, 0, 0, [[R, -0.15], [R, H - 0.04], [R - 0.04, H], [0.001, H]], 8);
}

function ncsaGrounds(p: InfraPlan) {
  const { building, site, bollards, gate, height } = NCSA_GROUNDS;
  if (!p.M.patches.some((q) => q.id === `${building}#0`)) return;
  for (const it of p.M.F.items) if (it.inferred && inRing(site, it.x, it.z)) p.take(it, 'drop');

  const kept = p.M.F.items.filter((it) => !it.inferred && inRing(site, it.x, it.z));
  const stood = bollards.filter(([x, z]) => !kept.some((it) => Math.hypot(it.x - x, it.z - z) < 1)).map(([x, z]) => {
    const y = p.ground(x, z);
    p.post(x, y, z, R, H, 'bollard');
    return [x, y, z];
  });
  const [cx, cz] = NCSA_GROUNDS.at;
  p.add(cx, cz, (o) => { for (const [x, y, z] of stood) bollard(o.mid.frame(x, y, z, 0), o.lod || (o.quality === 'low' ? 1 : 0)); });

  for (const [x, z] of gate) {
    const y = p.ground(x, z);
    p.post(x, y, z, 0.1, height + 0.15, 'fence');
    p.add(x, z, (o) => {
      const k = o.mid.frame(x, y, z, 0).paint('painted', 0x1e1f21, 1, 0.1);
      k.box(0, -0.3, 0, 0.16, height + 0.45, 0.16);
      if (!o.lod) k.box(0, height + 0.15, 0, 0.2, 0.04, 0.2, true);
    });
  }
}

export const part: Part = { name: 'grounds', plan: ncsaGrounds };
