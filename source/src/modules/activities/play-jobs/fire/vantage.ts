import type { Building, XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { clamp } from '../../packs/jobs/rules.ts';
import type { V3 } from './api.ts';
import { foliage, type Foliage } from './hard-play-firesweep/crowns.ts';

export interface Rig { x: number; y: number; z: number; yaw: number; w: number; h: number; l: number }
export interface Crown { x: number; z: number; lo: number; hi: number; r: number }
export interface Surroundings { crowns: Crown[];   leaves?: Foliage[];   solid(x: number, y: number, z: number, skip?: Building): boolean; ground(x: number, z: number): number }

export function surroundings(ctx: Ctx, at: XZ, ground: (x: number, z: number) => number): Surroundings {
  const S = ctx.services;
  let crowns: Crown[] = [], leaves: Foliage[] = [];
  try { const trees = S.nature?.treesNear?.(at[0], at[1], 60) ?? []; leaves = trees.map(foliage); crowns = trees.map((t) => ({ x: t.x, z: t.z, lo: t.y + (t.evergreen ? 0.3 : Math.min(2.2, t.height * 0.22)), hi: t.y + t.height + 0.5, r: Math.min(t.radius * 1.15 + 0.5, 11) })); } catch {   }
  return {
    crowns, leaves, ground,
    solid(x, y, z, skip) {
      const b = ctx.geo?.buildingAt?.(x, z);
      if (!b || b.id === skip?.id) return false;
      let top: number | undefined;
      try { top = S.buildings?.roofHeight?.(x, z); } catch { top = undefined; }
      return y < (top ?? ground(x, z) + (b.height ?? 8)) + 1;
    },
  };
}

const lerp = (a: V3, b: V3, t: number): V3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

function inRig(r: Rig, p: V3, pad = 0.3) {
  const dx = p.x - r.x, dz = p.z - r.z, s = Math.sin(r.yaw), c = Math.cos(r.yaw);
  return p.y < r.y + r.h + pad && Math.abs(dx * c - dz * s) < r.w / 2 + pad && Math.abs(-dx * s - dz * c) < r.l / 2 + pad;
}
const inCrown = (k: Crown, p: V3, pad: number) => p.y > k.lo - pad && p.y < k.hi + pad && Math.hypot(p.x - k.x, p.z - k.z) < k.r + pad;

export interface Subject { at: V3; own?: Building; out?: XZ; weight?: number }

function hidden(env: Surroundings, rig: Rig, eye: V3, to: V3, own?: Building) {
  const L = Math.hypot(to.x - eye.x, to.z - eye.z), n = Math.max(6, Math.ceil(L / 1));
  let body = 0, wall = 0, leaves = 0;
  for (let i = 1; i < n; i++) {
    const t = i / n, p = lerp(eye, to, t);
    if (!body && inRig(rig, p, 0.6)) body = 1;
    if (!wall && (1 - t) * L > 2.5 && env.solid(p.x, p.y, p.z, own)) wall = 1;
    if (!leaves && (1 - t) * L > 1 && env.crowns.some((k) => inCrown(k, p, 0))) leaves = 1;
  }
  return body * 5 + wall * 6 + leaves * 5;
}

function facing(list: readonly Subject[], mid: V3, rig: Rig): { n: XZ; wall: boolean } | null {
  const w = list.find((t) => t.out);
  if (w) return { n: w.out!, wall: true };
  let xx = 0, zz = 0, xz = 0;
  for (const { at } of list) { const x = at.x - mid.x, z = at.z - mid.z; xx += x * x; zz += z * z; xz += x * z; }
  const tr = xx + zz, det = Math.hypot(xx - zz, 2 * xz);
  if (list.length < 2 || tr < 4 || det < tr * 0.6) return null;
  const a = 0.5 * Math.atan2(2 * xz, xx - zz);
  let n: XZ = [-Math.sin(a), Math.cos(a)];
  if ((rig.x - mid.x) * n[0] + (rig.z - mid.z) * n[1] < 0) n = [-n[0], -n[1]];
  return { n, wall: false };
}

export function vantage(env: Surroundings, rig: Rig, targets: readonly Subject[], eye: V3): V3 | null {
  if (!targets.length) return null;
  const mid = targets.reduce((m, t) => ({ x: m.x + t.at.x / targets.length, y: m.y + t.at.y / targets.length, z: m.z + t.at.z / targets.length }), { x: 0, y: 0, z: 0 });
  const D = Math.hypot(mid.x - rig.x, mid.z - rig.z) || 1, face = facing(targets, mid, rig);
  const [nx, nz] = face ? face.n : [(rig.x - mid.x) / D, (rig.z - mid.z) / D];
  const spread = Math.max(...targets.map((t) => Math.hypot(t.at.x - mid.x, t.at.z - mid.z)));
  const want = clamp(17 + spread * 1.7, 17, 32), lift = clamp((mid.y - rig.y) * 0.45, 0, 6);
  const total = targets.reduce((s, t) => s + (t.weight ?? 1), 0), fx = -Math.sin(rig.yaw), fz = -Math.cos(rig.yaw);
  const cands: { p: V3; cost: number }[] = [];
  for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) for (const k of [1, 0.75, 1.3, 0.55]) for (const up of [6.5, 9, 4.5, 12]) {
    const c = Math.cos(turn), s = Math.sin(turn), dx = nx * c - nz * s, dz = nx * s + nz * c, far = Math.max(10, want * k);
    const x = mid.x + dx * far, z = mid.z + dz * far, p = { x, y: Math.max(rig.y, env.ground(x, z)) + up + lift, z };
    if (inRig(rig, p, 2)) continue;
    let cost = Math.abs(turn) * (face?.wall ? 5 : face ? 3 : 1) + Math.abs(far - want) * 0.15 + Math.abs(up - 6.5) * 0.3 + Math.hypot(x - eye.x, z - eye.z) * 0.03;
    const ex = rig.x - x, ez = rig.z - z, ahead = -(ex * dx + ez * dz), off = Math.abs(ex * dz - ez * dx);
    if (ahead > 0 && ahead < far && off < rig.l / 2 + ahead * 0.35) {
      cost += 2.5 * (1 - ahead / (far + 6));
      if (Math.abs(fx * dx + fz * dz) > 0.75) cost += 2;
    }
    cands.push({ p, cost });
  }
  cands.sort((a, b) => a.cost - b.cost);
  let best: V3 | null = null, low = Infinity;
  for (const { p, cost: c0 } of cands) {
    if (c0 >= low) break;
    const { x, z } = p;
    if (env.crowns.some((k) => inCrown(k, p, 1.5))) continue;
    if (env.solid(x, p.y, z) || env.solid(x + 1.5, p.y, z) || env.solid(x - 1.5, p.y, z) || env.solid(x, p.y, z + 1.5) || env.solid(x, p.y, z - 1.5)) continue;
    let cost = c0;
    for (const t of targets) { cost += (hidden(env, rig, p, t.at, t.own) * (t.weight ?? 1) * 2) / Math.max(2, total); if (cost >= low) break; }
    if (cost < low) { low = cost; best = p; }
  }
  return best;
}
