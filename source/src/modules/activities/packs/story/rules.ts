import type { XZ } from '../../../../core/data.ts';
import { dist, Path, type CoursePoint } from '../../graph.ts';
import { easing } from '../../play-story/bridge.ts';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const lineTime = (text: string) => clamp(1.3 + text.length / 17, 2.2, 5.5);

export function toPath(pts: readonly XZ[], width = 10): Path {
  const out: CoursePoint[] = [];
  for (const p of pts) if (!out.length || dist(out[out.length - 1].at, p) > 0.5) out.push({ at: [p[0], p[1]], width });
  if (out.length === 1) out.push({ at: [out[0].at[0] + 0.1, out[0].at[1]], width });
  return new Path(out);
}

export interface Turn { s: number;   angle: number }

export function turnsOf(p: Path): Turn[] {
  const out: Turn[] = [];
  const w = 14;
  let best: Turn | null = null;
  for (let s = w; s <= p.length - w; s += 4) {
    const a = p.sample(s - w), b = p.sample(s + w);
    const ang = Math.atan2(a.dz * b.dx - a.dx * b.dz, a.dx * b.dx + a.dz * b.dz);
    if (Math.abs(ang) > 0.75) { if (!best || Math.abs(ang) > Math.abs(best.angle)) best = { s, angle: ang }; }
    else if (best) { out.push(best); best = null; }
  }
  if (best) out.push(best);
  return out;
}

export function worstBend(p: Path, w = 12) {
  let m = 0;
  for (let s = w; s <= p.length - w; s += 6) { const a = p.sample(s - w), b = p.sample(s + w); m = Math.max(m, 1 - (a.dx * b.dx + a.dz * b.dz)); }
  return m;
}

export const hasHairpin = (p: Path) => worstBend(p) > 1.75;

export function routeCost(p: Path, direct: number, ideal: number) {
  const turns = turnsOf(p).length, want = clamp(Math.round(ideal / 300), 1, 3);
  return (Math.abs(p.length - ideal) / ideal) * 3 + Math.abs(turns - want) * 0.6 + Math.max(0, p.length / Math.max(direct, 1) - 1.6) * 2 + (hasHairpin(p) ? 5 : 0);
}

export function smooth(p: Path, shift: (at: XZ, dx: number, dz: number, width: number) => number = () => 0, step = 4, radius = 10): Path {
  const n = Math.max(2, Math.ceil(p.length / step));
  const raw: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const c = p.sample((i / n) * p.length), o = shift(c.at, c.dx, c.dz, c.width);
    raw.push([c.at[0] - c.dz * o, c.at[1] + c.dx * o]);
  }
  const k = Math.round(radius / step);
  let pts = raw;
  for (let pass = 0; pass < 2; pass++) {
    const src = pts;
    pts = src.map((q, i) => {
      const r = Math.min(k, i, n - i);
      if (r <= 0) return q;
      let x = 0, z = 0;
      for (let j = i - r; j <= i + r; j++) { x += src[j][0]; z += src[j][1]; }
      return [x / (2 * r + 1), z / (2 * r + 1)] as XZ;
    });
  }
  return toPath(pts);
}

export function turnHint(turns: readonly Turn[], s: number): string | undefined {
  const t = turns.find((q) => q.s > s - 6);
  if (!t || t.s - s > 130) return undefined;
  return t.s - s < 30 ? (t.angle > 0 ? '← Turn left now' : 'Turn right now →') : t.angle > 0 ? '← Left ahead' : 'Right ahead →';
}

export function driveHint(turn?: string, cue?: string) {
  if (!turn || !cue) return cue || turn;
  return turn.includes('←') ? `← ${cue}` : `${cue} →`;
}

export function leadSpeed(base: number, gap: number, reach = 60) {
  base *= 0.5 + easing() / 2;
  if (gap > reach) return base * clamp(1 - (gap - reach) / 140, 0.35, 1);
  if (gap < 14) return base * 1.2;
  return base;
}

export const keepSync = (v: number, together: boolean, dt: number) => clamp(v + (together ? dt * 0.03 : -dt * 0.06), 0, 1);

export const loseTimer = (t: number, gap: number, dt: number, far: number) => (gap > far ? t + dt * easing() : Math.max(0, t - dt * 2));

export const spill = (force: number) => (force < 2.5 ? 0 : clamp((force - 1.5) * 2.2, 3, 30));

export function segDist(p: XZ, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l, 0, 1) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
}

export function walkLine(a: XZ, b: XZ, clear: (a: XZ, b: XZ) => boolean, route: (a: XZ, b: XZ) => XZ[]): Path {
  if (dist(a, b) < 120 && clear(a, b)) return toPath([a, b], 2);
  const r = route(a, b);
  return toPath(r.length > 1 ? [a, ...r, b] : [a, b], 2);
}

export class Worn {
  private cells = new Set<number>();
  private static key = (x: number, z: number) => (x + 5000) * 10000 + z + 5000;
  constructor(paths: readonly Path[]) {
    for (const p of paths) for (let s = 0; s <= p.length; s += 15) {
      const [x, z] = p.sample(s).at, i = Math.floor(x / 30), j = Math.floor(z / 30);
      this.cells.add(Worn.key(i, j));
    }
  }
  share(paths: readonly Path[]) {
    let n = 0, hit = 0;
    for (const p of paths) for (let s = 0; s < p.length; s += 20, n++) {
      const [x, z] = p.sample(s).at;
      if ([[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]].some(([a, b]) => this.cells.has(Worn.key(Math.floor((x + a) / 30), Math.floor((z + b) / 30))))) hit++;
    }
    return n ? hit / n : 0;
  }
}

export function dropSpots(p: Path, n: number, start: number, keep = 90): number[] {
  const turns = turnsOf(p), end = p.length - keep, span = end - start;
  if (span <= 0) return [];
  const count = Math.max(1, Math.min(n, Math.floor(span / 45))), gap = span / count, out: number[] = [];
  const clear = (s: number) => turns.every((t) => s < t.s - 28 || s > t.s + 22);
  for (let i = 0; i < count; i++) {
    const want = start + gap * (i + 0.3), last = out[out.length - 1] ?? -Infinity;
    for (const o of [0, 10, -10, 20, -20, 30, -30, 40]) {
      const s = want + o;
      if (s >= start && s <= end && s - last > Math.min(50, gap * 0.6) && clear(s)) { out.push(s); break; }
    }
  }
  if (out.length < Math.min(4, count)) return Array.from({ length: count }, (_, i) => start + gap * (i + 0.3));
  return out;
}

export function shedSpeed(base: number, gap: number, hold = 38) {
  return clamp(base + (hold - gap) * 0.25, gap > 110 ? 4 : base * 0.55, base * 1.35);
}

export function hop(t: number, h: number, air = 0.7, lift = 1.6): { y: number; k: number; rest: boolean } {
  if (t < air) { const k = t / air; return { y: h * (1 - k) + 4 * lift * k * (1 - k), k: k * 0.8, rest: false }; }
  const b = (t - air) / 0.4;
  if (b < 1) return { y: 1.6 * b * (1 - b), k: 0.8 + 0.15 * b, rest: false };
  const c = Math.min(1, (t - air - 0.4) / 0.3);
  return { y: 0, k: 0.95 + 0.05 * (1 - (1 - c) ** 2), rest: c >= 1 };
}
