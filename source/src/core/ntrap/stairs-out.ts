import { RAPIER } from '../physics.ts';

interface Ground { height(x: number, z: number): number; grade?(x: number, z: number): number }

const STEP = 0.5;
const UP = 0.45, DOWN = 0.6;
const REACH = 16;
const MOST = 1500;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const memo = new WeakMap<object, Map<number, boolean>>();

function cast(c: RAPIER.Collider, x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number) {
  ray.origin.x = x; ray.origin.y = y; ray.origin.z = z; ray.dir.x = dx; ray.dir.y = dy; ray.dir.z = dz;
  const t = c.castRay(ray, far, true);
  return t < 0 ? Infinity : t;
}

export function climbsOut(geo: Ground, c: RAPIER.Collider, x: number, y: number, z: number, out: (x: number, y: number, z: number) => boolean): boolean {
  if (!geo.grade) return false;
  const floor = geo.height(x, z);
  if (geo.grade(x, z) - floor < 0.3 || Math.abs(y - floor) > 1) return false;
  let known = memo.get(c);
  if (!known) memo.set(c, (known = new Map()));
  const key = (px: number, pz: number) => Math.round(px / STEP) * 100000 + Math.round(pz / STEP);
  const hit = known.get(key(x, z));
  if (hit !== undefined) return hit;

  const todo: [number, number, number][] = [[0, 0, y]], seen = new Set([0]);
  let found = false;
  while (todo.length && !found && seen.size < MOST) {
    let top = 0;
    for (let n = 1; n < todo.length; n++) if (todo[n][2] > todo[top][2]) top = n;
    const [i, j, h] = todo[top];
    todo[top] = todo[todo.length - 1]; todo.pop();
    const px = x + i * STEP, pz = z + j * STEP;
    if ((i || j) && (i + j) % 2 === 0 && out(px, h, pz)) { found = true; break; }
    for (const [a, b] of SIDES) {
      const u = i + a, v = j + b, k = u * 1000 + v;
      if (seen.has(k) || Math.hypot(u, v) * STEP > REACH) continue;
      const nx = x + u * STEP, nz = z + v * STEP, d = cast(c, nx, h + UP, nz, 0, -1, 0, UP + DOWN);
      const g = geo.height(nx, nz), next = d < Infinity ? Math.max(g, h + UP - d) : g;
      if (next - h > UP || h - next > DOWN) continue;
      const base = Math.max(h, next);
      if (cast(c, px, base + 0.5, pz, a, 0, b, STEP) < Infinity || cast(c, px, base + 1.1, pz, a, 0, b, STEP) < Infinity || cast(c, px, base + 1.6, pz, a, 0, b, STEP) < Infinity) continue;
      seen.add(k); todo.push([u, v, next]);
    }
  }
  if (known.size > 20000) known.clear();
  known.set(key(x, z), found);
  if (!found && !todo.length) for (const k of seen) { const u = Math.round(k / 1000), v = k - u * 1000; known.set(key(x + u * STEP, z + v * STEP), false); }
  return found;
}
