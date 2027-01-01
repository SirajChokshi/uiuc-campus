
import type { XZ } from '../../core/data.ts';
import { inPolygon } from '../../core/geo.ts';
import type { HeroDoor } from './api.ts';
import type { Soup } from './shape.ts';

const DUG = new Set(['pit', 'well', 'areaway', 'court', 'courtyard', 'stairs', 'stair', 'stairwell', 'steps', 'ramp']);
const BELOW = 1;
const FENCE = 1.2;
const MOST = 400;
const REACH = 0.6;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const vec = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.slice(0, n).every(num);

const area = (r: XZ[]) => Math.abs(r.reduce((a, [x, z], i) => { const [u, w] = r[(i + 1) % r.length]; return a + x * w - u * z; }, 0)) / 2;

export function cutsOf(raw: unknown): XZ[][] {
  const out: XZ[][] = [];
  for (const c of [raw].flat() as Record<string, unknown>[]) {
    if (!c || typeof c !== 'object' || typeof c.kind !== 'string' || !DUG.has(c.kind)) continue;
    const poly = Array.isArray(c.polygon) && Array.isArray(c.polygon[0]?.[0]) ? c.polygon[0] : c.polygon;
    if (Array.isArray(poly) && poly.length >= 3 && poly.every((p) => vec(p, 2))) { out.push(poly.map((p): XZ => [p[0], p[1]])); continue; }
    if (!Array.isArray(c.path) || !(num(c.width) && c.width > 0) || !c.path.every((p) => vec(p, 2))) continue;
    const path = c.path as number[][], h = c.width / 2;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i], l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-3) continue;
      const nx = (-(bz - az) / l) * h, nz = ((bx - ax) / l) * h;
      out.push([[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]]);
    }
  }
  return out.filter((r) => area(r) <= MOST);
}

function edge(r: XZ[], x: number, z: number) {
  let d = Infinity;
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], ex = bx - ax, ez = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return d;
}

export function reachable(doors: HeroDoor[], cuts: XZ[][], grade: (x: number, z: number) => number): HeroDoor[] {
  if (!cuts.length) return doors;
  return doors.filter((d) => d.main || d.at.length < 3 || d.at[1] > grade(d.at[0], d.at[2] as number) - BELOW
    || !cuts.some((r) => inPolygon([r], d.at[0], d.at[2] as number) || edge(r, d.at[0], d.at[2] as number) < REACH));
}

export function fence(s: Soup, cuts: XZ[][], [ox, , oz]: readonly number[], terrain: (x: number, z: number) => number): Soup {
  const n = cuts.reduce((a, r) => a + r.length, 0);
  if (!n) return s;
  const pos = new Float32Array(s.pos.length + n * 6), idx = new Uint32Array(s.idx.length + n * 6);
  pos.set(s.pos); idx.set(s.idx);
  let v = s.pos.length / 3, k = s.idx.length;
  for (const r of cuts) {
    r.forEach(([x, z], i) => {
      const y = terrain(ox + x, oz + z), a = v + i * 2, b = v + ((i + 1) % r.length) * 2;
      pos.set([ox + x, y - 1, oz + z, ox + x, y + FENCE, oz + z], a * 3);
      idx.set([a, b, b + 1, a, b + 1, a + 1], k); k += 6;
    });
    v += r.length * 2;
  }
  return { pos, idx };
}
