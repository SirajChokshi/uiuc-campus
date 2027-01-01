
import type { Grown, Rect } from '../realism/planting-grow.ts';
import { rngFrom } from '../site.ts';

export const STEM_HOST = 'viburnum';
export const HOST_TOP = 1.5, LIFT = 0.4;
export const STEM_MARK = -1;

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function withStems(g: Grown, [u0, v0, u1, v1]: Rect, lod: number): Grown {
  const pos = Array.from(g.pos), nor = Array.from(g.nor), uv = Array.from(g.uv), tint = Array.from(g.tint), look = Array.from(g.look), idx = Array.from(g.idx);
  const sides = [5, 3, 3][lod];
  const limb = (a: V, b: V, r0: number, r1: number) => {
    const d = norm(sub(b, a)), s = norm(cross(d, [0.2, 0.1, 1])), t = cross(d, s), base = pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const c = Math.cos((i / sides) * 6.2832), n = Math.sin((i / sides) * 6.2832), o: V = [s[0] * c + t[0] * n, s[1] * c + t[1] * n, s[2] * c + t[2] * n];
      for (const [p, r, v] of [[a, r0, v1], [b, r1, v0]] as [V, number, number][]) {
        pos.push(p[0] + o[0] * r, p[1] + o[1] * r, p[2] + o[2] * r); nor.push(...o);
        uv.push(u0 + ((u1 - u0) * i) / sides, v); tint.push(0.8, 0.78, 0.8, 0); look.push(STEM_MARK, 0.55 + 0.3 * Math.min(1, p[1] * 2), 0);
      }
      if (i) { const e = base + i * 2; idx.push(e - 2, e, e + 1, e - 2, e + 1, e - 1); }
    }
  };
  const R = rngFrom(4241), n = [6, 5, 4][lod], thick = [1, 1.15, 1.5][lod];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + R() * 0.6, spread = 0.3 + R() * 0.22, rise = LIFT + 0.22 + R() * 0.2, bend = (R() - 0.5) * 0.5, r = (0.024 + R() * 0.008) * thick, fork = R();
    if (i >= n) continue;
    const at = (k: number, y: number, turn = 0): V => [Math.cos(a + turn) * k, y, Math.sin(a + turn) * k];
    const foot = at(0.07, -0.05), knee = at(spread * 0.4, LIFT * 0.55, bend * 0.5), tip = at(spread, rise, bend);
    if (lod === 2) { limb(foot, tip, r, r * 0.6); continue; }
    limb(foot, knee, r, r * 0.8);
    limb(lerp(foot, knee, 0.95), tip, r * 0.8, r * 0.4);
    if (lod === 0) limb(lerp(knee, tip, 0.2), at(spread * 1.15, rise - 0.05, bend + (fork < 0.5 ? -0.9 : 0.9)), r * 0.55, r * 0.3);
  }
  const f = (a: number[]) => Float32Array.from(a);
  return { pos: f(pos), nor: f(nor), uv: f(uv), tint: f(tint), look: f(look), idx: Uint32Array.from(idx) };
}

export function addStems(lods: Grown[]): Grown[] {
  const g = lods[0], q: Rect = [1, 1, 0, 0];
  for (let i = 0; i < g.look.length / 3; i++) if (g.look[i * 3] < 0) {
    const u = g.uv[i * 2], v = g.uv[i * 2 + 1];
    q[0] = Math.min(q[0], u); q[1] = Math.min(q[1], v); q[2] = Math.max(q[2], u); q[3] = Math.max(q[3], v);
  }
  return q[2] > q[0] ? lods.map((l, i) => withStems(l, q, i)) : lods;
}
