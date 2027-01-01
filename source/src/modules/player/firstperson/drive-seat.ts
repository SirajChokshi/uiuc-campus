import type { CabinSpace, DepthGrid } from '../../characters/api.ts';
import type { DriverSpot } from '../../vehicles/cabinfit/api.ts';
import { clamp, lerp } from '../camrig/math.ts';

type V3 = { x: number; y: number; z: number };

export interface Seat {
  x: number; y: number; z: number;
  down: number;
  fov: number;
  low: number; high: number; rim: number;
  room: { left: number; right: number; up: number; down: number; ahead: number; back: number };
  rear: boolean; rearAt: number;
  rearY: number;
}

const DEG = Math.PI / 180;
const F0 = -0.7, F1 = 0.7, FN = 280, FS = (F1 - F0) / FN;
const fan = new Uint8Array(FN);

function depth(g: DepthGrid, u: number, v: number) {
  const i = clamp(Math.round((u - g.u0) / g.step), 0, g.nu - 1), j = clamp(Math.round((v - g.v0) / g.step), 0, g.nv - 1);
  return g.d[j * g.nu + i];
}

function opening(cuts: readonly Float32Array[], y: number, z: number, dir: number, aim: number, skip = 0.12) {
  fan.fill(0);
  for (const c of cuts) for (let i = 0; i < c.length; i += 4) {
    let a = (c[i] - z) * dir, ay = c[i + 1] - y, b = (c[i + 2] - z) * dir, by = c[i + 3] - y;
    if (a < skip && b < skip) continue;
    if (a < skip) { ay += (by - ay) * ((skip - a) / (b - a)); a = skip; } else if (b < skip) { by += (ay - by) * ((skip - b) / (a - b)); b = skip; }
    const p = Math.atan2(ay, a), q = Math.atan2(by, b);
    const i0 = Math.max(0, Math.floor((Math.min(p, q) - F0) / FS)), i1 = Math.min(FN - 1, Math.floor((Math.max(p, q) - F0) / FS));
    for (let k = i0; k <= i1; k++) fan[k] |= 1;
  }
  for (let k = 1; k < FN; k++) if (fan[k] && !fan[k - 1]) {
    let e = k; while (e < FN && fan[e]) e++;
    if (e < FN && e - k <= 5) fan.fill(0, k, e);
    k = e;
  }
  let best: [number, number] | null = null, score = -Infinity;
  for (let k = 0; k < FN; k++) {
    if (fan[k]) continue;
    let e = k; while (e < FN && !fan[e]) e++;
    const lo = F0 + k * FS, hi = F0 + e * FS, gap = Math.max(0, lo - aim, aim - hi);
    const sc = Math.min(hi - lo, 0.5) - gap * 3;
    if (hi - lo > 0.04 && sc > score) { score = sc; best = [lo, hi]; }
    k = e;
  }
  return best;
}

function view(cuts: readonly Float32Array[], y: number, z: number, dir: number, aim: number, skip?: number): [number, number] | null {
  const all = cuts.map((c) => opening([c], y, z, dir, aim, skip)).filter((o): o is [number, number] => !!o);
  if (!all.length || all.length * 2 < cuts.length) return null;
  const mid = (k: 0 | 1) => all.map((o) => o[k]).sort((a, b) => a - b)[all.length >> 1];
  return [mid(0), mid(1)];
}

function openness(cuts: readonly Float32Array[], y: number, z: number, dir: number, lo: number, hi: number) {
  const a = Math.round((lo - F0) / FS), b = Math.round((hi - F0) / FS);
  let n = 0;
  for (const c of cuts) { opening([c], y, z, dir, 0, 0.05); for (let k = a; k < b; k++) if (!fan[k]) n++; }
  return n / ((b - a) * cuts.length || 1);
}

function behind(cuts: readonly Float32Array[], y: number, z: number) {
  let near = Infinity;
  for (const c of cuts) for (let i = 0; i < c.length; i += 4) {
    const za = c[i], ya = c[i + 1], zb = c[i + 2], yb = c[i + 3];
    if (Math.max(ya, yb) < y - 0.1 || Math.min(ya, yb) > y + 0.1) continue;
    for (const h of [y - 0.1, y, y + 0.1]) {
      const t = yb === ya ? 0 : clamp((h - ya) / (yb - ya), 0, 1), at = za + (zb - za) * t;
      if (at > z - 0.05 && at < near) near = at;
    }
  }
  return near;
}

export function rimTop(w: NonNullable<DriverSpot['wheel']>) {
  const l = Math.hypot(w.axis[1], w.axis[2]) || 1;
  return { y: w.at[1] + (w.r * w.axis[2]) / l, z: w.at[2] - (w.r * w.axis[1]) / l };
}

export const heightIn = (el: number, down: number, t: number) => 0.5 + (0.5 * Math.tan(clamp(el + down, -1.5, 1.5))) / t;

export const RIM_UP = 0.28, RIM_SHARE = 0.45;
export const GRIP_UP = 0.2;

export function frameWheel(rim: number, foot: number, rest: number, grip = (rim + foot) / 2 + (rim - foot) / 4) {
  let best = { down: rest, fov: 60, short: 0 }, low = Infinity;
  for (let fov = 60; fov <= 80; fov += 2) {
    const t = Math.tan((fov / 2) * DEG);
    const at = (el: number, h: number) => Math.atan((h - 0.5) * 2 * t) - el;
    const most = Math.max(rest, at(0, 0.8));
    let down = Math.max(rest, at(rim, RIM_UP), at(grip, GRIP_UP));
    for (let i = 0; i < 6; i++) {
      const a = heightIn(rim, down, t), b = heightIn(foot, down, t), share = a / Math.max(1e-3, a - b);
      if (share >= RIM_SHARE - 0.005) break;
      down = at(rim, a + (RIM_SHARE - share) * (a - b));
    }
    down = Math.min(down, most);
    const a = heightIn(rim, down, t), b = heightIn(foot, down, t), share = a / Math.max(1e-3, a - b);
    const short = Math.max(0, RIM_UP - 0.01 - a) + Math.max(0, RIM_SHARE - 0.03 - share) + Math.max(0, GRIP_UP - 0.01 - heightIn(grip, down, t)) * 2;
    const cost = short * 20 + (fov - 60) * 0.03 + Math.max(0, heightIn(0, down, t) - 0.62) * 4;
    if (cost < low) { low = cost; best = { down, fov, short }; }
    if (!short && fov >= 72) break;
  }
  return best;
}

function limits(S: CabinSpace, o: readonly number[], x: number, y: number, z: number) {
  const lx = x - o[0], ly = y - o[1], lz = z - o[2];
  let top = Infinity, left = -Infinity, right = Infinity, front = -Infinity, back = Infinity;
  for (const d of [-0.08, 0, 0.08]) {
    top = Math.min(top, depth(S.top, lx + d, lz), depth(S.top, lx, lz + d));
    left = Math.max(left, depth(S.left, lz + d, ly), depth(S.left, lz, ly + d));
    right = Math.min(right, depth(S.right, lz + d, ly), depth(S.right, lz, ly + d));
    front = Math.max(front, depth(S.front, lx + d, ly), depth(S.front, lx, ly + d));
    back = Math.min(back, depth(S.back, lx + d, ly), depth(S.back, lx, ly + d));
  }
  return { top: top + o[1], left: left + o[0], right: right + o[0], front: front + o[2], back: back + o[2] };
}

export const REAR = 0.1;
const GAP = 0.12;
const SINK = 0.65;

export function fitSeat(D: DriverSpot, head: V3, size: V3): Seat {
  const o = D.seat ?? [D.eye[0], D.eye[1] - 0.65, D.eye[2] - 0.05], S = D.space, W = D.wheel;
  const top = W ? rimTop(W) : null, foot = W && top ? { y: 2 * W.at[1] - top.y, z: 2 * W.at[2] - top.z } : null;
  let x = D.eye[0];
  if (W) x = lerp(x, W.at[0], 0.7);
  const y0 = D.eye[1], z0 = D.eye[2];
  const first = D.sight ? view(D.sight.ahead, y0, z0, -1, -0.03) : null;
  const cuts = first && first[0] < -0.02 && (first[0] > -0.65 || S?.open) ? D.sight!.ahead : undefined;
  const L = S ? limits(S, o, x, y0, z0) : null;
  if (L && L.right - L.left > 0.5) x = clamp(x, Math.min(D.eye[0], L.left + 0.2), Math.max(D.eye[0], L.right - 0.2));
  const roof = (z: number) => (S ? Math.min(depth(S.top, x - o[0], z - o[2]), depth(S.top, x - o[0], z - o[2] - 0.1)) + o[1] - GAP : size.y - 0.15);
  const headrest = D.sight ? behind(D.sight.ahead, y0, z0) - 0.1 : Infinity;
  const rearMost = Math.min(L ? L.back - GAP : Infinity, S?.rest !== undefined ? o[2] + S.rest - 0.1 : Infinity, Math.max(headrest, z0));
  const foreMost = Math.max(L ? L.front + 0.25 : -Infinity, W ? W.at[2] + 0.32 : -Infinity);
  const tall = clamp((y0 - 1.4) / 1.2, 0, 1);
  const want = -lerp(0.13, 0.22, tall);

  const frame = (y: number, z: number) => {
    const seen = cuts ? view(cuts, y, z, -1, -0.03) : null;
    const rim = top ? Math.atan2(top.y - y, Math.max(0.1, z - top.z)) : -0.5;
    const low = seen ? Math.max(seen[0], -0.6) : -0.2, high = seen ? seen[1] : 0.3;
    const rest = lerp(0.06, 0.1, tall);
    const under = foot ? Math.atan2(foot.y - y, Math.max(0.05, z - foot.z)) : -1;
    const grip = top && W ? Math.atan2((top.y + W.at[1]) / 2 - y, Math.max(0.1, z - (top.z + W.at[2]) / 2)) : -0.6;
    const { down, fov, short } = top ? frameWheel(rim, under, rest, grip) : { down: rest + 0.04, fov: 62, short: 0 };
    return { low, high, rim, down, fov, short, seen: !!seen || !cuts };
  };

  let by = Math.min(y0, Math.max(roof(z0), y0 - 0.06, o[1] + 0.5)), bz = clamp(z0, Math.min(foreMost, z0 + 0.1), Math.max(rearMost, z0 - 0.15)), best = frame(by, bz);
  if (cuts || top) {
    const cost = (y: number, z: number, f: ReturnType<typeof frame>) => {
      let c = Math.abs(y - y0) * 1 + Math.abs(z - z0) * 0.7;
      if (!f.seen) c += 2;
      c += Math.max(0, f.low - want) * 6 + Math.max(0, 0.1 - f.high) * 6;
      if (top) c += f.short * 10 + Math.max(0, f.rim + 0.28) * 1.5 + Math.max(0, f.down - 0.15) * 2;
      return c + (f.fov - 60) * 0.015;
    };
    let low = cost(by, bz, best);
    const sy = by, sz = bz;
    for (const dz of [-0.1, -0.05, 0, 0.05, 0.1, 0.15]) for (const dy of [-0.08, -0.04, 0, 0.04, 0.08]) {
      const y = sy + dy, z = sz + dz;
      if ((!dy && !dz) || (dy > 0 && y > roof(z)) || (dy < 0 && y < o[1] + SINK) || z > Math.max(rearMost, sz) || z < Math.min(foreMost, sz)) continue;
      const f = frame(y, z), c = cost(y, z, f);
      if (c < low) { low = c; by = y; bz = z; best = f; }
    }
  }
  const hx = x - head.x, hy = by - head.y, hz = bz - head.z, far = Math.hypot(hx, hy, hz);
  if (far > 0.5) { const k = 0.5 / far; x = head.x + hx * k; by = head.y + hy * k; bz = head.z + hz * k; best = frame(by, bz); }

  const M = S ? limits(S, o, x, by, bz) : null;
  const free = (d: number, most: number) => clamp(d, 0.03, most);
  const room = {
    left: free(M ? x - M.left - GAP : 0.3, 0.3), right: free(M ? M.right - x - GAP : 0.3, 0.3),
    up: free(roof(bz) - by + 0.04, 0.1), down: 0.15,
    ahead: free(M ? bz - M.front - 0.2 : 0.2, 0.2), back: free(Math.min(M ? M.back - bz - GAP : 0.15, headrest - bz), 0.15),
  };
  let astern: [number, number] | null = null, rear = false, rearY = by;
  if (cuts && D.sight && size.z < 6 && size.y < 2) for (const up of [0, 0.04, 0.08, 0.12, 0.16]) {
    const y = by + up;
    if (up && y > roof(bz + REAR) + 0.04) break;
    const o2 = view(D.sight.astern, y, bz + REAR, 1, -0.02, 0.05);
    if (o2 && o2[1] - o2[0] > 0.1 && o2[0] < 0.02 && o2[1] > 0.02 && openness(D.sight.astern, y, bz + REAR, 1, -0.1, 0.06) > 0.6) { astern = o2; rear = true; rearY = y; break; }
  }
  return { x, y: by, z: bz, down: best.down, fov: best.fov, low: best.low, high: best.high, rim: best.rim, room, rear, rearY, rearAt: astern ? clamp((astern[0] + astern[1]) / 2, -0.06, 0.06) : 0 };
}
