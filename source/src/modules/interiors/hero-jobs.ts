import { flattenShade, type ShadeJob, type ShadeOut } from './hero-flatten.ts';
import { measureLight, type LightJob, type LightOut } from './hero-measure.ts';

export type Ask = { id: number } & ({ light: LightJob; shade?: undefined } | { shade: ShadeJob; light?: undefined });
export interface Reply { id: number; out?: LightOut | ShadeOut; err?: string }

export function answer(q: Ask): [Reply, ArrayBufferLike[]] {
  const { id } = q;
  try {
    if (q.shade) {
      const out = flattenShade(q.shade);
      return [{ id, out }, [...out.covers.map((c) => c[1].buffer), ...out.sets.flatMap((s) => [s.pos.buffer, s.idx.buffer, ...(s.runs ? [s.runs.level.buffer, s.runs.start.buffer, s.runs.box.buffer] : [])])]];
    }
    const out = measureLight(q.light);
    const of = (f: LightOut['floors'][number]) => [f.lamps.buffer, f.day.buffer, f.flow.buffer, f.room.buffer];
    return [{ id, out }, [...new Set([...out.floors.flatMap(of), ...(out.gathered ?? []).flatMap((g) => [g.sumL.buffer, g.sumD.buffer, ...of(g.alone)])])]];
  } catch (err) { return [{ id, err: String(err) }, []]; }
}
