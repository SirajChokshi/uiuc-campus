import { BufferAttribute, type BufferGeometry } from 'three/webgpu';
import { NB, NECK, type Rig } from '../rig.ts';

const SKIN = 7, CELL = 0.03;
const OUT = 0.06, IN = 0.02;
const ROOM = 0.012;
const isArm = (b: number) => (b >= 7 && b <= 10) || (b >= 12 && b <= 15);
const isHand = (b: number) => b === 9 || b === 10 || b === 14 || b === 15;
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;

export function tuckSkin(geos: BufferGeometry[], rig: Rig): number {
  let total = 0;
  const skins = geos.filter((g) => g.index && g.attributes.aSurf && g.attributes.aBones && g.attributes.aWeights && g.userData.surf === 'body').map((g) => {
    const A = g.attributes, n = A.position.count, at = total;
    total += n;
    return { g, n, at, P: A.position.array as Float32Array, N: A.normal.array as Float32Array, B: A.aBones.array as Float32Array, W: A.aWeights.array as Float32Array, S: A.aSurf.array as Float32Array };
  });
  if (!total) return 0;
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), B = new Float32Array(total * 4), W = new Float32Array(total * 4), S = new Float32Array(total);
  const up = new Int32Array(total), seen = new Map<number, number>();
  for (const s of skins) {
    P.set(s.P, s.at * 3); N.set(s.N, s.at * 3); B.set(s.B, s.at * 4); W.set(s.W, s.at * 4);
    for (let i = 0; i < s.n; i++) {
      const v = s.at + i, k = ((Math.round(P[v * 3] * 5e3) + 32768) * 65536 + Math.round(P[v * 3 + 1] * 5e3) + 32768) * 65536 + Math.round(P[v * 3 + 2] * 5e3) + 32768;
      S[v] = Math.round(s.S[i * 4]);
      const o = seen.get(k);
      if (o === undefined) { seen.set(k, v); up[v] = v; } else up[v] = o;
    }
  }
  const weld = up.slice();
  const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  const T: number[] = [];
  for (const s of skins) {
    const I = s.g.index!.array;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = s.at + I[t], b = s.at + I[t + 1], c = s.at + I[t + 2], r = root(a);
      up[root(b)] = r; up[root(c)] = r;
      T.push(a, b, c);
    }
  }
  const neck = rig.rest[NECK].y, cloth = (v: number) => S[v] <= 6 && S[v] !== 5;
  const grid = new Map<number, number[]>();
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2];
    if (!cloth(a) || !cloth(b) || !cloth(c) || Math.min(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]) > neck + OUT) continue;
    const lo = [0, 1, 2].map((j) => Math.floor(Math.min(P[a * 3 + j], P[b * 3 + j], P[c * 3 + j]) / CELL));
    const hi = [0, 1, 2].map((j) => Math.floor(Math.max(P[a * 3 + j], P[b * 3 + j], P[c * 3 + j]) / CELL));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const k = key(x, y, z), l = grid.get(k);
      if (l) l.push(t); else grid.set(k, [t]);
    }
  }
  const share = (v: number, f: (b: number) => boolean) => { let s = 0; for (let c = 0; c < 4; c++) if (f(B[v * 4 + c])) s += W[v * 4 + c]; return s; };
  const armOf = new Float32Array(total), isle = new Int32Array(total);
  for (let v = 0; v < total; v++) { armOf[v] = share(v, isArm); isle[v] = root(v); }
  const stamp = new Int32Array(T.length / 3).fill(-1);
  const hit = { t: -1, d: 0, u: 0, v: 0 };
  const ray = (o: number, dx: number, dy: number, dz: number, arm: number, stampId: number) => {
    const x = P[o * 3], y = P[o * 3 + 1], z = P[o * 3 + 2], own = isle[o];
    hit.t = -1; hit.d = 9;
    let i = Math.floor((x - dx * IN) / CELL), j = Math.floor((y - dy * IN) / CELL), k = Math.floor((z - dz * IN) / CELL);
    const si = dx > 0 ? 1 : -1, sj = dy > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    const ti = CELL / Math.max(Math.abs(dx), 1e-6), tj = CELL / Math.max(Math.abs(dy), 1e-6), tk = CELL / Math.max(Math.abs(dz), 1e-6);
    let mi = -IN + Math.max(0, ((i + (si > 0 ? 1 : 0)) * CELL - x + dx * IN) * si) / Math.max(Math.abs(dx), 1e-6);
    let mj = -IN + Math.max(0, ((j + (sj > 0 ? 1 : 0)) * CELL - y + dy * IN) * sj) / Math.max(Math.abs(dy), 1e-6);
    let mk = -IN + Math.max(0, ((k + (sk > 0 ? 1 : 0)) * CELL - z + dz * IN) * sk) / Math.max(Math.abs(dz), 1e-6);
    for (let at = -IN; at <= OUT && (hit.t < 0 || hit.d < 0); ) {
      const l = grid.get(key(i, j, k));
      if (mi <= mj && mi <= mk) { at = mi; mi += ti; i += si; } else if (mj <= mk) { at = mj; mj += tj; j += sj; } else { at = mk; mk += tk; k += sk; }
      if (!l) continue;
      for (const t of l) {
        if (stamp[t / 3] === stampId) continue;
        stamp[t / 3] = stampId;
        const a = T[t], b = T[t + 1], c = T[t + 2];
        if (isle[a] === own || Math.abs(armOf[a] - arm) > 0.5) continue;
        const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
        const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az, e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = x - ax, sy = y - ay, sz = z - az, u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dy * qy + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (d < -IN || d > OUT || Math.abs(d) >= Math.abs(hit.d) || N[a * 3] * dx + N[a * 3 + 1] * dy + N[a * 3 + 2] * dz < 0.2) continue;
        hit.t = t; hit.d = d; hit.u = u; hit.v = v;
      }
    }
    return hit.t >= 0;
  };

  const used = new Uint8Array(total);
  for (const v of T) used[v] = 1;
  const cover = new Float32Array(total * 4).fill(-1), count = new Map<number, [number, number]>();
  let stampId = 0;
  for (let v = 0; v < total; v++) {
    if (!used[v] || (S[v] !== SKIN && S[v] !== 4)) continue;
    const r = isle[v];
    let k = count.get(r);
    if (!k) count.set(r, (k = [0, 0]));
    k[0]++;
    if (P[v * 3 + 1] > neck - 0.12 || share(v, isHand) > 0.5) continue;
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], arm = armOf[v];
    if (!ray(v, nx, ny, nz, arm, stampId++)) continue;
    cover[v * 4] = hit.t; cover[v * 4 + 1] = hit.d; cover[v * 4 + 2] = hit.u; cover[v * 4 + 3] = hit.v;
    k[1]++;
  }
  const skinOf = new Map<number, number>(), all = new Map<number, number>();
  for (let v = 0; v < total; v++) if (used[v]) { const r = isle[v]; skinOf.set(r, (skinOf.get(r) ?? 0) + (S[v] === SKIN ? 1 : 0)); all.set(r, (all.get(r) ?? 0) + 1); }
  const scrap = (r: number) => { const k = count.get(r), n = all.get(r)!; return !!k && k[0] === n && (skinOf.get(r) ?? 0) > n * 0.5 && k[1] >= n * 0.98; };
  const whole = new Set([...count.keys()].filter(scrap));
  for (const r of whole) count.get(r)![1] = 0;
  for (let v = 0; v < total; v++) {
    const r = isle[v];
    if (cover[v * 4] < 0 || !whole.has(r)) continue;
    const nx = N[v * 3], ny = N[v * 3 + 1], nz = N[v * 3 + 2], arm = armOf[v];
    const ux = Math.abs(ny) < 0.9 ? -nz : 0, uy = Math.abs(ny) < 0.9 ? 0 : -nz, uz = Math.abs(ny) < 0.9 ? nx : ny;
    const ul = Math.hypot(ux, uy, uz) || 1, ax = ux / ul, ay = uy / ul, az = uz / ul;
    const bx = ny * az - nz * ay, by = nz * ax - nx * az, bz = nx * ay - ny * ax;
    let around = 0;
    for (let q = 0; q < 4 && around < 3; q++) {
      const s = q < 2 ? 1 : -1, dx = nx + 0.5 * s * (q & 1 ? bx : ax), dy = ny + 0.5 * s * (q & 1 ? by : ay), dz = nz + 0.5 * s * (q & 1 ? bz : az), l = Math.hypot(dx, dy, dz);
      if (ray(v, dx / l, dy / l, dz / l, arm, stampId++)) around++;
      else if (q - around >= 1) break;
    }
    if (around >= 3) count.get(r)![1]++;
  }
  const gone = new Set([...whole].filter(scrap));

  const nb = new Map<number, number[]>();
  for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = weld[T[t + e]], b = weld[T[t + ((e + 1) % 3)]];
    if (S[a] !== SKIN && S[b] !== SKIN) continue;
    let l = nb.get(a); if (!l) nb.set(a, (l = [])); l.push(b);
    l = nb.get(b); if (!l) nb.set(b, (l = [])); l.push(a);
  }
  const depth = new Float32Array(total);
  const queue: number[] = [];
  const covered = new Uint8Array(total);
  for (let v = 0; v < total; v++) if (cover[v * 4] >= 0) covered[weld[v]] = 1;
  depth.fill(1);
  for (const v of nb.keys()) if (!covered[v]) { depth[v] = 0; queue.push(v); }
  for (let h = 0; h < queue.length; h++) {
    const a = queue[h];
    for (const b of nb.get(a) ?? []) {
      const d = depth[a] + Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      if (d < depth[b] && d < 0.08) { depth[b] = d; queue.push(b); }
    }
  }

  const acc = new Float32Array(NB);
  let moved = 0;
  for (const s of skins) {
    let dropped = false;
    for (let i = 0; i < s.n; i++) {
      const v = s.at + i;
      if (gone.has(isle[v])) { dropped = true; moved++; continue; }
      const t = cover[v * 4];
      if (t < 0 || S[v] !== SKIN) continue;
      const d = cover[v * 4 + 1], u = cover[v * 4 + 2], w = cover[v * 4 + 3], e = sm(0.02, 0.07, depth[weld[v]]);
      const push = Math.max(0, ROOM - d) * e;
      for (let j = 0; j < 3; j++) s.P[i * 3 + j] -= N[v * 3 + j] * push;
      acc.fill(0);
      for (let c = 0; c < 4; c++) {
        acc[B[v * 4 + c]] += W[v * 4 + c] * (1 - e);
        acc[B[T[t] * 4 + c]] += W[T[t] * 4 + c] * (1 - u - w) * e;
        acc[B[T[t + 1] * 4 + c]] += W[T[t + 1] * 4 + c] * u * e;
        acc[B[T[t + 2] * 4 + c]] += W[T[t + 2] * 4 + c] * w * e;
      }
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        let best = 0;
        for (let q = 1; q < NB; q++) if (acc[q] > acc[best]) best = q;
        s.B[i * 4 + c] = best; s.W[i * 4 + c] = acc[best]; sum += acc[best]; acc[best] = 0;
      }
      if (sum > 0) for (let c = 0; c < 4; c++) s.W[i * 4 + c] /= sum;
      moved++;
    }
    if (!dropped) continue;
    const I = s.g.index!.array, keep: number[] = [];
    for (let t = 0; t + 2 < I.length; t += 3) if (!gone.has(isle[s.at + I[t]])) keep.push(I[t], I[t + 1], I[t + 2]);
    s.g.setIndex(new BufferAttribute(I instanceof Uint32Array ? Uint32Array.from(keep) : Uint16Array.from(keep), 1));
  }
  return moved;
}
