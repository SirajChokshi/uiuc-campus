
import type { Fixture, FixtureType } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import type { Builder } from '../mesh.ts';
import type { Style } from '../style.ts';
import type { Obstacle } from '../trucks.ts';

interface Host {
  b: Builder; f: Frontage; st: Style; obstacles: Obstacle[]; filled: Set<string>; o: { detail: number; lawn?: (x: number, z: number) => boolean };
  gy(u: number, d: number): number; take(u: number, d: number, r: number): void; block(u: number, v: number, d: number, su: number, sv: number, sd: number): void;
  fx(...t: FixtureType[]): Fixture | undefined; put(fx: Fixture, u: number, v: number, d: number, a?: number): boolean;
  bistro(umbrella: boolean): void; planter(u: number, d: number, tall: boolean): void; board(): void;
}

export const WALK = 0.85;
export const SET: [number, number] = [0.88, 0.4];

const TABLES: [number, number, number][] = [[-2.05, 2.7, 0.06], [2.35, 2.9, Math.PI / 2 - 0.08], [-1.85, 5.3, -0.1]];
const PLANTERS: [number, number][] = [[-3.75, 1.05], [3.0, 1.05]];
const BOARD: [number, number] = [-1.35, 1.15];
const NUDGE: [number, number][] = [[0, 0], [0, 0.4], [0, -0.4], [0.3, 0], [-0.3, 0], [0, 0.8], [0, -0.8]];

export function furnishForecourt(s: Host, dL: number, dR: number): boolean {
  const { f, b, st } = s;
  if ((f.detail as { forecourt?: unknown }).forecourt !== 'dandy-hound' || f.side || !st.patio || Number.isNaN(dL) || s.filled.has('seating')) return false;
  const mid = (dL + dR) / 2, F = b.f, used: [number, number, number, number][] = [];
  const fits = (u: number, d: number, hu: number, hd: number) => {
    if (Math.abs(u - mid) < WALK + hu || u - hu < 0 || u + hu > f.width + 0.2 || d - hd < 0.6 || d + hd > f.clear - 1.2) return false;
    if (used.some(([a, c, p, q]) => Math.abs(a - u) < p + hu + 0.2 && Math.abs(c - d) < q + hd + 0.2)) return false;
    const g = s.gy(u, d);
    for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = u + i * hu, z = d + j * hd;
      if (Math.abs(s.gy(x, z) - g) > 0.15 || s.o.lawn?.(F.x(x, z), F.z(x, z))) return false;
    }
    return !s.obstacles.some((o) => {
      const dx = o.x - F.ox, dz = o.z - F.oz, ou = dx * F.tx + dz * F.tz, od = dx * F.nx + dz * F.nz;
      return Math.hypot(Math.max(Math.abs(ou - u) - hu, 0), Math.max(Math.abs(od - d) - hd, 0)) < o.r * 0.6;
    });
  };
  const spot = ([off, d]: number[], hu: number, hd: number) => {
    const k = NUDGE.find(([i, j]) => fits(mid + off + i, d + j, hu, hd));
    if (!k) return;
    const u = mid + off + k[0], v = d + k[1];
    used.push([u, v, hu, hd]); s.take(u, v, Math.max(hu, hd));
    return [u, v] as const;
  };

  const set = s.fx('patio_set');
  for (const [off, d, a] of TABLES.slice(0, Math.max(2, s.o.detail))) {
    const across = Math.abs(Math.sin(a)) > 0.7, [hu, hd] = across ? [SET[1], SET[0]] : SET, p = spot([off, d], hu, hd);
    if (!p) continue;
    const g = s.gy(...p);
    if (set && s.put(set, p[0], g, p[1], a)) continue;
    b.with(F.sub(p[0], g, p[1], a), () => s.bistro(false));
    s.block(p[0], g + 0.4, p[1], 2 * hu - 0.15, 0.8, 2 * hd - 0.1);
  }
  if (st.planters && !s.filled.has('planter')) for (const q of PLANTERS) { const p = spot(q, 0.35, 0.35); if (p) s.planter(p[0], p[1], false); }
  if (st.board && !s.filled.has('sandwich_board')) { const p = spot(BOARD, 0.32, 0.3); if (p) b.with(F.sub(p[0], s.gy(...p) - 0.04, p[1], 0.25), () => s.board()); }
  for (let d = 0.6; d < 6; d += 0.6) s.take(mid, d, WALK);
  return true;
}
