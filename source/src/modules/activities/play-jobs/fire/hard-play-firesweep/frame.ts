import type { XZ } from '../../../../../core/data.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { V3 } from '../api.ts';
import type { Crown, Rig, Subject, Surroundings } from '../vantage.ts';
import { depth, veiled, type Foliage } from './crowns.ts';
import { walled } from './view.ts';

export interface Mark extends Subject { must?: boolean }
export interface Framing { from: V3; at: V3; fov: number;   clear: boolean }
export interface Screen { aspect: number; left: number; right: number; low: number; high: number }

export const WIDE: Screen = { aspect: 16 / 9, left: -0.36, right: 0.82, low: -0.62, high: 0.55 };

export function screenOf(aspect: number | undefined, ui?: ParentNode): Screen {
  const a = aspect && aspect > 0.3 ? aspect : WIDE.aspect;
  let left = a < 1.2 ? -0.8 : WIDE.left;
  try {
    const box = ui?.querySelector?.('.jobs-panel')?.getBoundingClientRect(), w = typeof innerWidth === 'number' ? innerWidth : 0;
    if (box && w > 0 && box.width > 0 && a >= 1.2) left = clamp((box.right / w) * 2 - 1 + 0.08, -0.6, -0.1);
  } catch {   }
  return { ...WIDE, aspect: a, left };
}

const RAD = Math.PI / 180;

export function project(eye: V3, at: V3, fov: number, aspect: number, p: V3): [number, number] | null {
  let fx = at.x - eye.x, fy = at.y - eye.y, fz = at.z - eye.z;
  const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
  const h = Math.hypot(fx, fz) || 1, rx = -fz / h, rz = fx / h;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, d = dx * fx + dy * fy + dz * fz;
  if (d < 0.5) return null;
  const t = Math.tan((fov * RAD) / 2);
  return [(dx * rx + dz * rz) / d / (t * aspect), (dx * ux + dy * uy + dz * uz) / d / t];
}

export function inFree(eye: V3, at: V3, fov: number, s: Screen, p: V3, slack = 0) {
  const q = project(eye, at, fov, s.aspect, p);
  return !!q && q[0] > s.left - slack && q[0] < s.right + slack && q[1] > s.low - slack && q[1] < s.high + slack;
}

const treesOf = (env: Surroundings): Foliage[] => env.leaves ?? (env.leaves = env.crowns.map((k: Crown) => ({ x: k.x, z: k.z, foot: k.lo - 2, lo: k.lo, hi: k.hi, r: k.r, waist: 0.4, cone: 0, trunk: 0.3 })));

function inRig(r: Rig, x: number, y: number, z: number, pad: number) {
  const dx = x - r.x, dz = z - r.z, s = Math.sin(r.yaw), c = Math.cos(r.yaw);
  return y < r.y + r.h + pad && Math.abs(dx * c - dz * s) < r.w / 2 + pad && Math.abs(-dx * s - dz * c) < r.l / 2 + pad;
}
function bodied(r: Rig, eye: V3, to: V3) {
  const n = Math.ceil(Math.hypot(to.x - eye.x, to.z - eye.z));
  for (let i = 1; i < n; i++) { const u = i / n; if (inRig(r, eye.x + (to.x - eye.x) * u, eye.y + (to.y - eye.y) * u, eye.z + (to.z - eye.z) * u, 0.4)) return true; }
  return false;
}

const behind = (eye: V3, t: Subject) => !!t.out && (eye.x - t.at.x) * t.out[0] + (eye.z - t.at.z) * t.out[1] < 1.5;

export function hidden(env: Surroundings, eye: V3, t: Subject) {
  if (behind(eye, t) || walled(env, eye, t)) return 2;
  return veiled(treesOf(env), eye, t.at);
}
export const CLEAR = 0.35;

export function fit(eye: V3, pts: readonly V3[], s: Screen, most = 78): { at: V3; fov: number; fits: boolean } {
  let mx = 0, my = 0, mz = 0, far = 0;
  for (const p of pts) { const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, l = Math.hypot(dx, dy, dz) || 1; mx += dx / l; my += dy / l; mz += dz / l; far += l / pts.length; }
  let yaw = Math.atan2(mx, mz), pitch = Math.atan2(my, Math.hypot(mx, mz));
  const dir = (): V3 => ({ x: eye.x + Math.sin(yaw) * Math.cos(pitch) * far, y: eye.y + Math.sin(pitch) * far, z: eye.z + Math.cos(yaw) * Math.cos(pitch) * far });
  const cx = (s.left + s.right) / 2, cy = (s.low + s.high) / 2, hw = (s.right - s.left) / 2, hh = (s.high - s.low) / 2;
  const want = pts.length > 1 ? cx : cx * 0.6;
  let fov = 60, fits = true;
  for (let pass = 0; pass < 4; pass++) {
    const at = dir(), t = Math.tan((fov * RAD) / 2);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      const q = project(eye, at, fov, s.aspect, p);
      if (!q) return { at, fov: most, fits: false };
      x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]);
    }
    const ex = (x0 + x1) / 2 - want, ey = (y0 + y1) / 2 - cy;
    yaw -= Math.atan(ex * t * s.aspect);
    pitch = clamp(pitch + Math.atan(ey * t), -1.2, 0.8);
    const need = Math.max((x1 - x0) / 2 / (hw * 0.92), (y1 - y0) / 2 / (hh * 0.92));
    const f = (2 * Math.atan(t * need)) / RAD;
    fits = f <= most + 0.5;
    fov = clamp(f, 55, most);
    if (pts.length === 1) fov = 60;
  }
  return { at: dir(), fov, fits };
}

const TURNS = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1, 1.2, -1.2, 1.35, -1.35];
const ROUND = [...TURNS, 1.7, -1.7, 2.1, -2.1, 2.6, -2.6, 3.14];
const FARS = [1, 0.8, 1.25, 0.65, 0.52, 1.5];
const UPS = [6.5, 9, 4.5, 12, 3.2, 15, 7.8];

export function frame(env: Surroundings, rig: Rig, marks: readonly Mark[], eye: V3, s: Screen = WIDE, side?: XZ, keep?: V3): Framing | null {
  if (!marks.length) return null;
  const must = marks.filter((m) => m.must), need = must.length ? must : [marks[0]], rest = marks.filter((m) => !need.includes(m));
  const mid = need.reduce((m, t) => ({ x: m.x + t.at.x / need.length, y: m.y + t.at.y / need.length, z: m.z + t.at.z / need.length }), { x: 0, y: 0, z: 0 });
  const spread = Math.max(...marks.map((t) => Math.hypot(t.at.x - mid.x, t.at.z - mid.z)));
  const lead = need.find((m) => m.out)?.out ?? marks.find((m) => m.out)?.out;
  const two = !!lead && marks.some((m) => m.out && m.out[0] * lead[0] + m.out[1] * lead[1] < -0.3);
  const D = Math.hypot(mid.x - rig.x, mid.z - rig.z) || 1;
  const [nx, nz] = (two ? side : undefined) ?? lead ?? [(rig.x - mid.x) / D, (rig.z - mid.z) / D];
  const want = clamp(16 + Math.min(spread, 12) * 1.2, 16, 30), lift = clamp((mid.y - rig.y) * 0.4, 0, 6);
  const cands: { p: V3; cost: number }[] = [];
  if (keep) cands.push({ p: keep, cost: -4 });
  for (const turn of lead ? TURNS : ROUND) {
    const c = Math.cos(turn), sn = Math.sin(turn), dx = nx * c - nz * sn, dz = nx * sn + nz * c, a = Math.abs(turn);
    const lean = two ? Math.abs(a - 1) * 5 : a * (lead ? 3.5 : 1.5);
    for (const k of FARS) for (const up of UPS) {
      const far = Math.max(10, want * k), x = mid.x + dx * far, z = mid.z + dz * far;
      if (inRig(rig, x, rig.y, z, 2)) continue;
      const y = Math.max(rig.y, env.ground(x, z)) + up + (up > 4 ? lift : 0);
      cands.push({ p: { x, y, z }, cost: lean + Math.abs(far - want) * (far < want ? 0.6 : 0.3) + Math.abs(up - 6.5) * 0.45 + Math.min(40, Math.hypot(x - eye.x, z - eye.z)) * 0.04 });
    }
  }
  cands.sort((a, b) => a.cost - b.cost);
  const pts = need.map((m) => m.at), trees = treesOf(env);
  let best: Framing | null = null, low = Infinity, tried = 0, good = 0;
  for (const { p, cost: c0 } of cands) {
    if (c0 >= low || tried > 400 || good > 40) break;
    if (trees.some((k) => depth(k, p.x, p.y, p.z) > 0 || depth(k, p.x, p.y + 1, p.z) > 0)) continue;
    tried++;
    let cost = c0, clear = true;
    for (const m of need) {
      const h = hidden(env, p, m);
      if (h > CLEAR) clear = false;
      cost += h >= 2 ? 400 : h * 120;
      if (cost >= low) break;
      if (bodied(rig, p, m.at)) cost += 8;
    }
    if (cost >= low) continue;
    if (env.solid(p.x, p.y, p.z) || env.solid(p.x + 1.2, p.y, p.z) || env.solid(p.x - 1.2, p.y, p.z) || env.solid(p.x, p.y, p.z + 1.2) || env.solid(p.x, p.y, p.z - 1.2)) continue;
    const shown: V3[] = [...pts];
    for (const m of rest) {
      const w = m.weight ?? 1, h = hidden(env, p, m);
      if (h > CLEAR) cost += (h >= 2 ? 6 : 4) * w; else shown.push(m.at);
      if (cost >= low) break;
    }
    if (cost >= low) continue;
    let f = fit(p, shown, s);
    if (!f.fits && shown.length > pts.length) { cost += 3; f = fit(p, pts, s); }
    if (!f.fits) cost += 150;
    cost += Math.max(0, f.fov - 62) * 0.25;
    if (clear) good++;
    if (cost < low) { low = cost; best = { from: p, at: f.at, fov: f.fov, clear: clear && f.fits }; }
  }
  return best;
}

export const serves = (env: Surroundings, v: { from: V3; at: V3; fov: number }, s: Screen, t: Subject) => inFree(v.from, v.at, v.fov, s, t.at, 0.12) && hidden(env, v.from, t) <= CLEAR;
