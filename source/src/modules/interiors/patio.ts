

import type { Building, Polygon, XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import { vacancyOf, type FreeVolume } from '../../core/vacancy.ts';
import { carve, carving, prisms } from './carve.ts';
import { inPoly, polyArea, rCenter, rd, rw } from './geom.ts';
import { sealedIn } from './hero-open.ts';
import type { HeroRoom, HeroSpec } from './hero-spec.ts';

const LEAST = 4;
const LEAST_ROOFED = 12;
const MOSTLY = 0.5;
const NEAR = 1.5;

export type Declared = 'open' | 'exterior-pending';
export interface Outside { r: HeroRoom; volume: FreeVolume;   area: number;   ring: { x: number; z: number; r: number } }

type Roofed = Pick<Building, 'polygon' | 'kind'>;

const said = (v: unknown) => (Array.isArray(v) ? v.some(Boolean) : typeof v === 'string' ? v.trim() !== '' : !!v);
export function declared(raw: unknown): Map<string, Declared> {
  const allow = (raw as { fit?: { allow?: unknown } } | undefined)?.fit?.allow, kinds = new Map<string, string>();
  if (Array.isArray(allow)) for (const a of allow) {
    if (!a || !['below', 'open', 'exterior-pending'].includes(a.kind) || (a.kind !== 'below' && !said(a.evidence))) continue;
    for (const id of [a.rooms ?? []].flat()) kinds.set(String(id), a.kind);
  }
  const out = new Map<string, Declared>();
  for (const [id, k] of kinds) if (k !== 'below') out.set(id, k as Declared);
  return out;
}

export function outsideOf(spec: HeroSpec, kinds: ReadonlyMap<string, Declared>, ground: (x: number, z: number) => number, near: (x: number, z: number, r: number) => readonly Roofed[]): Outside[] {
  const out: Outside[] = [];
  if (!kinds.size) return out;
  for (const l of spec.levels) {
    if (l.sunken) continue;
    for (const r of l.rooms) {
      const kind = kinds.get(String(r.room.id));
      if (!kind || sealedIn(l, r)) continue;
      const open = kind === 'open';
      const poly = r.room.polygon as Polygon, [cx, cz] = rCenter(r.box), floor = Math.min(r.y, r.spot.y);
      const shells = [spec.b, ...near(cx, cz, Math.hypot(rw(r.box), rd(r.box)) / 2)].filter((b) => b.kind !== 'canopy' && b.polygon?.[0]?.length);
      const st = Math.max(0.5, Math.sqrt((rw(r.box) * rd(r.box)) / 900)), pts: XZ[] = [], hs: number[] = [];
      for (let x = r.box.x0 + st / 2; x < r.box.x1; x += st) for (let z = r.box.z0 + st / 2; z < r.box.z1; z += st) {
        if (!inPoly(poly, x, z) || shells.some((b) => inPoly(b.polygon, x, z))) continue;
        pts.push([x, z]); hs.push(ground(x, z));
      }
      const area = pts.length * st * st;
      if (open ? area < LEAST : area < LEAST_ROOFED || area < MOSTLY * polyArea(poly)) continue;
      hs.sort((a, b) => a - b);
      if (Math.abs(floor - hs[hs.length >> 1]) > NEAR) continue;
      const mx = pts.reduce((s, p) => s + p[0], 0) / pts.length, mz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      out.push({ r, area, volume: { polygon: poly[0], bottom: Math.max(floor - NEAR, Math.min(floor, hs[0])) - 0.4, top: r.y + r.h, open }, ring: { x: mx, z: mz, r: Math.min(20, Math.sqrt(area / Math.PI)) } });
    }
  }
  return out;
}

const found = new WeakMap<HeroSpec, Outside[]>();

export function vacate(ctx: Ctx, spec: HeroSpec, raw: unknown): () => void {
  const geo = ctx.geo;
  let list = found.get(spec);
  if (!list) found.set(spec, (list = outsideOf(spec, declared(raw), (x, z) => geo.height(x, z), (x, z, r) => geo.buildingsNear(x, z, r))));
  if (!list.length) return () => {};
  const volumes = list.map((o) => o.volume), C = carving(volumes.flatMap((q) => prisms([q.polygon], q.bottom, q.top)));
  const offs = [vacancyOf(ctx).hold(volumes, C ? (P, a, b, c) => carve(C, P, a, b, c) : undefined)];
  for (const { ring } of list) { const f = ctx.services.pedestrians?.keepOut?.(ring.x, ring.z, ring.r); if (f) offs.push(f); }
  return () => { for (const f of offs.splice(0)) f(); };
}
