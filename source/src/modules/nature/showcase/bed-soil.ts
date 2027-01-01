import * as THREE from 'three/webgpu';
import { edgeGap, type Soil } from '../../../core/building-beds.ts';
import type { XZ } from '../../../core/data.ts';
import type { Soup } from '../realism/planting-soil.ts';
import { noise2 } from '../site.ts';

type V = [number, number, number];
type Ground = (x: number, z: number) => number;
const TONE: Record<string, V> = { brown: [1.5, 1.6, 1.7], dark: [0.85, 0.9, 1], red: [2.1, 1.15, 1.0], tan: [2.6, 3.0, 3.3], grey: [1.6, 1.8, 2.0] };
const weathered = new WeakSet<Soup>();
export const isWeathered = (s: Soup) => weathered.has(s);
const toned = (s: Soil, out: Soup) => { if (s.tone === 'grey') weathered.add(out); return out; };
const blank = (): Soup => ({ pos: [], nor: [], uv: [], col: [], idx: [] });

function up(o: Soup, a: number, b: number, c: number) {
  const P = o.pos, s = (P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]) - (P[b * 3 + 2] - P[a * 3 + 2]) * (P[c * 3] - P[a * 3]);
  if (s < 0) o.idx.push(a, b, c); else o.idx.push(a, c, b);
}

export function levelSoil(s: Soil, y: number): Soup {
  const out = blank(), t = TONE[s.tone] ?? TONE.brown;
  for (const [x, z] of s.ring) { out.pos.push(x, y + 0.015, z); out.nor.push(0, 1, 0); out.uv.push(x, z); out.col.push(t[0] * 0.7, t[1] * 0.7, t[2] * 0.7); }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(s.ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) up(out, a, b, c);
  return toned(s, out);
}

export function groundSoil(s: Soil, ground: Ground, under: [number, number, number][], fine: boolean, open: (x: number, z: number) => boolean = () => true): Soup {
  const out = blank(), t = TONE[s.tone] ?? TONE.brown, soft = s.edge === 'soft', cut = s.edge === 'cut';
  const rim: XZ[] = [];
  let area = 0;
  s.ring.forEach((a, i) => { const b = s.ring[(i + 1) % s.ring.length]; area += a[0] * b[1] - b[0] * a[1]; });
  area = Math.abs(area) / 2;
  const step = Math.max(fine ? 0.5 : 1, Math.sqrt(area / (fine ? 200 : 80)));
  s.ring.forEach((a, i) => {
    const b = s.ring[(i + 1) % s.ring.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) rim.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  const pts: XZ[] = rim.slice(), tris: number[][] = THREE.ShapeUtils.triangulateShape(rim.map(([x, z]) => new THREE.Vector2(x, z)), []);
  const mids = new Map<number, number>(), edge = new Set<number>();
  const key = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (let i = 0; i < rim.length; i++) edge.add(key(i, (i + 1) % rim.length));
  const mid = (a: number, b: number) => {
    const k = key(a, b);
    let m = mids.get(k);
    if (m === undefined) {
      mids.set(k, (m = pts.length)); pts.push([(pts[a][0] + pts[b][0]) / 2, (pts[a][1] + pts[b][1]) / 2]);
      if (edge.has(k)) { edge.add(key(a, m)); edge.add(key(m, b)); onRim.add(m); }
    }
    return m;
  };
  const onRim = new Set(rim.map((_, i) => i)), len = (a: number, b: number) => Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
  const done: number[][] = [];
  while (tris.length) {
    const [a, b, c] = tris.pop()!, ab = len(a, b), bc = len(b, c), ca = len(c, a), m = Math.max(ab, bc, ca);
    if (m <= step * 1.5 || pts.length > 1500) { done.push([a, b, c]); continue; }
    if (m === ab) { const q = mid(a, b); tris.push([a, q, c], [q, b, c]); } else if (m === bc) { const q = mid(b, c); tris.push([b, q, a], [q, c, a]); } else { const q = mid(c, a); tris.push([c, q, b], [q, a, b]); }
  }
  const ok = pts.map(([x, z], i) => onRim.has(i) || open(x, z));
  const kept = done.filter(([a, b, c]) => ok[a] && ok[b] && ok[c]);
  done.length = 0; done.push(...kept);
  const depth = pts.map(([x, z], i) => (onRim.has(i) ? 0 : edgeGap(s.ring, x, z)));
  const lift = (d: number, x: number, z: number) => {
    const heap = 0.03 + 0.1 * (1 - Math.exp(-d / 0.7)) + (noise2(x * 1.3, z * 1.3, 6) - 0.5) * 0.07 * Math.min(1, d * 3);
    return d > 0 ? heap : soft ? -0.05 : cut ? 0.0 : 0.05;
  };
  const ys = pts.map(([x, z], i) => ground(x, z) + lift(depth[i], x, z));
  const nor = new Float32Array(pts.length * 3);
  for (const [a, b, c] of done) {
    const ux = pts[b][0] - pts[a][0], uy = ys[b] - ys[a], uz = pts[b][1] - pts[a][1], vx = pts[c][0] - pts[a][0], vy = ys[c] - ys[a], vz = pts[c][1] - pts[a][1];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const i of [a, b, c]) { nor[i * 3] += nx; nor[i * 3 + 1] += ny; nor[i * 3 + 2] += nz; }
  }
  pts.forEach(([x, z], i) => {
    let px = x, pz = z;
    if (soft && onRim.has(i)) { px += (noise2(x * 1.4, z * 1.4, 4) - 0.5) * 0.3; pz += (noise2(x * 1.4, z * 1.4, 5) - 0.5) * 0.3; }
    out.pos.push(px, ys[i], pz);
    const nx = nor[i * 3] * 1.8, ny = nor[i * 3 + 1] || 1, nz = nor[i * 3 + 2] * 1.8, l = Math.hypot(nx, ny, nz);
    out.nor.push(nx / l, ny / l, nz / l); out.uv.push(x, z);
    let k = 0.8 + 0.4 * noise2(x / 2.5, z / 2.5, 8) + (noise2(x * 2.3, z * 2.3, 9) - 0.5) * 0.25;
    if (depth[i] < 0.3) k *= cut ? 0.45 + 1.8 * depth[i] : soft ? 0.85 : 0.7 + depth[i];
    for (const [ux, uz, r] of under) { const d = Math.hypot(ux - x, uz - z); if (d < r * 1.4) k = Math.min(k, 0.4 + 0.6 * Math.min(1, Math.max(0, (d - r * 0.4) / r))); }
    out.col.push(t[0] * k, t[1] * k, t[2] * k);
  });
  for (const [a, b, c] of done) up(out, a, b, c);
  if (!soft) {
    for (const [a, b, c] of done) for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      if (!edge.has(key(i, j))) continue;
      const o = out.pos.length / 3, dx = pts[j][0] - pts[i][0], dz = pts[j][1] - pts[i][1], l = Math.hypot(dx, dz) || 1;
      const third = i !== a && j !== a ? a : i !== b && j !== b ? b : c;
      let nx = dz / l, nz = -dx / l;
      if ((pts[third][0] - pts[i][0]) * nx + (pts[third][1] - pts[i][1]) * nz > 0) { nx = -nx; nz = -nz; }
      for (const [q, y] of [[i, ys[i]], [j, ys[j]], [j, ys[j] - 0.15], [i, ys[i] - 0.15]]) { out.pos.push(pts[q][0], y, pts[q][1]); out.nor.push(nx, 0.3, nz); out.uv.push(pts[q][0] + pts[q][1], y); out.col.push(t[0] * 0.4, t[1] * 0.4, t[2] * 0.4); }
      if (dz * nx - dx * nz > 0) out.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); else out.idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
  return toned(s, out);
}
