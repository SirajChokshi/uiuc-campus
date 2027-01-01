import type * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import type { PortalDoor } from '../../core/portals.ts';

export const CELL = 0.1, COLS = 72, ROWS = 38, Y0 = 0.2;
export const NONE = -Infinity;

export interface Relief { z: Float32Array;   m: Uint8Array; near: number; far: number }

export const relief = (near: number, far: number): Relief => ({ z: new Float32Array(COLS * ROWS).fill(NONE), m: new Uint8Array(COLS * ROWS), near, far });

export function fill(R: Relief, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, m: number) {
  ax = ax / CELL + COLS / 2; bx = bx / CELL + COLS / 2; cx = cx / CELL + COLS / 2;
  const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(COLS - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
  if (x0 > x1) return;
  ay = (ay - Y0) / CELL; by = (by - Y0) / CELL; cy = (cy - Y0) / CELL;
  const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(ROWS - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
  if (y0 > y1) return;
  const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(den) < 1e-9) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const px = x + 0.5, py = y + 0.5, u = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, v = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const z = u * az + v * bz + w * cz, j = y * COLS + x;
    if (z >= R.far && z <= R.near && z > R.z[j]) { R.z[j] = z; R.m[j] = m; }
  }
}

const OUTSIDE = /^(landmarks|heroes|buildings:|signage:|hero:|landmark:|home:)/;
const SKIP = /shadow|proxy|collid|collision|decal|mat_decal|stain|grime|puddle/i;

export function measure(scene: THREE.Object3D, d: PortalDoor, inside: THREE.Object3D | null | undefined, near: number, far: number, budget = 1.5e6): Relief | null {
  if (inside) { inside.parent?.updateWorldMatrix(true, false); inside.updateMatrixWorld(true); }
  const R = relief(near, far), [fx, fz] = yawForward(d.yaw), roots = inside ? [inside] : scene.children.filter((o) => OUTSIDE.test(o.name) && !/collision|far/.test(o.name));
  let tris = 0;
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || tris > budget) return;
    for (const k of o.children) walk(k);
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.BatchedMesh).isBatchedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return;
    const g = mesh.geometry, P = g?.attributes?.position as THREE.BufferAttribute | undefined;
    if (!P?.array?.length || SKIP.test(o.name)) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const e = o.matrixWorld.elements, B = g.boundingBox!;
    const ox = e[12] - d.at[0], oz = e[14] - d.at[1];
    const X = [-fz * e[0] + fx * e[2], -fz * e[4] + fx * e[6], -fz * e[8] + fx * e[10], -fz * ox + fx * oz];
    const Y = [e[1], e[5], e[9], e[13] - d.y];
    const Z = [-(fx * e[0] + fz * e[2]), -(fx * e[4] + fz * e[6]), -(fx * e[8] + fz * e[10]), -(fx * ox + fz * oz)];
    const reach = (A: number[], lo: number, hi: number) => {
      const c = [B.min.x, B.min.y, B.min.z], h = [B.max.x, B.max.y, B.max.z];
      let a = A[3], b = A[3];
      for (let i = 0; i < 3; i++) { const p = A[i] * c[i], q = A[i] * h[i]; a += Math.min(p, q); b += Math.max(p, q); }
      return b >= lo && a <= hi;
    };
    const half = (COLS * CELL) / 2;
    if (!reach(X, -half, half) || !reach(Y, Y0, Y0 + ROWS * CELL) || !reach(Z, far, near)) return;
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[];
    const I = g.index, ia = I?.array, total = I ? I.count : P.count;
    if (I && !ia?.length) return;
    tris += total / 3;
    const groups = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const plain = !P.normalized && P.itemSize === 3 && P.array instanceof Float32Array && !(P as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (P.array as Float32Array) : null;
    const v = new Float64Array(9);
    for (const G of groups) {
      const mat = mats[G.materialIndex ?? 0];
      if (!mat || mat.visible === false || mat.colorWrite === false) continue;
      const nm = `${mat.name} ${o.name}`;
      if (SKIP.test(nm)) continue;
      const glassy = /glass|glaz|window/i.test(nm), see = (mat.transparent && mat.opacity < 0.95) || (mat as THREE.MeshPhysicalMaterial).transmission > 0.3;
      if (mat.transparent && !glassy && mat.opacity < 0.3) continue;
      const kind = see ? 3 : /wood|oak|walnut|mahogany|timber/i.test(nm) ? 1 : glassy ? 2 : 0;
      const s0 = Math.max(G.start, g.drawRange.start), s1 = Math.min(total, G.start + G.count, g.drawRange.start + g.drawRange.count);
      for (let i = s0; i + 2 < s1; i += 3) {
        let behind = 0, front = 0;
        for (let k = 0; k < 3; k++) {
          const n = ia ? ia[i + k] : i + k, x = plain ? plain[n * 3] : P.getX(n), y = plain ? plain[n * 3 + 1] : P.getY(n), z = plain ? plain[n * 3 + 2] : P.getZ(n);
          const zz = Z[0] * x + Z[1] * y + Z[2] * z + Z[3];
          if (zz < far) behind++; else if (zz > near) front++;
          v[k * 3] = X[0] * x + X[1] * y + X[2] * z + X[3]; v[k * 3 + 1] = Y[0] * x + Y[1] * y + Y[2] * z + Y[3]; v[k * 3 + 2] = zz;
        }
        if (behind === 3 || front === 3) continue;
        fill(R, v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], kind);
      }
    }
  };
  for (const r of roots) if (r.parent?.visible !== false) walk(r);
  return tris > budget ? null : R;
}

const row = (y: number) => Math.max(0, Math.min(ROWS - 1, Math.floor((y - Y0) / CELL)));
const mid = (x: number) => (x + 0.5 - COLS / 2) * CELL;
function median(a: number[]) { if (!a.length) return NONE; a.sort((p, q) => p - q); return a[a.length >> 1]; }

export interface Seat { x: number; z: number; width?: number; height?: number; finish?: 'wood' | 'glass'; framed: boolean; clear?: boolean }

export function readSeat(R: Relief, toward: number, width: number, shift = true): Seat | null {
  const col: number[] = [];
  for (let x = 0; x < COLS; x++) { const a: number[] = []; for (let y = row(1.0); y <= row(1.8); y++) if (R.z[y * COLS + x] > NONE) a.push(R.z[y * COLS + x]); col.push(a.length > 3 ? median(a) : NONE); }
  const around = (c: number, r: number) => col.slice(Math.max(0, c - r), c + r + 1).filter((z) => z > NONE);
  const c0 = COLS / 2, here = median(around(c0, 6));
  let found: { a: number; b: number; z: number } | null = null, cost = Infinity;
  if (shift) for (let seed = 12; seed < COLS - 12; seed++) {
    const z0 = col[seed];
    if (!(z0 > NONE) || (here > NONE && z0 > here + 0.6)) continue;
    if (col[seed - 1] >= z0 - 0.02 && seed % 4) continue;
    const floor = z0, open = (x: number) => col[x] <= floor + 0.1 && col[x] > floor - 0.8;
    const grow = (x: number, s: number) => { for (;;) { let n = 1; while (n <= 3 && !open(x + s * n)) n++; const q = x + s * n; if (q < 0 || q >= COLS || !open(q)) return x; x = q; } };
    const a = grow(seed, -1), b = grow(seed, 1);
    const w = (b - a + 1) * CELL;
    if (w < 0.9 || w > 5.5 || a < 2 || b > COLS - 3) continue;
    if (!(col[a - 1] > floor + 0.07) || !(col[b + 1] > floor + 0.07)) continue;
    const c = (a + b) >> 1, low = median([-3, 0, 3].map((k) => R.z[row(0.55) * COLS + c + k]).filter((z) => z > NONE));
    if (!(Math.abs(low - floor) < 0.35 || low > floor)) continue;
    const off = Math.abs(mid(c)) + (here > NONE ? Math.max(0, floor - here) * 4 : 0);
    if (Math.abs(mid(c)) > Math.max(1.2, w / 2)) continue;
    if (off < cost) { cost = off; found = { a, b, z: floor }; }
  }
  const a = found?.a ?? c0 - 4, b = found?.b ?? c0 + 3;
  const cells: number[] = [], n = [0, 0, 0, 0];
  for (let y = row(0.6); y <= row(2.0); y++) for (let x = a; x <= b; x++) { const j = y * COLS + x; if (R.z[j] > NONE) { cells.push(R.z[j]); n[R.m[j]]++; } }
  if (cells.length < (b - a + 1) * 6) return found || here === NONE ? null : { x: 0, z: here, framed: false };
  const z = median(cells), share = cells.length, finish = n[1] / share > 0.25 ? 'wood' as const : (n[2] + n[3]) / share > 0.3 ? 'glass' as const : undefined;
  const clear = n[3] / share > 0.3;
  if (!found) return { x: 0, z, finish, clear, framed: false };
  const span = (b - a + 1) * CELL, c = mid((a + b) / 2);
  let top = row(1.9);
  const cols = [a + 2, (a + b) >> 1, b - 2];
  while (top < ROWS - 1 && cols.filter((x) => [0, 1, 2].some((k) => R.z[Math.min(ROWS - 1, top + k) * COLS + x] < z + 0.1)).length >= 2) top++;
  const h = Y0 + top * CELL;
  const height = h >= 1.95 && top < ROWS - 1 ? Math.min(h, 2.9) : undefined;
  if (span <= 2.7) return { x: c, z, width: span, height, finish, clear, framed: true };
  const w = Math.min(width, 2.2), room = (span - w) / 2;
  return { x: c + (room < 0.8 ? 0 : Math.max(-room, Math.min(room, toward * 0.5 - c))), z, width: w, finish, clear, framed: false };
}

export type Seated = PortalDoor & { seated?: 'framed' | 'plain' | 'measured' };

export function seatDoor(scene: THREE.Object3D, d: PortalDoor, from: { x: number; z: number }, inside: THREE.Object3D | null, keep: boolean, own = false): Seated {
  const [fx, fz] = yawForward(d.yaw), dx = from.x - d.at[0], dz = from.z - d.at[1];
  const toward = -fz * dx + fx * dz, stand = -(fx * dx + fz * dz);
  if (d.placed) return { ...d, seated: 'framed' };
  const R = inside ? measure(scene, d, inside, Math.min(1.2, Math.max(0.5, stand - 0.3)), -3) : measure(scene, d, null, 0.8, -7);
  const side = Math.max(-1.5, Math.min(1.5, toward));
  let s = R && readSeat(R, side, d.width);
  if (!s || !shiftOk(s, inside)) return d;
  if (keep) {
    const fits = s.framed && !!s.width && Math.abs(s.width - d.width) < 0.35 && Math.abs(s.x) < 0.6;
    s = { ...((fits ? s : readSeat(R!, side, d.width, false)) ?? s), framed: fits || own };
  }
  const at: XZ = [d.at[0] - fz * s.x - fx * s.z, d.at[1] + fx * s.x - fz * s.z];
  const r: Seated = { ...d, at, seated: s.framed ? 'framed' : 'plain' };
  r.clear ??= !!s.clear;
  if (keep) return r;
  if (s.width) { r.width = s.width; if (d.kind !== 'sliding') r.leaves = s.width > 1.45 ? 2 : 1; }
  if (s.height) r.height = s.height;
  if (s.finish === 'wood' && d.kind !== 'sliding' && d.kind !== 'open') r.finish = 'glazed_wood';
  if (s.finish === 'glass' && d.kind !== 'open') r.finish = 'glass';
  if (d.kind === 'swing' || d.kind === 'double' || d.kind === 'glass') r.kind = r.finish === 'glass' ? 'glass' : r.leaves === 2 ? 'double' : 'swing';
  return r;
}
const shiftOk = (s: Seat, inside: unknown) => !inside || (Math.abs(s.x) < 1.6 && Math.abs(s.z) < 2);

export function glazedThrough(R: Relief, width: number, height: number) {
  let all = 0, clear = 0;
  for (let y = row(0.6); y <= row(Math.min(2, height - 0.2)); y++) for (let x = 0; x < COLS; x++) {
    const j = y * COLS + x;
    if (Math.abs(mid(x)) > width * 0.4 || !(R.z[j] > NONE)) continue;
    all++; if (R.m[j] === 3) clear++;
  }
  return all > 20 && clear / all > 0.3;
}

export function leavesAt(R: Relief, width: number, height: number, depth = 0.35): number | null {
  const cells: number[] = [];
  let all = 0, hit = 0;
  for (let y = row(0.5); y <= row(Math.min(2.2, height - 0.2)); y++) for (let x = 0; x < COLS; x++) {
    if (Math.abs(mid(x)) > width / 2 - 0.1) continue;
    const z = R.z[y * COLS + x];
    all++;
    if (Math.abs(z) <= depth) { hit++; cells.push(z); }
  }
  return all && hit / all >= 0.4 ? median(cells) : null;
}

export function seatModelled(scene: THREE.Object3D, d: PortalDoor, from: { x: number; z: number }, model: THREE.Object3D | null, measured: boolean, sure = true): Seated | null {
  if (!measured) return null;
  if (d.kind === 'open') return seatDoor(scene, d, from, null, true, true);
  if (!d.placed) return { ...seatDoor(scene, d, from, null, true, true), seated: 'framed' };
  if (d.width < 0.75 || d.height < 1.85 || d.width > 4) return null;
  const R = measure(scene, d, model, 0.6, -0.6, 3e6), z = R && leavesAt(R, d.width, d.height);
  if (!sure && z === null) return null;
  const by = z === null || Math.abs(z) < 0.08 ? 0 : z;
  const [fx, fz] = yawForward(d.yaw);
  return {
    ...d, at: [d.at[0] - fx * by, d.at[1] - fz * by], seated: 'measured',
    ...(R && d.clear === undefined && { clear: glazedThrough(R, d.width, d.height) }),
  };
}
