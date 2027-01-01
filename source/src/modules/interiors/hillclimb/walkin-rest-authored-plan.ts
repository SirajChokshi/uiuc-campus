
import { stoopAt } from './walkin-dh-merge.ts';
import type { Site, Wish } from './walkin-dh-steps-hook.ts';
import { lay, type Ask, type Layout } from './walkin-dh-steps-plan.ts';

const WIDE = new Set(['int_loomis:x0']);

export function restPlan(site: Pick<Site, 'door' | 'wish' | 'frame'> & Partial<Pick<Site, 'ask'>>, base: Layout | null): Layout | undefined {
  const { door, wish, frame: f } = site;
  const F = fillOf(door.spec.id, door.exit.id, wish);
  if (F && site.ask) return fillPlan(F, site.ask) ?? undefined;
  if (!base || wish.outY === undefined || wish.inY === undefined) return undefined;
  if (!WIDE.has(`${door.spec.id}:${door.exit.id}`) || base.side !== 'out' || base.sunk) return undefined;
  const s = stoopAt(door.spec.id, door.exit.id);
  if (!s) return undefined;
  const dx = s.x - f.x, dz = s.z - f.z, mid = dz * f.nx - dx * f.nz, half = Math.min(s.width, 4) / 2;
  if (Math.abs(mid) > 3) return undefined;
  return { ...base, s0: Math.min(base.s0, mid - half), s1: Math.max(base.s1, mid + half) };
}

export interface Fill {
  half: number; landing: number;
  sunk: number;
  rails: { wears: RegExp; box: [number, number, number, number, number, number]; upTo: number };
  at: { x: number; y: number; z: number; nx: number; nz: number };
}

export const FILLS: Record<string, Fill> = {
  'int_gslis:x0': { half: 2, landing: 4.6, sunk: 0.6, rails: { wears: /satin/, box: [-1.5, -0.1, -5.6, 1.5, 1.8, -3.3], upTo: -0.3 }, at: { x: -374.5, y: 4.92, z: -27.4, nx: 0, nz: -1 } },
};

export function fillOf(id: string, exit: string, w: Wish | undefined): Fill | undefined {
  const k = `${id}:${exit}`, F = Object.hasOwn(FILLS, k) ? FILLS[k] : undefined;
  return F && w?.landing === F.landing ? F : undefined;
}

export function fillPlan(F: Fill, ask: Ask): Layout | null {
  const L = lay({ ...ask, side: 'in', landing: F.landing, s0: -F.half, s1: F.half, inRun: F.landing + 2, sweep: 0, ramp: false });
  return L && { ...L, tight: false };
}

export function unrailed<T extends { v: Float32Array; i: Uint32Array }>(F: Fill, soup: T): T {
  const { v, i } = soup, { at, rails: { box: B } } = F, keep = new Uint32Array(i.length);
  const inside = (k: number) => {
    const dx = v[k * 3] - at.x, dz = v[k * 3 + 2] - at.z, y = v[k * 3 + 1] - at.y, a = dx * at.nx + dz * at.nz, s = dz * at.nx - dx * at.nz;
    return s > B[0] && s < B[3] && y > B[1] && y < B[4] && a > B[2] && a < B[5];
  };
  let n = 0;
  for (let t = 0; t + 2 < i.length; t += 3) {
    if (inside(i[t]) && inside(i[t + 1]) && inside(i[t + 2])) continue;
    keep[n++] = i[t]; keep[n++] = i[t + 1]; keep[n++] = i[t + 2];
  }
  return n === i.length ? soup : { ...soup, i: keep.slice(0, n) };
}
