
import type { Building, Polygon } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { GROUP, RAPIER, groups, type Physics, type V3 } from '../../../core/physics.ts';
import type { Doorway } from './walkin-api.ts';
import { landOutside, shutIn, walksOn, type Outside, type Probe } from './walkin-cross-fit.ts';
import { STEP, onLeg, type Leg } from './walkin-fit-way.ts';

export interface Footing {
  floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null;
  free(x: number, y: number, z: number, mask?: number): boolean;
  clearLine?(a: V3, b: V3, mask?: number): boolean;
}

const FLOOR = GROUP.ground | GROUP.static, SOLID = FLOOR | GROUP.prop | GROUP.vehicle;
const SEAM = 0.3, PAST = 0.25, CARRY = 1.2;
const BEFORE = 4;

export function probeOf(body: Footing, ph: Physics | null, b: Building, d: Pick<Doorway, 'at' | 'nx' | 'nz'>, more?: readonly Polygon[]): Probe {
  const floor = (x: number, top: number, z: number, depth: number) => body.floorAt(x, top, z, depth, FLOOR)?.y;
  const free = (x: number, y: number, z: number) => body.free(x, y, z, SOLID);
  const clear = (p: V3, q: V3) => body.clearLine?.(p, q, SOLID) ?? true;
  if (!ph?.world) return { floor, free, clear };
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const wall = (c: RAPIER.Collider) => { const k = ph.tagOf(c)?.kind; return k === 'building' || k === 'landmark'; };
  const walled = (a: V3, e: V3) => {
    const dx = e.x - a.x, dz = e.z - a.z, n = Math.hypot(dx, dz) || 1;
    ray.origin = a; ray.dir = { x: dx / n, y: 0, z: dz / n };
    return !!ph.world.castRay(ray, n, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static), undefined, undefined, wall);
  };
  const polys = more ?? (b.polygon?.[0]?.length ? [b.polygon] : []);
  const shells = { within: (x: number, z: number) => polys.some((q) => inPolygon(q, x, z)), walled };
  return { floor, free, clear, walled, ...(polys.length && { shutIn: (p: V3) => shutIn(d, p, shells) }) };
}

export interface Sill { x: number; y: number; z: number; nx: number; nz: number; width: number }

function faceAt(s: Sill, base: number, ph: Pick<Physics, 'raycast'> | null, body: Footing) {
  if (!ph) return 0;
  const dir = { x: -s.nx, y: 0, z: -s.nz };
  const mouth = { x: s.x + s.nx * 0.5, y: base + 1.2, z: s.z + s.nz * 0.5 };
  if (!ph.raycast(mouth, dir, 0.01, GROUP.static) && ph.raycast(mouth, { x: s.nx, y: 0, z: s.nz }, 1.7, GROUP.static)) {
    const hit = ph.raycast(mouth, dir, 2.3, GROUP.static), t = hit ? 0.5 - hit.dist : 0;
    return t > 0.05 || t < -0.4 ? t : 0;
  }
  for (const from of [1.2, 2.2, BEFORE + 0.5]) {
    const o = { x: s.x + s.nx * from, y: base + 1.2, z: s.z + s.nz * from };
    const hit = ph.raycast(o, dir, from + 1.8, GROUP.static);
    if (!hit) return 0;
    if (hit.dist <= 0.01) continue;
    const t = from - hit.dist;
    if (t > BEFORE) return 0;
    if (t > 1.2) {
      const x = s.x + s.nx * 0.6, z = s.z + s.nz * 0.6, f = body.floorAt(x, base + 1, z, 2.2, FLOOR);
      if (f && body.free(x, f.y, z, SOLID) && hit.tag?.kind !== 'building' && hit.tag?.kind !== 'landmark') return 0;
    }
    return t > 0.05 || t < -0.4 ? t : 0;
  }
  return 0;
}

export function outerLeg(b: Building, s: Sill, body: Footing, ph: Physics | null, ground: (x: number, z: number) => number, given = false, more?: readonly Polygon[], no: (why: string) => null = () => null): Leg | null {
  const g = ground(s.x + s.nx * 1.5, s.z + s.nz * 1.5), base = given ? s.y : Math.max(g, Math.min(s.y, g + 3));
  const t = faceAt(s, base, ph, body), x = s.x + s.nx * t, z = s.z + s.nz * t;
  const at = (r: number, o = 0) => ({ x: x + s.nx * r - s.nz * o, z: z + s.nz * r + s.nx * o });
  const floor = (r: number, top: number, depth: number) => { const p = at(r); return body.floorAt(p.x, top, p.z, depth, FLOOR)?.y; };
  let sill: number | undefined;
  for (const r of [0.35, 0.6, 0.9, 1.3]) if ((sill = floor(r, base + 1, 2.6)) !== undefined) break;
  sill ??= base;
  const frame = { at: { x, y: sill, z }, nx: s.nx, nz: s.nz, width: Math.max(0.9, s.width) } as Doorway;
  const probe = probeOf(body, ph, b, frame, more);

  let got: Outside | null = landOutside(frame, probe, 0, 0.9);
  for (const r of [2.5, 4]) {
    if (got) break;
    const h = floor(r, sill + 1.5, 5);
    if (h === undefined || Math.abs(h - sill) < 0.6) continue;
    got = landOutside({ ...frame, at: { x, y: h, z } }, probe, 0, Math.max(0.9, r - 1.5));
  }
  if (got && probe.walled && got.out > 1.5) {
    const p = at(0.4), q = at(got.out, got.side);
    if ([1, 1.6].every((h) => probe.walled!({ x: p.x, y: sill! + h, z: p.z }, { x: q.x, y: got!.floor + h, z: q.z }))) got = null;
  }
  if (!got) return sideways(frame, probe, b, body, ph, more, no);

  const len = got.out, end = got.floor, lean = Math.abs(got.side) > 0.2 ? 0 : got.side, o = lean ? { x, z } : at(0, got.side);
  const leg: Leg = { x: o.x, y: sill, z: o.z, nx: s.nx, nz: s.nz, len, lean, endY: end, seam: SEAM, land: SEAM + PAST, half: Math.max(0.05, Math.min(0.4, got.half)), keep: 0.6 };
  const n = Math.ceil(len / STEP), heights: number[] = new Array(n + 1).fill(end);
  let y = end, clear = len, prev = onLeg(leg, len);
  for (let k = n; k >= 0; k--) {
    const r = k * STEP;
    if (r >= len) continue;
    const p = onLeg(leg, r), h = probe.floor(p.x, y + 0.6, p.z, 1.3);
    if (h === undefined || Math.abs(h - y) > 0.45 || !probe.clear({ x: prev.x, y: y + 1, z: prev.z }, { x: p.x, y: h + 1, z: p.z }) || (r >= 0.5 && !probe.free(p.x, h + 0.2, p.z))) { heights.fill(y, 0, k + 1); break; }
    heights[k] = y = h; clear = r; prev = p;
  }
  leg.y = heights[0];
  if (heights.some((h) => Math.abs(h - end) > 0.03)) leg.floor = heights;
  leg.seam = Math.min(len - 0.1, Math.max(clear > 0.5 ? clear : SEAM, len - CARRY - PAST));
  leg.land = Math.min(len, leg.seam + PAST);
  if (got.side || !walksOn(frame, probe, onLeg(leg, len))) leg.keep = 0;
  return leg;
}

function sideways(d: Doorway, probe: Probe, b: Building, body: Footing, ph: Physics | null, more: readonly Polygon[] | undefined, no: (why: string) => null): Leg | null {
  let faced = false;
  for (const r of [0.55, 0.75, 1, 1.3]) {
    const x = d.at.x + d.nx * r, z = d.at.z + d.nz * r, y = probe.floor(x, d.at.y + 0.8, z, 1.8);
    if (y === undefined || !probe.free(x, y, z)) continue;
    for (const k of [1, -1]) for (const lean of [0.35, 0.7]) {
      const ux = -d.nz * k + d.nx * lean, uz = d.nx * k + d.nz * lean, n = Math.hypot(ux, uz), nx = ux / n, nz = uz / n;
      const p = { x: x + nx * 0.5, y, z: z + nz * 0.5 }, f = probe.floor(p.x, y + 0.5, p.z, 1.1);
      if (f === undefined || Math.abs(f - y) > 0.4 || !probe.free(p.x, f, p.z) || !probe.clear({ x, y: y + 1, z }, { x: p.x, y: f + 1, z: p.z })) continue;
      p.y = f;
      const frame = { at: { x, y, z }, nx, nz };
      if (probeOf(body, ph, b, frame, more).shutIn?.(p) || !walksOn(frame, probe, p)) continue;
      if ([1, 1.6].some((h) => !probe.clear({ x: p.x, y: f + h, z: p.z }, { x: p.x + nx * 2, y: f + h, z: p.z + nz * 2 }))) { faced = true; continue; }
      let back = 0;
      while (back < 1.5 && probe.free(x - nx * (back + 0.1), y, z - nz * (back + 0.1))) back += 0.1;
      if (back >= 1.5) continue;
      const len = back + 1;
      return { x: x - nx * (back + 0.5), y, z: z - nz * (back + 0.5), nx, nz, len, lean: 0, endY: f, seam: 0.5, land: Math.max(0.75, len - CARRY), half: 0.05, keep: 0, aside: true };
    }
  }
  return no(faced ? 'faces-wall' : 'outside');
}
