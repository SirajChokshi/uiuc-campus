import { Kit } from '../infra/kit.ts';
import { Mesh } from '../mesh.ts';
import type { Creek } from './build.ts';

export interface Cost { near: number; mid: number; cast: number; far: number; plants: number }

const K = (near: number, mid: number, cast: number, far: number, plants: number): Cost => ({ near: near * 1000, mid: mid * 1000, cast: Math.round(cast * 1000), far: Math.round(far * 1000), plants });
export const BUDGET: Record<string, Cost> = {
  'nc-wright': K(35, 8, 4, 1, 150), 'nc-arch': K(50, 12, 6, 1.5, 150), 'nc-west': K(50, 10, 5, 1.2, 150), 'nc-mid': K(35, 7, 3.5, 0.9, 120),
  'nc-hall': K(60, 12, 6, 1.5, 200), 'nc-east': K(60, 12, 6, 1.5, 200), 'nc-mseb': K(35, 8, 4, 1, 150),
};
export const budgetOf = (key: string): Cost => BUDGET[key] ?? K(key.startsWith('nc-') ? 60 : 40, 8, 8, 1.5, Infinity);

export function costOf(c: Creek): Cost {
  const t = c.M.t, protos = new Map<string, number>();
  const proto = (id: string) => {
    let n = protos.get(id);
    if (n === undefined) { const k = new Kit(t); c.protos.get(id)?.build(k); protos.set(id, (n = k.idx.length / 3)); }
    return n;
  };
  const count = (lod: number) => {
    const near = lod === 0 && c.quality !== 'low';
    let copies = 0, castCopies = 0;
    const kit = () => new Kit(t), o = { lod, quality: c.quality, big: kit(), mid: kit(), flat: kit(), world: { g: new Mesh(t), s: new Mesh(t), lod }, near, fine: () => fine, own: () => o.mid,
      put: (id: string) => { if (lod) return; const n = proto(id); copies += n; if (c.protos.get(id)?.shadow) castCopies += n; } };
    const fine = kit(), sum = (...l: Mesh[]) => l.reduce((n, m) => n + m.idx.length / 3, 0);
    for (const d of c.base) d(o);
    for (const j of c.jobs) j.draw(o);
    const cast = sum(o.big, o.mid) + castCopies;
    const all = sum(o.big, o.mid, o.flat, o.world.g, o.world.s) + copies;
    return { all, full: all + (near ? sum(fine) : 0), cast };
  };
  const mid = count(0);
  return { near: mid.full, mid: mid.all, cast: mid.cast, far: count(1).all, plants: c.plants };
}
