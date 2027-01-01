import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { enlistProp } from '../../play-real/story/index.ts';
import { footOf, lotOf, Patch, spotKey, xz, type Thing } from './ground.ts';

const SIZE: Partial<Record<PropKind, number>> = { acorn: 1.8, crate: 0.8, pennant: 1.8 };

export function unload(st: Stage, venue: XZ, spots: [PropKind, XZ][], yaw: number) {
  const g = new Patch(lotOf(st), { key: 'wake:spoils', area: { at: venue, r: 40 }, layout: spotKey(venue) });
  const car = st.car;
  spots.forEach(([kind, at], i) => {
    const id = `spoil:${kind}`, old = g.set.get<Thing>(id), size = SIZE[kind] ?? 1, lift = footOf(kind, size);
    const t = g.prop(id, kind, at, yaw, { loose: true, size, lift }), o = t.o;
    const enrol = () => { if (!g.ctx.scene || !o.parent) return; g.ctx.services.real?.find(o)?.remove(); if (o.children[0]) o.children[0].castShadow = true; enlistProp(g.ctx, { o }, kind); };
    const from = old === t ? { x: o.position.x, y: o.position.y, z: o.position.z } : car && dist(xz(car), at) < 40 ? { x: car.position.x, y: car.position.y + car.size.y, z: car.position.z } : null;
    const y = g.height(at) + lift;
    if (!from || (old === t && dist(xz(o), at) < 1)) { if (old !== t) enrol(); return; }
    g.ctx.services.real?.find(o)?.remove();
    t.y = y;
    const hop = old === t ? 0.6 : 1.4;
    let a = -i * 0.18;
    o.position.set(from.x, from.y, from.z);
    o.visible = old === t;
    g.animate(t, (dt) => {
      if ((a += dt) < 0) return;
      o.visible = true;
      const k = Math.min(1, a / 0.6);
      o.position.set(from.x + (at[0] - from.x) * k, from.y + (y - from.y) * k + Math.sin(k * Math.PI) * hop, from.z + (at[1] - from.z) * k);
      if (k < 1) return;
      o.rotation.set(0, yaw, 0);
      enrol();
      return false;
    });
  });
}
