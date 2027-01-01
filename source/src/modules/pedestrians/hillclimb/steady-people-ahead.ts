

interface P { x: number; y: number; z: number }
interface Walker { position: P; velocity?: { x: number; z: number } }
interface Focus extends P { vx?: number; vz?: number }

export const LEAD = 0.4;
export const LENS = 0.6;
const SLOW = 1;
const FAST = 15;
const EYES = 0.5;
const SLACK = 0.15, SLACK_T = 0.1;

export function meets(cam: P, f: Focus, a: Walker, was = false) {
  const p = a.position;
  if (cam.y - p.y >= 2.1 || cam.y < p.y - 0.5) return Infinity;
  const dx = f.x - cam.x, dz = f.z - cam.z;
  if (dx * dx + dz * dz < EYES * EYES) return Infinity;
  if ((p.x - f.x) * dx + (p.z - f.z) * dz > 0) return Infinity;
  const vx = (a.velocity?.x ?? 0) - (f.vx ?? 0), vz = (a.velocity?.z ?? 0) - (f.vz ?? 0), s2 = vx * vx + vz * vz;
  if (s2 < SLOW * SLOW || s2 > FAST * FAST) return Infinity;
  const ox = p.x - cam.x, oz = p.z - cam.z, b = ox * vx + oz * vz;
  if (b >= 0) return Infinity;
  const lens = was ? LENS + SLACK : LENS, c = ox * ox + oz * oz - lens * lens;
  if (c <= 0) return 0;
  const disc = b * b - s2 * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / s2;
  return t <= (was ? LEAD + SLACK_T : LEAD) ? t : Infinity;
}
