import type { V3 } from '../../../core/physics.ts';
import type { Prober, Rules, Traversal } from '../moves/parkour.ts';

export const SHIN = [0.4];

export const deepEnough = (kind: string, rise: number, most: number) => (/^bench$/i.test(kind) && rise < 1 ? Math.max(most, 2.1) : most);

const ASIDE = [0.25, -0.25, 0.45, -0.45];

export function aside(prober: Prober, rules: Rules, f: V3, dx: number, dz: number, speed: number, air: boolean): Traversal | null {
  if (!prober.ahead(f, dx, dz, air ? 0.8 : 1.6) || prober.ahead({ x: f.x, y: f.y + 2, z: f.z }, dx, dz, 1.2)) return null;
  for (const s of ASIDE) {
    const g = { x: f.x - dz * s, y: f.y, z: f.z + dx * s };
    const m = prober.plan(g, dx, dz, speed, air, rules);
    if (m?.kind !== 'mantle') continue;
    const x = m.to.x - f.x, z = m.to.z - f.z, L = Math.hypot(x, z), k = L / m.length;
    m.from = { x: f.x, y: f.y, z: f.z };
    m.dx = x / L; m.dz = z / L;
    m.near *= k; m.length = m.far = L;
    return m;
  }
  return null;
}

interface Flier { feet: V3; vel: V3; floorAt(x: number, top: number, z: number, depth: number): { y: number } | null }

const UNDER = 1.1;
const CATCH = 0.75;

export function catchLip(prober: Prober, rules: Rules, b: Flier, from: number, dx: number, dz: number, speed: number): Traversal | null {
  const f = b.feet;
  if (b.vel.y > 1 || from - f.y > 1.0) return null;
  const g = b.floorAt(f.x, f.y + 0.1, f.z, UNDER + 0.4);
  if (g && g.y > from - 0.7) return null;
  const low = { x: f.x, y: f.y - UNDER, z: f.z };
  if (!prober.ahead(low, dx, dz, CATCH) && !prober.ahead({ x: f.x, y: low.y + 0.5, z: f.z }, dx, dz, CATCH)) return null;
  const m = prober.plan(low, dx, dz, Math.max(speed, 2.5), true, { ...rules, reach: 0.15 });
  if (!m || m.kind !== 'mantle' || m.top > from + 0.8 || m.top < f.y - 0.1 || m.top - f.y > 1.2) return null;
  const rise = m.top - f.y;
  m.duration = Math.min(0.6, 0.3 + Math.max(0, rise) * 0.25);
  m.from = { x: f.x, y: f.y, z: f.z };
  m.low = rise < 1;
  m.exit = Math.max(m.exit, Math.min(speed, 6) * 0.8);
  return m;
}
