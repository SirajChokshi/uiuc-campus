import type { XZ } from '../../../../../core/data.ts';
import type { Facade, V3 } from '../api.ts';
import type { Subject, Surroundings } from '../vantage.ts';

const OWN = 5;

const lerp = (a: V3, b: V3, t: number): V3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

export function walled(env: Surroundings, eye: V3, t: Subject) {
  const L = Math.hypot(t.at.x - eye.x, t.at.z - eye.z), n = Math.max(6, Math.ceil(L));
  for (let i = 1; i < n; i++) {
    const k = i / n, left = (1 - k) * L;
    if (left <= 2.5) break;
    const p = lerp(eye, t.at, k);
    if (env.solid(p.x, p.y, p.z, left < OWN ? t.own : undefined)) return true;
  }
  return false;
}

export function wallFor(p: XZ, walls: readonly Facade[], main?: Facade): Facade | undefined {
  let best = main, low = Infinity;
  for (const f of walls) {
    const dx = p[0] - f.at[0], dz = p[1] - f.at[1], o = dx * f.out[0] + dz * f.out[1];
    const u = Math.max(0, Math.abs(dx * f.along[0] + dz * f.along[1]) - f.width / 2);
    const d = (o < -1 ? 50 - o : Math.max(0, o)) + u;
    if (d < low) { low = d; best = f; }
  }
  return best;
}
