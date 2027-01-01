
import type { Edge, Graph } from '../../graph.ts';

const REACH = 10, SAMPLES = 7;

const mapped = (q: Edge) => q.cls === 'walk' && !q.hidden && !q.bridge && q.tags.footway === 'sidewalk';

export function hasMappedWalk(g: Graph, e: Edge, side: number, inside: (x: number, z: number) => boolean) {
  if (e.bridge) return false;
  const need = Math.ceil(SAMPLES * 0.6);
  let hits = 0;
  for (let i = 0; i < SAMPLES; i++) {
    if (hits + SAMPLES - i < need) return false;
    const [x, z, dx, dz] = e.line.at((e.line.len * (i + 0.5)) / SAMPLES), nx = -dz * side, nz = dx * side, c = e.hw + REACH / 2;
    const found = g.near(x + nx * c, z + nz * c, REACH / 2 + 1, mapped).some((h) => {
      const ex = h.x - x, ez = h.z - z, o = ex * nx + ez * nz - e.hw;
      if (o < 0 || o > REACH || Math.abs(ex * dx + ez * dz) > 1.5 || Math.abs(h.dx * dx + h.dz * dz) < 0.85) return false;
      const m = e.hw + o / 2;
      return !inside(x + nx * m, z + nz * m);
    });
    if (found && ++hits >= need) return true;
  }
  return false;
}
