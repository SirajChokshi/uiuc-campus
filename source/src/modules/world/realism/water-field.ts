import type { XZ } from '../../../core/data.ts';
import { clamp } from '../util.ts';
import { REACH, TILE_M, type Body, type Seg, type Waters } from './water-site.ts';
import { channelField, channelOwn } from './water-channel-mesh.ts';

export const DIST_MIN = -1, DIST_MAX = 12;
const encodeDist = (d: number) => ((clamp(d, DIST_MIN, DIST_MAX) - DIST_MIN) / (DIST_MAX - DIST_MIN)) * 255;
export const DEPTH_MAX = 3;

export function fieldTile(W: Waters, i: number, j: number, n: number): Uint8Array | null {
  const S = TILE_M, x0 = i * S, z0 = j * S, px = S / n;
  const bodies = W.near(x0 + S / 2, z0 + S / 2, S / 2 + 3).filter((b) => b.z.b.maxX > x0 - 3 && b.z.b.minX < x0 + S + 3 && b.z.b.maxZ > z0 - 3 && b.z.b.minZ < z0 + S + 3).sort((a, b) => a.i - b.i);
  if (!bodies.length) return null;
  const reach = Math.min(REACH, Math.max(...bodies.map((b) => b.shelf * 1.6), 6));
  const D = new Float32Array(n * n).fill(reach * reach), FX = new Float32Array(n * n), FZ = new Float32Array(n * n);
  const own = new Int16Array(n * n).fill(-1);
  let any = false;
  bodies.forEach((b, bi) => {
    const rings = b.z.poly, xs: number[] = [];
    for (let r = 0; r < n; r++) {
      const y = z0 + (r + 0.5) * px;
      if (y < b.z.b.minZ || y > b.z.b.maxZ) continue;
      xs.length = 0;
      for (const ring of rings) for (let k = 0, m = ring.length - 1; k < ring.length; m = k++) {
        const a = ring[k], c = ring[m];
        if (a[1] > y !== c[1] > y) xs.push(((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]) + a[0]);
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let c = Math.max(0, Math.ceil((xs[k] - x0) / px - 0.5)), e = Math.min(n - 1, Math.floor((xs[k + 1] - x0) / px - 0.5)); c <= e; c++) {
          if (own[r * n + c] < 0) { own[r * n + c] = bi; any = true; }
        }
      }
    }
  });
  if (W.channels && any) any = channelOwn(W, bodies, own, x0, z0, n, px);
  if (!any) return null;
  const segs = W.segsIn(x0 - reach, z0 - reach, x0 + S + reach, z0 + S + reach);
  const span = (s: Seg, R: number, f: (k: number, d2: number) => void) => {
    const c0 = Math.max(0, Math.floor((Math.min(s.ax, s.bx) - R - x0) / px)), c1 = Math.min(n - 1, Math.floor((Math.max(s.ax, s.bx) + R - x0) / px));
    if (c0 > c1) return;
    const r0 = Math.max(0, Math.floor((Math.min(s.az, s.bz) - R - z0) / px)), r1 = Math.min(n - 1, Math.floor((Math.max(s.az, s.bz) + R - z0) / px));
    const ex = s.bx - s.ax, ez = s.bz - s.az, il = 1 / (ex * ex + ez * ez || 1);
    for (let r = r0; r <= r1; r++) {
      const pz = z0 + (r + 0.5) * px - s.az;
      for (let c = c0; c <= c1; c++) {
        const qx = x0 + (c + 0.5) * px - s.ax, t = clamp((qx * ex + pz * ez) * il, 0, 1), u = qx - ex * t, v = pz - ez * t;
        f(r * n + c, u * u + v * v);
      }
    }
  };
  const keep = (k: number, d2: number) => { if (d2 < D[k]) D[k] = d2; };
  for (const s of segs) span(s, Math.min(reach, 4), keep);
  if (reach > 4) {
    const G = 8;
    for (let g = 0; g < Math.ceil(n / G); g++) for (let h = 0; h < Math.ceil(n / G); h++) {
      const cx = x0 + (h + 0.5) * G * px, cz = z0 + (g + 0.5) * G * px, half = G * px * 0.71;
      let far = 0;
      for (let r = g * G; r < Math.min(n, g * G + G); r++) for (let c = h * G; c < Math.min(n, h * G + G); c++) if (own[r * n + c] >= 0) far = Math.max(far, D[r * n + c]);
      if (far <= 9) continue;
      far = Math.sqrt(far) + half;
      const cand = segs.map((s) => [s, Math.hypot((s.ax + s.bx) / 2 - cx, (s.az + s.bz) / 2 - cz)] as [Seg, number]).filter(([, d]) => d < far + 3).sort((a, b) => a[1] - b[1]);
      const lim = cand.length ? cand[0][1] + half * 2 + 5 : 0;
      for (const [s, d] of cand) {
        if (d > lim) break;
        const ex = s.bx - s.ax, ez = s.bz - s.az, il = 1 / (ex * ex + ez * ez || 1);
        for (let r = g * G; r < Math.min(n, g * G + G); r++) for (let c = h * G; c < Math.min(n, h * G + G); c++) {
          const qx = x0 + (c + 0.5) * px - s.ax, pz = z0 + (r + 0.5) * px - s.az, t = clamp((qx * ex + pz * ez) * il, 0, 1), u = qx - ex * t, v = pz - ez * t;
          keep(r * n + c, u * u + v * v);
        }
      }
    }
  }
  for (const b of bodies) {
    if (!b.flow || b.channel) continue;
    const R = clamp(b.width * 1.3, 5, 14), [gx, gz] = b.flow;
    for (const s of segs) {
      if (s.body !== b) continue;
      const along = s.dx * gx + s.dz * gz;
      if (Math.abs(along) < 0.45) continue;
      const sg = (along > 0 ? 1 : -1) * Math.hypot(s.bx - s.ax, s.bz - s.az);
      span(s, R, (k, d2) => {
        if (d2 > R * R) return;
        const q = 1 - d2 / (R * R), w = q * q;
        FX[k] += s.dx * sg * w; FZ[k] += s.dz * sg * w;
      });
    }
  }
  const out = new Uint8Array(n * n * 4);
  const owner = (r: number, c: number) => {
    for (let d = 1; d <= 3; d++) for (const [a, e] of OFFS) {
      const rr = r + a * d, cc = c + e * d;
      if (rr >= 0 && cc >= 0 && rr < n && cc < n && own[rr * n + cc] >= 0) return own[rr * n + cc];
    }
    return -1;
  };
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const k = r * n + c, o = k * 4, x = x0 + (c + 0.5) * px, y = z0 + (r + 0.5) * px, wet = own[k] >= 0;
    let d = Math.sqrt(D[k]);
    let b: Body | undefined;
    if (wet) b = bodies[own[k]];
    else {
      out[o + 2] = out[o + 3] = 128;
      if (d > 2 && !(c === 0 || r === 0 || c === n - 1 || r === n - 1)) continue;
      const q = d <= 3 ? owner(r, c) : -1;
      if (q >= 0) b = bodies[q];
      else if (d <= 2) b = W.at(x + 1.5, y) ?? W.at(x - 1.5, y) ?? W.at(x, y + 1.5) ?? W.at(x, y - 1.5);
      if (!b) continue;
      d = -Math.min(d, 2);
    }
    out[o] = Math.round(encodeDist(d));
    out[o + 1] = Math.round(clamp(W.depth(b, Math.max(d, 0), x, y) / DEPTH_MAX, 0, 1) * 255);
    let fx = 0, fz = 0;
    if (b.flow) {
      const base = b.width;
      fx = FX[k] + b.flow[0] * base * 0.3; fz = FZ[k] + b.flow[1] * base * 0.3;
      const m = Math.hypot(fx, fz) || 1, sp = b.speed * (0.45 + 0.55 * clamp(d / Math.max(1, b.width * 0.35), 0, 1));
      fx = (fx / m) * sp; fz = (fz / m) * sp;
    }
    out[o + 2] = Math.round(128 + clamp(fx * 2, -1, 1) * 127);
    out[o + 3] = Math.round(128 + clamp(fz * 2, -1, 1) * 127);
  }
  return W.channels ? channelField(W, out, bodies, own, D, x0, z0, n, px) : out;
}
const OFFS: XZ[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
