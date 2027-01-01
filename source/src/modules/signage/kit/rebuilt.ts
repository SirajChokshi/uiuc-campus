import type { AssetEntry } from '../../../core/assets.ts';
import { boxesOf, type Fixture, type Pin, type Spot } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { mountSize } from './authored.ts';
import { showcase } from './showcase.ts';
import { strs } from './spec.ts';

const GROUP = /^b_[a-z0-9_]+$/;
const groupOf = (business: string) => `b_${business.replace(/[^a-z0-9]+/g, '_')}`;

export function rebuilt(e: AssetEntry | undefined) {
  const g = e?.extra?.showcase;
  return !!e && ((typeof g === 'string' && GROUP.test(g)) || e.id.startsWith('sf_show_b_'));
}

function ownersOf(fx: Fixture): string[] {
  if (fx.oneOff) {
    const ids = fx.placements.map((p) => p.business_id);
    return ids.every((id): id is string => typeof id === 'string' && !!id) ? [...new Set(ids)] : [];
  }
  return fx.scope.buildings.length ? [] : [...new Set(fx.scope.businesses)];
}

function rebuilder(fx: Fixture): string | undefined {
  if (!rebuilt(fx.entry)) return;
  const ids = ownersOf(fx), g = fx.entry.extra?.showcase;
  return ids.find((id) => groupOf(id) === g || fx.id.startsWith(`sf_show_${groupOf(id)}_`)) ?? (ids.length === 1 ? ids[0] : undefined);
}

const retires = (fx: Fixture) => (rebuilt(fx.entry) ? strs(fx.entry.extra?.retires) : []);

export function retired(all: Fixture[]): Set<string> {
  const gone = new Set<string>();
  let byId: Map<string, Fixture> | undefined;
  for (const fx of all) {
    const list = retires(fx), own = list.length ? rebuilder(fx) : undefined;
    if (!own) continue;
    byId ??= new Map(all.map((q) => [q.id, q]));
    for (const id of list) {
      const t = byId.get(id);
      if (!t || t === fx || retires(t).includes(fx.id)) continue;
      const ids = ownersOf(t);
      if (ids.length === 1 && ids[0] === own) gone.add(id);
    }
  }
  return gone;
}

interface Taken { f: Frontage; u0: number; u1: number; y0: number; y1: number; reach: number }

export function takenBy(pins: Map<Frontage, Pin[]>): Taken[] {
  const out: Taken[] = [];
  for (const [f, l] of pins) {
    if ((f.mode !== 'full' && f.mode !== 'office') || f.style.scene === 'garage' || (f.back ?? 0.1) >= 1) continue;
    const p = l.find((q) => q.fx.kit?.type === 'storefront');
    if (!p || !rebuilt(p.fx.entry)) continue;
    const k = p.fx.kit!, c = p.at ? (p.at[0] - f.ox) * f.tx + (p.at[1] - f.oz) * f.tz : f.width / 2;
    const w = k.fit ? f.width : k.w, y = f.y + (p.lift ?? 0);
    out.push({ f, u0: c - w / 2, u1: c + w / 2, y0: y, y1: y + k.h, reach: Math.max(k.faceDepth ?? 0.45, -p.fx.min[2]) });
  }
  return out;
}

const SLACK = 0.08;

const walkable = (fx: Fixture) => !fx.wall && !!fx.entry.collider && boxesOf(fx).some(({ c, s }) => Math.min(s[0], s[2]) >= 1.5 && s[0] * s[2] >= 4 && c[1] + s[1] / 2 <= 1);
const OUT = 1.5;

export function overlaps(taken: Taken[], s: Spot) {
  if (!taken.length || !showcase(s.fx.entry)) return false;
  const fx = s.fx, nx = -Math.sin(s.yaw), nz = -Math.cos(s.yaw);
  const corners = [fx.min[0], fx.max[0]].flatMap((x) => [fx.min[2], fx.max[2]].map((z) => {
    const u = -x * s.scale[0], d = -z * s.scale[2];
    return [s.x + nz * u + nx * d, s.z - nx * u + nz * d];
  }));
  const top = s.y + fx.max[1] * s.scale[1];
  return taken.some(({ f, u0, u1, y0, y1, reach }) => {
    if (Math.min(top, y1) - Math.max(s.y, y0) <= 0) return false;
    const us = corners.map(([x, z]) => (x - f.ox) * f.tx + (z - f.oz) * f.tz), ds = corners.map(([x, z]) => (x - f.ox) * f.nx + (z - f.oz) * f.nz);
    const a = Math.min(...us), b = Math.max(...us), near = Math.min(...ds), far = Math.max(...ds);
    const along = Math.min(b, u1) - Math.max(a, u0) > Math.min(SLACK, (b - a) / 2);
    const mounted = fx.wall && nx * f.nx + nz * f.nz > 0.9 && near > -1 && near < Math.max(reach, 0.6);
    if (!mounted && far > reach + OUT && walkable(fx)) return false;
    return along && (mounted || (near < reach - SLACK && far > 0));
  });
}

export function keepMountSize(fx: Fixture) {
  const x = fx.oneOff ? fx.entry.extra?.storefront as Record<string, unknown> | undefined : undefined, s = x && mountSize(x);
  if (!s) return;
  const [w, h, d] = s;
  fx.min.splice(0, 3, -w / 2, 0, fx.wall ? -d : -d / 2);
  fx.max.splice(0, 3, w / 2, h, fx.wall ? 0 : d / 2);
}

export function detached(all: Fixture[]) {
  const gone = new Map<string, Set<string>>();
  for (const fx of all) {
    const list = rebuilt(fx.entry) ? strs(fx.entry.extra?.detach) : [], own = list.length ? rebuilder(fx) : undefined;
    if (own) for (const id of list) (gone.get(id) ?? gone.set(id, new Set()).get(id)!).add(own);
  }
  return (id: string, business: string | undefined) => !!business && !!gone.get(id)?.has(business);
}

interface Opening { u0: number; u1: number; v0: number; v1: number; yaw?: number }
const BESIDE = 0.3, ABOVE = 0.25;

export function roomsBehind(panes: readonly Opening[], room: number[], floor: number): (g: Opening) => number[] {
  if (!panes.length) return () => room;
  const u0 = Math.min(...panes.map((g) => g.u0)) - BESIDE, u1 = Math.max(...panes.map((g) => g.u1)) + BESIDE;
  const low = Math.min(floor, ...panes.map((g) => g.v0)), usual = room[3] - room[1];
  const storeys: { from: number; box: number[] }[] = [];
  let rest = [...panes].sort((a, b) => a.v0 - b.v0), base = low;
  while (rest.length) {
    const lid = base + usual;
    let reach = rest[0].v1, cut = rest.length;
    for (let i = 1; i < rest.length; i++) {
      if (rest[i].v0 >= lid - 0.1 && reach <= rest[i].v0 + 0.05) { cut = i; break; }
      reach = Math.max(reach, rest[i].v1);
    }
    storeys.push({ from: rest[0].v0, box: [u0, base, u1, Math.max(reach + ABOVE, lid)] });
    rest = rest.slice(cut);
    if (rest.length) base = rest[0].v0 - 0.8;
  }
  return (g) => storeys.findLast((s) => g.v0 >= s.from)!.box;
}
