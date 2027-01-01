import type { Building, Facade as Clad, FacadePanel, XZ } from '../../../../../core/data.ts';
import { inPolygon, yawForward } from '../../../../../core/geo.ts';
import { isPorch, massesOf, type Mass } from '../scout/walls.ts';

const COMPASS: Record<string, XZ> = { N: [0, -1], NE: [0.707, -0.707], E: [1, 0], SE: [0.707, 0.707], S: [0, 1], SW: [-0.707, 0.707], W: [-1, 0], NW: [-0.707, -0.707] };
const ODD = /chimney|smokestack|silo|spire|steeple|cupola|turret|bell|clock|penthouse|stair|canopy|roof/;
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const VIEW = 12;

export function cladOn(m: Mass, out: XZ): Partial<Clad> {
  let best: Partial<Clad> | undefined, top = 0.72;
  for (const [k, s] of Object.entries(m.clad.sides ?? {})) {
    const d = COMPASS[k], t = d ? dot(d, out) : 0;
    if (s && t > top) { top = t; best = s; }
  }
  if (!best) return m.clad;
  const f = { ...m.clad, ...best };
  if (best.windowStyle && best.glazing === undefined) delete f.glazing;
  return f;
}

function share(c: Partial<Clad>, len: number): number {
  const st = c.windowStyle;
  if (st === 'none') return 0;
  if (st === 'curtain') return 0.8;
  if (st === 'ribbon' || st === 'storefront') return 0.5;
  const w = c.windowWidth ? c.windowWidth * (c.widthIsGroup ? 1 : c.groupSize ?? (st === 'paired' ? 2 : 1)) : 1.4;
  const bay = c.bays && len > 0 ? len / c.bays : c.bayWidth ?? (st === 'sparse' ? 8 : 3.6);
  return Math.min(1, w / Math.max(bay, 0.8)) * Math.min(1, (c.windowHeight ?? 1.6) / 3.3);
}

interface Stretch { at: XZ; along: XZ; out: XZ; width: number }
const U = (s: Stretch, p: XZ) => (p[0] - s.at[0]) * s.along[0] + (p[1] - s.at[1]) * s.along[1];
const O = (s: Stretch, p: XZ) => (p[0] - s.at[0]) * s.out[0] + (p[1] - s.at[1]) * s.out[1];
const P = (s: Stretch, u: number, o: number): XZ => [s.at[0] + s.along[0] * u + s.out[0] * o, s.at[1] + s.along[1] * u + s.out[1] * o];

function panelSpan(b: Building, m: Mass, p: FacadePanel, s: Stretch): [number, number] | null {
  if (p.part !== undefined && p.part !== m.part) return null;
  const d = p.yaw !== undefined ? yawForward(p.yaw) : p.side && p.side !== 'all' ? COMPASS[p.side] : undefined;
  if (d && dot(d, s.out) < 0.7) return null;
  if (p.at) {
    if (Math.abs(O(s, p.at)) > 2.5) return null;
    const u = U(s, p.at), h = (p.width ?? s.width) / 2;
    if (!p.span) return [u - h, u + h];
  } else if (!d && p.side !== 'all') return null;
  const us = (p.part !== undefined ? m.poly : b.polygon)[0].map((q) => U(s, q)), lo = Math.min(...us), L = Math.max(...us) - lo;
  if (p.span) return [lo + p.span[0] * L, lo + p.span[1] * L];
  if (p.along !== undefined && p.width) return [lo + p.along * L - p.width / 2, lo + p.along * L + p.width / 2];
  return [lo, lo + L];
}

export function stacked(b: Building, m: Mass, s: Stretch, ms: readonly Mass[] = massesOf(b)): Mass {
  if (ms.length < 2) return m;
  const probes = [-0.4, 0, 0.4].map((k) => P(s, k * s.width, -0.6));
  let cur = m, levels = m.levels ?? Math.max(1, Math.round(m.hi / 3.4));
  for (let i = 0; i < 6; i++) {
    const up = ms.find((q) => q !== cur && Math.abs(q.lo - cur.hi) < 0.6 && q.hi > cur.hi + 2.4 && !isPorch(q) && !ODD.test(q.kind) && probes.every(([x, z]) => inPolygon(q.poly, x, z)));
    if (!up) break;
    levels += up.levels ?? Math.max(1, Math.round((up.hi - up.lo) / 3.4));
    cur = up;
  }
  return cur === m ? m : { ...m, hi: cur.hi, levels, roof: cur.roof };
}

export function glazingOf(b: Building, m: Mass, s: Stretch, from = 0, to = VIEW): number {
  const c = cladOn(m, s.out), H = Math.min(to, m.hi), lo = Math.max(from, m.lo), half = s.width / 2;
  if (H - lo < 0.1) return 0;
  const ground = c.ground?.windowStyle ? m.lo + 3.6 * (c.ground.floors ?? 1) : m.lo;
  const low = ground > m.lo ? share({ ...c, bays: undefined, ...c.ground }, 0) : 0;
  const high = share(c, 0), below = Math.max(0, Math.min(H, ground) - lo);
  let glass = (low * below + high * (H - lo - below)) / (H - lo);
  for (const p of b.panels ?? []) {
    if (!p?.windowStyle) continue;
    const span = panelSpan(b, m, p, s);
    if (!span) continue;
    const cover = Math.min(half, span[1]) - Math.max(-half, span[0]);
    if (cover <= 0) continue;
    const [y0, y1] = p.heights ?? (p.storeys ? [(p.storeys[0] - 1) * 3.4, p.storeys[1] * 3.4] : [m.lo, m.hi]);
    const tall = Math.min(H, y1) - Math.max(lo, y0);
    if (tall <= 0) continue;
    const k = (cover / s.width) * (tall / (H - lo)), was = y1 <= ground + 0.5 ? low : high;
    glass += k * (share(p, span[1] - span[0]) - was);
  }
  return Math.max(0, Math.min(1, glass));
}

export function bareCost(b: Building, m: Mass, s: Stretch, shop: boolean): number {
  const g = glazingOf(b, m, s);
  if (shop) return g < 0.04 ? 8 : 0;
  if (g < 0.04) return 24;
  const c = cladOn(m, s.out), lone = (c.bayWidth ?? 0) >= 10 && g < 0.14;
  return g < 0.08 || lone ? 12 : 0;
}
