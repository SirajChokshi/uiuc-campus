import type { Ctx } from '../../../core/types.ts';
import { canonical, layout, type Decal, type Preset, type Source } from '../catalog.ts';

const IDLE = 0.5;
const GROW = 1.5;

const edge = (d: Decal) => Math.max(d.px[2], d.px[3]);
const source = (d: Decal) => d.sources[0].res * Math.max(d.crop[2], d.crop[3]);

export function favour(all: Decal[], q: Preset, placed: ReadonlySet<string>): [number, number] {
  const on = (d: Decal) => placed.has(d.kind) && !d.explicit;
  const idle = (d: Decal) => !placed.has(d.kind) && !d.explicit && canonical(d.kind) === d.kind;
  const size = layout(all, q);
  if (!all.some(on) || !all.some(idle)) return size;
  const before = all.map((d) => ({ px: d.px, uv: d.uv, edge: edge(d) }));
  let full = false;
  const got = layout(all, q, (want, fill) => {
    if (!(full = fill > 1)) return;
    for (const w of want) {
      if (idle(w.d)) w.long *= IDLE;
      else if (on(w.d)) w.long = Math.max(w.long, Math.min(w.long * GROW, source(w.d)));
    }
  });
  if (full && got[0] * got[1] <= size[0] * size[1] && all.every((d, i) => !on(d) || edge(d) >= before[i].edge)) return got;
  all.forEach((d, i) => { d.px = before[i].px; d.uv = before[i].uv; });
  return size;
}

export const dresses = ({ config, data }: Pick<Ctx, 'config' | 'data'>) => config.params.get('decals') !== 'off' && !config.params.get('skip')?.split(',').includes('world') && !!data?.roads;

export function sharpSource(d: Decal, need: number, usual: Source): Source {
  if (d.crop[2] < 1 || d.crop[3] < 1 || !usual.res || usual.res >= need) return usual;
  return [...d.sources].reverse().find((s) => s.res >= need) ?? d.sources[0];
}
