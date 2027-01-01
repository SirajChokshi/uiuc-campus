import type { Edge, Graph } from '../../graph.ts';
import type { Street } from '../../layout.ts';

const STEP = 4;

const track = (e: Edge) => e.cls === 'rail' && !e.hidden;

const maintenance = (st: Street) => st.e.cls === 'drive' && st.e.rank === 1 && !st.e.hidden && st.e.tags.access === 'no' && (st.s.key === 'dirt' || st.s.key === 'gravel');

export function omitWaysOnTrack(g: Graph, streets: Street[]) {
  for (const st of streets) {
    if (!maintenance(st)) continue;
    const e = st.e, n = Math.max(1, Math.round(e.line.len / STEP));
    let on = 0;
    for (let i = 0; i < n; i++) {
      const [x, z, dx, dz] = e.line.at(((i + 0.5) / n) * e.line.len);
      if (g.near(x, z, e.hw + 0.5, track).some((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.9)) on++;
    }
    if (on > n / 2) e.hidden = true;
  }
}
