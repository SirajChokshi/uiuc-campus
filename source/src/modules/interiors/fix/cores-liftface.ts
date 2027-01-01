import type { XZ } from '../../../core/data.ts';
import type { PRoom } from '../plan.ts';

const HALF = 0.08;

type Face = { x: number; z: number; n: XZ };

export function liftFace(r: PRoom, usual: Face | null, need = 1.6): Face | null {
  const d = r.doors[0];
  if (!d) return usual;
  const n: XZ = d.a === r.i ? d.n : [-d.n[0], -d.n[1]], ux = -n[1], uz = n[0];
  if (usual && usual.n[0] * n[0] + usual.n[1] * n[1] < -0.9) return usual;
  const depth = (q: XZ) => (q[0] - d.at[0]) * n[0] + (q[1] - d.at[1]) * n[1], along = (q: XZ) => (q[0] - d.at[0]) * ux + (q[1] - d.at[1]) * uz;
  const runs: { at: number; t0: number; t1: number; off: number }[] = [];
  for (const w of r.walls) {
    const sg = w.left === r.i ? 1 : -1;
    if (-w.dz * sg * n[0] + w.dx * sg * n[1] > -0.98) continue;
    const at = depth(w.a), off = w.left < 0 || w.right < 0 ? 0 : HALF;
    if (at < 0.8) continue;
    const cuts = w.cuts.slice().sort((m, o) => m.t0 - o.t0);
    let t = 0;
    const add = (a: number, b: number) => {
      if (b - a < 0.01) return;
      const u = along([w.a[0] + w.dx * a, w.a[1] + w.dz * a]), v = along([w.a[0] + w.dx * b, w.a[1] + w.dz * b]);
      runs.push({ at, t0: Math.min(u, v), t1: Math.max(u, v), off });
    };
    for (const c of cuts) { add(t, c.t0); t = Math.max(t, c.t1); }
    add(t, w.len);
  }
  runs.sort((m, o) => Math.round(m.at * 10) - Math.round(o.at * 10) || m.t0 - o.t0);
  const joined: typeof runs = [];
  for (const q of runs) {
    const last = joined[joined.length - 1];
    if (last && Math.abs(last.at - q.at) < 0.05 && q.t0 - last.t1 < 0.05) { last.t1 = Math.max(last.t1, q.t1); last.off = Math.max(last.off, q.off); } else joined.push({ ...q });
  }
  const miss = (q: (typeof runs)[number]) => Math.max(0, q.t0 + need / 2, need / 2 - q.t1);
  const best = joined.filter((q) => q.t1 - q.t0 >= need - 0.01).sort((m, o) => miss(m) - miss(o) || m.at - o.at)[0];
  if (!best) return usual;
  const t = Math.min(Math.max(0, best.t0 + need / 2), best.t1 - need / 2), s = best.at - best.off;
  return { x: d.at[0] + n[0] * s + ux * t, z: d.at[1] + n[1] * s + uz * t, n: [-n[0], -n[1]] };
}
