export type V3 = [number, number, number];

export interface Beam {
  lo: number; hi: number;
  base: number; up: number;
  soft: number; range: number;
  wrap: number;
  weight: number;
}

export const KINDS = ['ceiling', 'downlight', 'spot', 'lamp', 'sconce', 'strip', 'string'] as const;
export type Kind = (typeof KINDS)[number];

export const BEAMS: Record<Kind, Beam> = {
  ceiling: { lo: 0.1, hi: 0.95, base: 0.14, up: 0.2, soft: 0.9, range: 6, wrap: 0.3, weight: 1 },
  downlight: { lo: 0.6, hi: 0.88, base: 0.1, up: 0, soft: 1.6, range: 5, wrap: 0.25, weight: 2.6 },
  spot: { lo: 0.74, hi: 0.94, base: 0.08, up: 0, soft: 2.2, range: 6, wrap: 0.25, weight: 4.5 },
  lamp: { lo: 0.25, hi: 0.75, base: 0.45, up: 0.4, soft: 0.65, range: 4, wrap: 0.25, weight: 3 },
  sconce: { lo: 0.4, hi: 0.75, base: 0.5, up: 0.8, soft: 0.45, range: 3, wrap: 0.3, weight: 1.5 },
  strip: { lo: 0, hi: 0.8, base: 0.25, up: 0, soft: 0.45, range: 2.2, wrap: 0.3, weight: 1.5 },
  string: { lo: -1, hi: 1, base: 1, up: 0, soft: 0.6, range: 2.5, wrap: 0.5, weight: 0.6 },
};

export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface Fixture { p: V3; aim: [number, number]; kind: Kind; power: number }

export const DOWN: [number, number] = [0, 0];

export function shine(f: Fixture, x: number, y: number, z: number, nx: number, ny: number, nz: number) {
  const B = BEAMS[f.kind], R2 = B.range * B.range;
  let dx = f.p[0] - x, dy = f.p[1] - y, dz = f.p[2] - z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= R2) return 0;
  const d = Math.max(Math.sqrt(d2), 1e-3); dx /= d; dy /= d; dz /= d;
  const w = 1 - (d2 / R2) ** 2, ay = -Math.sqrt(Math.max(0, 1 - f.aim[0] ** 2 - f.aim[1] ** 2));
  const c = -(dx * f.aim[0] + dy * ay + dz * f.aim[1]);
  const beam = B.base + (1 - B.base) * smooth(B.lo, B.hi, c) + B.up * smooth(0.3, 0.75, -c);
  const facing = clamp((nx * dx + ny * dy + nz * dz + B.wrap) / (1 + B.wrap), 0, 1);
  return (f.power * w * w * beam * facing) / (d2 / (B.soft * B.soft) + 1);
}

export const GLOW = 7;

interface Blob { o: V3; p: V3; n: V3; a: number; lo: V3; hi: V3;   flat: number; size: V3 }

function blob(o: V3): Blob { return { o, p: [0, 0, 0], n: [0, 0, 0], a: 0, lo: [...o], hi: [...o], flat: 0, size: [0, 0, 0] }; }
function grow(b: Blob, t: ArrayLike<number>, i: number) {
  const a = t[i + 6]; b.a += a;
  for (let k = 0; k < 3; k++) { b.p[k] += t[i + k] * a; b.n[k] += t[i + 3 + k]; b.lo[k] = Math.min(b.lo[k], t[i + k]); b.hi[k] = Math.max(b.hi[k], t[i + k]); }
}
function close(b: Blob) {
  const l = Math.hypot(...b.n);
  b.flat = l / b.a;
  for (let k = 0; k < 3; k++) { b.p[k] /= b.a; b.n[k] /= l || 1; b.size[k] = b.hi[k] - b.lo[k]; }
  return b;
}
const dist = (a: V3, t: ArrayLike<number>, i: number) => Math.hypot(a[0] - t[i], a[1] - t[i + 1], a[2] - t[i + 2]);

export interface Listed { p: V3; power: number; warm: number }

export function assign(lights: Listed[], t: ArrayLike<number>, R = 0.9): number[][] {
  const out: number[][] = lights.map(() => []), cells = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  lights.forEach((l, i) => {
    const [x, y, z] = l.p.map(Math.floor);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const k = key(x + a, y + b, z + c), at = cells.get(k);
      if (at) at.push(i); else cells.set(k, [i]);
    }
  });
  for (let i = 0; i + 6 < t.length; i += GLOW) {
    const near = cells.get(key(Math.floor(t[i]), Math.floor(t[i + 1]), Math.floor(t[i + 2])));
    if (!near) continue;
    let best = -1, bd = R;
    for (const j of near) { const d = dist(lights[j].p, t, i); if (d < bd) { bd = d; best = j; } }
    if (best >= 0) out[best].push(i);
  }
  return out;
}

const MOST_HEADS = 6;

export function fixturesOf(l: Listed, t: ArrayLike<number>, mine: number[], floor: number, clear: number): Fixture[] {
  const one = (kind: Kind, p: V3 = [...l.p], aim: [number, number] = DOWN, share = 1): Fixture => ({ p, aim, kind, power: l.power * BEAMS[kind].weight * share });
  const h = l.p[1] - floor, high = h > Math.min(1.75, clear - 0.6);
  if (!mine.length) return [one(high ? 'ceiling' : 'lamp')];

  const all = blob([t[mine[0]], t[mine[0] + 1], t[mine[0] + 2]]), parts: Blob[] = [], every = Math.ceil(mine.length / 600);
  for (let j = 0; j < mine.length; j++) {
    const i = mine[j];
    grow(all, t, i);
    if (!high || j % every) continue;
    let b = parts.find((q) => dist(q.o, t, i) < 0.16);
    if (!b) { if (parts.length > 40) continue; parts.push((b = blob([t[i], t[i + 1], t[i + 2]]))); }
    grow(b, t, i);
  }
  close(all);
  const across = Math.max(all.size[0], all.size[2]), top = all.hi[1] - floor;

  if (high) {
    const apart = (b: Blob) => !parts.some((q) => q !== b && [0, 1, 2].every((k) => q.lo[k] < b.hi[k] + 0.1 && b.lo[k] < q.hi[k] + 0.1));
    const heads = parts.filter(apart).map(close).filter((b) => b.flat > 0.9 && b.a * every < 0.04 && Math.max(...b.size) < 0.2 && b.n[1] < -0.3);
    if (heads.length && heads.length <= MOST_HEADS && heads.reduce((s, b) => s + b.a, 0) * every > all.a * 0.7)
      return heads.map((b) => (b.n[1] > -0.97 ? one('spot', b.p, [b.n[0], b.n[2]], 1 / heads.length) : one('downlight', b.p, DOWN, 1 / heads.length)));
    if (across > 0.9 && all.a < 0.08) return [one('string')];
  }
  if (h > 1.6 && all.flat > 0.35 && Math.abs(all.n[1]) < 0.5) return [one('sconce', [all.p[0] + all.n[0] * 0.1, all.p[1], all.p[2] + all.n[2] * 0.1])];
  if (high) {
    if (top < clear - 0.5 && all.flat < 0.9 && across < 0.6 && l.warm > 0.5) return [one('lamp', all.p)];
    return [one('ceiling', [all.p[0], Math.max(all.p[1] - 0.12, floor + 1.7), all.p[2]])];
  }
  if (across > 0.7 && h > 1.2) return [one('strip', all.p)];
  return [one('lamp', all.p)];
}

export function washWall(f: Fixture, wall: number, floor: number) {
  const lean = Math.hypot(...f.aim);
  if (f.kind !== 'spot' || lean < 1e-3 || wall > 3) return;
  const now = Math.asin(Math.min(1, lean)), want = Math.atan2(wall, Math.max(0.3, f.p[1] - floor - 1.1));
  const to = Math.sin(clamp(want, now, now + 0.25));
  f.aim = [(f.aim[0] / lean) * to, (f.aim[1] / lean) * to];
}

export function warmth(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0.4;
  const v = parseInt(m[1], 16);
  return clamp(((v >> 16) - (v & 255) - 20) / 100, 0, 1);
}
