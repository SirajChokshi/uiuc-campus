
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import { isSeated } from '../../characters/climb/indoor/names.ts';
import type { Steps } from '../hero-pace.ts';
import type { HeroSpec } from '../hero-spec.ts';

type Person = HeroSpec['people'][number];

const POSE = 0.45;
const LOW = 0.25, TALL = 0.6, HIGH = 0.9;
const EVEN = 0.06;
const LEVEL = 0.7;
const REACH = 0.08, CELL = 2, CHUNK = 24000;
const UNDER: [number, number][] = [[0, 0], ...Array.from({ length: 8 }, (_, i): [number, number] => [REACH * Math.cos((i * Math.PI) / 4), REACH * Math.sin((i * Math.PI) / 4)])];

const found = new WeakMap<Person, number>();

interface Sitter { p: Person; x: number; y: number; z: number; cols: Float64Array; tops: number[] }
interface Ground { x0: number; z0: number; w: number; d: number; cells: (Sitter[] | undefined)[]; sitters: Sitter[] }

export const seatLift = (p: Person) => { const h = found.get(p); return h === undefined ? 0 : h - POSE; };

function seatOf(tops: number[]) {
  const got = tops.filter((t) => t > 0).sort((a, b) => a - b);
  if (got.length < 6) return undefined;
  const mid = got[got.length >> 1];
  if (mid < TALL || got.filter((t) => t < mid - 0.12).length > 1) return undefined;
  const on = tops.map((t) => Math.abs(t - mid) <= EVEN);
  return on.filter(Boolean).length >= 6 && on.some((o, k) => o && UNDER[k][0] > 0.01) && on.some((o, k) => o && UNDER[k][0] < -0.01) ? mid : undefined;
}

const N = UNDER.length;

function scan(G: Ground, v: Float64Array, ids: ArrayLike<number> | null, from: number, to: number, y0: number, y1: number) {
  const { x0: gx, z0: gz, w: gw, d: gd, cells } = G;
  for (let t = from; t + 2 < to; t += 3) {
    const a = (ids ? ids[t] : t) * 3, b = (ids ? ids[t + 1] : t + 1) * 3, c = (ids ? ids[t + 2] : t + 2) * 3;
    const ay = v[a + 1], by = v[b + 1] - ay, cy = v[c + 1] - ay;
    const lo = ay + Math.min(0, by, cy), hi = ay + Math.max(0, by, cy);
    if (hi < y0 || lo > y1) continue;
    const ax = v[a], az = v[a + 2], bx = v[b] - ax, bz = v[b + 2] - az, cx = v[c] - ax, cz = v[c + 2] - az;
    const x0 = ax + Math.min(0, bx, cx), x1 = ax + Math.max(0, bx, cx), z0 = az + Math.min(0, bz, cz), z1 = az + Math.max(0, bz, cz);
    const i0 = Math.max(0, Math.floor((x0 - gx) / CELL)), i1 = Math.min(gw - 1, Math.floor((x1 - gx) / CELL));
    const j0 = Math.max(0, Math.floor((z0 - gz) / CELL)), j1 = Math.min(gd - 1, Math.floor((z1 - gz) / CELL));
    if (i0 > i1 || j0 > j1 || (i0 === i1 && j0 === j1 && !cells[j0 * gw + i0])) continue;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    if (ny * ny < 1e-16 || ny * ny < LEVEL * LEVEL * (nx * nx + ny * ny + nz * nz)) continue;
    const wide = (i1 - i0 + 1) * (j1 - j0 + 1) > G.sitters.length;
    for (let j = j0; j <= (wide ? j0 : j1); j++) for (let i = i0; i <= (wide ? i0 : i1); i++) {
      const l = wide ? G.sitters : cells[j * gw + i];
      if (!l) continue;
      for (let q = 0; q < l.length; q++) {
        const s = l[q];
        if (s.x + REACH < x0 || s.x - REACH > x1 || s.z + REACH < z0 || s.z - REACH > z1 || lo > s.y + HIGH || hi < s.y + LOW) continue;
        for (let k = 0; k < N; k++) {
          const dx = s.cols[k * 2] - ax, dz = s.cols[k * 2 + 1] - az, u = (dz * cx - dx * cz) / ny, w = (bz * dx - bx * dz) / ny;
          if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
          const h = ay + by * u + cy * w - s.y;
          if (h >= LOW && h <= HIGH && h > s.tops[k]) s.tops[k] = h;
        }
      }
    }
  }
}

function flatten(P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, e: number[], v: Float64Array) {
  const plain = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !P.normalized && P.itemSize === 3 ? P.array : null;
  for (let k = 0, o = 0; k < P.count; k++, o += 3) {
    const x = plain ? plain[o] : P.getX(k), y = plain ? plain[o + 1] : P.getY(k), z = plain ? plain[o + 2] : P.getZ(k);
    v[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
}

export function* measureSeats(people: readonly Person[], meshes: readonly THREE.Mesh[]): Steps {
  const sitters: Sitter[] = [], all = new THREE.Box3(), at = new THREE.Vector3();
  for (const p of people) {
    if (!isSeated(p.anim) || found.has(p)) continue;
    const [x, z] = p.at, [fx, fz] = yawForward(p.yaw);
    sitters.push({ p, x, y: p.y, z, cols: Float64Array.from(UNDER.flatMap(([f, r]) => [x + fx * f - fz * r, z + fz * f + fx * r])), tops: UNDER.map(() => 0) });
    all.expandByPoint(at.set(x - REACH, p.y + LOW, z - REACH)).expandByPoint(at.set(x + REACH, p.y + HIGH, z + REACH));
  }
  if (!sitters.length) return;
  const gx = all.min.x, gz = all.min.z, gw = Math.floor((all.max.x - gx) / CELL) + 1, gd = Math.floor((all.max.z - gz) / CELL) + 1;
  const G: Ground = { x0: gx, z0: gz, w: gw, d: gd, cells: new Array(gw * gd), sitters };
  for (const s of sitters) for (let j = Math.floor((s.z - REACH - gz) / CELL); j <= Math.floor((s.z + REACH - gz) / CELL); j++) for (let i = Math.floor((s.x - REACH - gx) / CELL); i <= Math.floor((s.x + REACH - gx) / CELL); i++) (G.cells[j * gw + i] ??= []).push(s);

  const M = new THREE.Matrix4(), I = new THREE.Matrix4(), box = new THREE.Box3();
  let v = new Float64Array(3 * 4096), owed = 0;
  for (const m of meshes) {
    const g = m.geometry, P = g?.attributes.position, ix = g?.index, im = m as THREE.InstancedMesh;
    if (!P?.array || (ix && !ix.array)) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const n = ix ? ix.count : P.count, ids = ix ? ix.array : null;
    for (let c = 0, copies = im.isInstancedMesh ? im.count : 1; c < copies; c++) {
      if (im.isInstancedMesh) { im.getMatrixAt(c, I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
      box.copy(g.boundingBox!).applyMatrix4(M);
      if (!box.intersectsBox(all)) continue;
      let y0 = Infinity, y1 = -Infinity;
      for (const s of sitters) if (s.x + REACH >= box.min.x && s.x - REACH <= box.max.x && s.z + REACH >= box.min.z && s.z - REACH <= box.max.z && s.y + HIGH >= box.min.y && s.y + LOW <= box.max.y) { y0 = Math.min(y0, s.y + LOW); y1 = Math.max(y1, s.y + HIGH); }
      if (y0 > y1) continue;
      if (v.length < P.count * 3) v = new Float64Array(P.count * 3);
      flatten(P, M.elements, v);
      owed += P.count;
      for (let t = 0; t < n; t += CHUNK) {
        if (owed >= CHUNK) { owed = 0; yield; }
        scan(G, v, ids, t, Math.min(n, t + CHUNK), y0, y1);
        owed += Math.min(CHUNK, n - t);
      }
    }
  }
  for (const s of sitters) {
    const h = seatOf(s.tops);
    if (h !== undefined) found.set(s.p, h);
  }
}
