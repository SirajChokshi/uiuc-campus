import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { local, type Rng, type Roads } from '../../../packs/jobs/roads.ts';
import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import { isCarRoad } from '../../../sites.ts';
import type { Look, Part } from '../api.ts';
import { roadAt, type Branch } from './fork.ts';

export type HazardKind = 'bump' | 'works' | 'squeeze' | 'arch';

export interface Hazard {
  kind: HazardKind;
    s: number;
    at: XZ; yaw: number;
  width: number;
    lo: number; hi: number;
    pass: number;
    line: number;
  look: Look;
}

export const EASY = 9;
export const GAP = 4.2;

const cone = (x: number, z: number): Part => ({ prop: 'cone', at: [x, 0, z], k: 1.35 });

function shape(kind: HazardKind, W: number, side: number): Pick<Hazard, 'lo' | 'hi' | 'pass' | 'look'> | null {
  const e = W / 2;
  if (kind === 'arch') {
    const k = clamp((W + 1.5) / 9.2, 0.8, 1.4);
    return { lo: -e - 2, hi: e + 2, pass: 0, look: [{ prop: 'arch', stretch: [k, 1.05, 1] }] };
  }
  if (kind === 'squeeze') {
    if (W < 7.5) return null;
    const g = 2.5, m = side * Math.min(1.2, e - g - 0.6), lo = m - g, hi = m + g, parts: Part[] = [];
    for (const [edge, dir] of [[lo, -1], [hi, 1]] as const) {
      for (const z of [4, 0, -4]) parts.push(cone(edge, z));
      parts.push(cone(edge + dir * 0.8, 8));
      if (Math.abs(edge + dir * 1.6) < e + 0.3) parts.push(cone(edge + dir * 1.6, 12));
    }
    return { lo, hi, pass: m, look: parts };
  }

  const take = Math.min(e + 0.9, W - GAP - 0.2);
  if (take < 2.4) return null;
  const inner = e - take, mid = e - take / 2, pass = side * Math.max(inner - 2.4, -e + 1.6);
  const lo = side > 0 ? inner : -e - 1.5, hi = side > 0 ? e + 1.5 : -inner;
  if (kind === 'bump') {
    const n = take > 5 ? 2 : 1, w = take / n;
    return { lo, hi, pass, look: Array.from({ length: n }, (_, i): Part => ({ prop: 'rough', at: [side * (inner + w * (i + 0.5)), 0, i * 1.5], stretch: [(w - 0.4) / 3.6, 1, 1.1] })) };
  }
  const n = Math.max(1, Math.round(take / 2.6)), parts: Part[] = [];
  for (let i = 0; i < n; i++) parts.push({ prop: 'prop_barricade', at: [side * (mid + (i - (n - 1) / 2) * (take / n)), 0, 0] });
  for (let i = 0; i < 4; i++) parts.push(cone(side * (inner + 0.2 + i * (take - 0.6) / 3), 3 + i * 3));
  parts.push(cone(side * (inner + 0.2), -4), cone(side * (inner + 0.2), -1.5));
  return { lo, hi, pass, look: parts };
}

export function lay(roads: Roads, b: Branch, kinds: readonly HazardKind[], n: number, rng: Rng): Hazard[] {
  const p = b.path, a = b.gate.s + 25, z = Math.min(b.to - 12, p.length - 40), out: Hazard[] = [];
  if (z <= a) return out;
  const gap = clamp((z - a) / n, 40, 90);
  let side = rng() < 0.5 ? 1 : -1;
  for (let s = a + rng() * 10; s <= z && out.length < n; s += 5) {
    if (kit.bendAt(p, s, 14) > 0.1 || kit.bendAt(p, s - 16, 8) > 0.4) continue;
    const q = p.sample(s), hit = roadAt(roads, q.at, q.dx, q.dz);
    if (!hit || hit.dist > 3 || hit.road.bridge || hit.road.tunnel) continue;
    const at: XZ = [hit.x, hit.z], W = Math.min(hit.road.width, 13);
    if (roads.sites.geo.roadsNear(at[0], at[1], W / 2 + 8, isCarRoad).some((h) => h.road.kind !== 'service' && Math.abs(h.dx * q.dx + h.dz * q.dz) < 0.7)) continue;
    if (!roads.clearOfSorrow(at)) continue;
    const kind = kinds[out.length % kinds.length];
    const own = shape(kind, W, side), sh = own ?? shape('bump', W, side);
    if (!sh) continue;
    const yaw = yawFromDir(q.dx, q.dz), shift = (at[0] - q.at[0]) * Math.cos(yaw) - (at[1] - q.at[1]) * Math.sin(yaw);
    if (roads.sites.blocked(local(at, yaw, 0, sh.pass), 1)) continue;
    out.push({ kind: own ? kind : 'bump', s, at, yaw, width: W, ...sh, line: sh.pass + shift });
    side = -side; s += gap - 5;
  }
  return out;
}

export function frame(h: Hazard, p: XZ) {
  const x = p[0] - h.at[0], z = p[1] - h.at[1], s = Math.sin(h.yaw), c = Math.cos(h.yaw);
  return { fwd: -(x * s + z * c), right: x * c - z * s };
}

export function touches(h: Hazard, right: number, reach = 0.8) {
  if (h.kind === 'arch') return Math.abs(right) < h.width / 2 + 3;
  if (h.kind === 'squeeze') return Math.abs(right) < h.width / 2 + 3 && (right - reach < h.lo || right + reach > h.hi);
  return right + reach > h.lo && right - reach < h.hi;
}

export function harm(kind: HazardKind, speed: number, braced: boolean, level: number, k = 1) {
  const hard = mix(0.9, 1.2, hardness(level)) * k;
  if (kind === 'works') return speed < 3 ? 0 : clamp(0.05 + speed * 0.006, 0.05, 0.14) * hard * (braced ? 0.6 : 1);
  if (speed <= EASY + 0.5) return 0;
  return clamp(0.05 + (speed - EASY) * 0.012, 0.05, 0.15) * hard * (braced ? 0.25 : 1);
}
