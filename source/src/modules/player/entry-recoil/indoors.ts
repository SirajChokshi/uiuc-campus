import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Ground } from '../melee/footing.ts';

const SOLID = 2 | 8 | 32;
const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };

export function clear(G: Ground, p: V3, dx: number, dz: number, len: number, up: number) {
  a.x = p.x; a.z = p.z; a.y = b.y = p.y + up;
  b.x = p.x + dx * len; b.z = p.z + dz * len;
  if (G.clearLine(a, b, SOLID)) return len;
  let lo = 0, hi = len;
  while (hi - lo > 0.04) {
    const mid = (lo + hi) / 2;
    b.x = p.x + dx * mid; b.z = p.z + dz * mid;
    if (G.clearLine(a, b, SOLID)) lo = mid; else hi = mid;
  }
  return lo;
}

export type Against = 'wall' | 'counter' | 'furniture';
export interface Obstacle {
  kind: Against;
  gap: number;
  top: number;
  nx: number; nz: number;
}

const HARD = /counter|bar[_ -]?(top|counter|front)|backbar|back_bar|reception|cabinet|shelf|shelv|bookcase|locker|vending|fridge|cooler|pillar|column|kiosk|wardrobe|dresser|register|checkout/;
const SOFT = /chair|stool|table|desk|bench|sofa|couch|seat|booth|ottoman|armchair|lounge|bed\b|pool|billiard/;
const LEVELS = [0.4, 0.7, 1.0];

function named(ctx: Ctx | undefined, x: number, y: number, z: number): Against | null {
  const I = ctx?.services?.interiors;
  if (!I) return null;
  let best = 1.2, kind: Against | null = null;
  const look = (at: readonly number[], name: string, size: readonly number[], seat = false) => {
    const d = Math.hypot(at[0] - x, at[1] - z) - Math.max(size[0], size[2]) * 0.4;
    if (d >= best || size[1] < 0.3 || size[1] > 1.6) return;
    const n = name.toLowerCase(), k = HARD.test(n) ? 'counter' : seat || SOFT.test(n) ? 'furniture' : null;
    if (k) { best = d; kind = k; }
  };
  const A = I.authoredSurvey;
  if (A?.inside) for (const i of A.items()) { if (Math.abs(i.y - y) < 1) look(i.at, `${i.kinds} ${i.asset}`, i.size); }
  else for (const i of I.floor?.survey?.items() ?? []) if (i.solid && i.y < 0.8) look(i.at, `${i.kind} ${i.src ?? ''}`, i.size, i.seat);
  return kind;
}

export function obstacle(G: Ground, p: V3, dx: number, dz: number, len: number, ctx?: Ctx): Obstacle | null {
  let gap = len, at = 0;
  const beside = (s: number) => ({ x: p.x - dz * s, y: p.y, z: p.z + dx * s });
  for (const up of LEVELS) { const d = clear(G, p, dx, dz, len, up); if (d < gap - 0.02) { gap = d; at = up; } }
  if (!at) {
    const from = p;
    for (const s of [-0.15, 0.15]) for (const up of LEVELS) {
      if (clear(G, from, -dz * Math.sign(s), dx * Math.sign(s), 0.3, up) < 0.29) continue;
      const q = { x: from.x - dz * s, y: from.y, z: from.z + dx * s }, d = clear(G, q, dx, dz, len, up);
      if (d > 0.1 && d < gap - 0.02) { gap = d; at = up; p = q; }
    }
    if (!at) return null;
  }
  const side = (s: number) => clear(G, beside(s), dx, dz, len + 0.3, at);
  const l = side(-0.2), r = side(0.2);
  let nx = dx, nz = dz;
  if (l < len + 0.29 && r < len + 0.29 && Math.abs(l + r - 2 * gap) < 0.12) {
    const tx = dx * (r - l) - dz * 0.4, tz = dz * (r - l) + dx * 0.4, n = Math.hypot(tx, tz);
    nx = tz / n; nz = -tx / n;
    if (nx * dx + nz * dz < 0) { nx = -nx; nz = -nz; }
  }
  const tall = clear(G, p, dx, dz, gap + 0.35, 1.55) < gap + 0.34;
  if (tall) return { kind: 'wall', gap, top: 2.5, nx, nz };
  const x = p.x + dx * (gap + 0.15), z = p.z + dz * (gap + 0.15);
  const f = G.floorAt?.(x, p.y + 1.6, z, 1.6, SOLID);
  const top = Math.max(at, f ? f.y - p.y : 0);
  let kind = named(ctx, x, p.y, z);
  if (!kind) {
    const runs = (s: number) => clear(G, { x: p.x - nz * s, y: p.y, z: p.z + nx * s }, nx, nz, gap + 0.4, at) < gap + 0.39;
    kind = top > 0.95 && top < 1.3 && runs(1.1) && runs(-1.1) ? 'counter' : 'furniture';
  }
  return { kind, gap, top: Math.min(top, 1.5), nx, nz };
}

export const SPOKES = 12;
export function around(G: Ground, p: V3, len: number) {
  const out = new Float32Array(SPOKES);
  for (let i = 0; i < SPOKES; i++) {
    const t = (i / SPOKES) * Math.PI * 2, dx = Math.cos(t), dz = Math.sin(t);
    out[i] = Math.min(clear(G, p, dx, dz, len, 0.3), clear(G, p, dx, dz, len, 0.65));
  }
  return out;
}

interface Body { position: V3; up: boolean; timid: boolean; state: string; t: number }

export function inTheWay<F extends Body>(f: F, all: readonly F[], dx: number, dz: number, far: number, fall: boolean): F | null {
  for (const o of all) {
    if (o === f || !o.up || o.timid) continue;
    const ox = o.position.x - f.position.x, oz = o.position.z - f.position.z, d = Math.hypot(ox, oz);
    if (d < 0.05 || d > 2.8) continue;
    const along = (ox * dx + oz * dz) / d;
    if (fall ? along > 0.85 && far > d - 0.9 : along > 0.99 && Math.abs(far - Math.max(0.15, d - 0.4)) < 0.03) return o;
  }
  return null;
}
