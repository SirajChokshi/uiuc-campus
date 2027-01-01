import * as THREE from 'three/webgpu';
import type { Steps } from '../../interiors/hero-pace.ts';
import type { HeroSpec } from '../../interiors/hero-spec.ts';
import { isIndoor, isSeated } from '../climb/indoor/names.ts';

type Person = HeroSpec['people'][number];

export const AHEAD = [0.25, 0.35, 0.45, 0.55, 0.65, 0.75];
export const ACROSS = [-0.14, 0, 0.14];
const PER = AHEAD.length * ACROSS.length;
const FROM = 0.55, TO = 1.6, CELL = 1, CHUNK = 30000;

export type Reading = number[][];
export interface Surface { top: number; edge: number }

interface Seen { hits: Reading; owed: Set<string>; done: Set<string> }
const seen = new WeakMap<Person, Seen>();

export function readingOf(p: Person): Reading | undefined {
  const s = seen.get(p);
  return s && !s.owed.size ? s.hits : undefined;
}

export function surfaceIn(r: Reading, lift: number, lo: number, hi: number, far: number): Surface | null {
  const hs = r.map((l) => l.map((h) => h - lift));
  const at = (k: number, y: number) => hs[k].some((h) => Math.abs(h - y) <= 0.025);
  const on = (k: number, y: number) => hs[k].some((h) => h >= y - 0.03 && h <= y + 0.25);
  const cands = [...new Set(hs.flat().filter((y) => y >= lo && y <= hi + 0.08).map((y) => Math.round(y * 100)))].sort((a, b) => a - b).map((y) => y / 100);
  const count = cands.map((y) => hs.reduce((n, _, k) => n + (at(k, y) ? 1 : 0), 0));
  const most = Math.max(0, ...count.filter((_, i) => cands[i] >= lo && cands[i] <= hi));
  if (most < 3) return null;
  const broad = (i: number) => count[i] >= Math.max(3, most * 0.6);
  const mean = (y: number) => { const l = hs.flatMap((q) => { const h = q.filter((v) => Math.abs(v - y) <= 0.025); return h.length ? [Math.max(...h)] : []; }); return l.reduce((t, v) => t + v, 0) / l.length; };
  const under = mean(cands[cands.findIndex((y, i) => y >= lo && broad(i))]);
  const up = cands.findLast((y, i) => y > under + 0.015 && y <= under + 0.08 && broad(i));
  const top = up === undefined ? under : mean(up);
  if (top > hi + 0.01) return null;
  const row = (i: number) => ACROSS.reduce((n, _, j) => n + (on(i * ACROSS.length + j, top) ? 1 : 0), 0);
  const i = AHEAD.findIndex((_, k) => row(k) >= 2);
  if (i < 0) return null;
  const edge = AHEAD[i] - 0.05;
  if (edge > far) return null;
  return i + 2 < AHEAD.length && row(i + 1) >= 2 && row(i + 2) >= 2 ? { top, edge } : null;
}

const UNIT = new Map<unknown, number>([[Int16Array, 1 / 32767], [Uint16Array, 1 / 65535], [Int8Array, 1 / 127], [Uint8Array, 1 / 255]]);
interface Probe { x: number; y: number; z: number; hits: number[] }

function solid(m: THREE.Mesh) {
  const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
  if (!mat || !mat.visible || !mat.colorWrite) return false;
  return !(mat.transparent || mat.depthWrite === false) || /glass|glaz/i.test(mat.name);
}

export function* readAhead(spots: readonly { at: readonly [number, number]; y: number; yaw: number }[], meshes: readonly THREE.Mesh[]): Steps<Reading[]> {
  const probes: Probe[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of spots) {
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    for (const f of AHEAD) for (const r of ACROSS) {
      const x = p.at[0] + fx * f - fz * r, z = p.at[1] + fz * f + fx * r;
      probes.push({ x, y: p.y, z, hits: [] });
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      y0 = Math.min(y0, p.y + FROM); y1 = Math.max(y1, p.y + TO);
    }
  }
  if (!probes.length) return [];
  const W = Math.floor((x1 - x0) / CELL) + 1, D = Math.floor((z1 - z0) / CELL) + 1, S = W + 1;
  const grid: (Probe[] | undefined)[] = new Array(W * D), sum = new Int32Array(S * (D + 1));
  for (const q of probes) (grid[Math.floor((q.z - z0) / CELL) * W + Math.floor((q.x - x0) / CELL)] ??= []).push(q);
  for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) sum[(j + 1) * S + i + 1] = (grid[j * W + i] ? 1 : 0) + sum[j * S + i + 1] + sum[(j + 1) * S + i] - sum[j * S + i];
  const any = (i0: number, j0: number, i1: number, j1: number) => sum[(j1 + 1) * S + i1 + 1] - sum[j0 * S + i1 + 1] - sum[(j1 + 1) * S + i0] + sum[j0 * S + i0] > 0;

  let v = new Float64Array(3 * 4096);
  const M = new THREE.Matrix4(), N = new THREE.Matrix4(), box = new THREE.Box3();
  let owed = 0;
  for (const mesh of meshes) {
    const G = mesh.geometry, P = G?.attributes.position as THREE.InterleavedBufferAttribute | undefined, ix = G?.index?.array;
    if (!P?.array?.length || (G.index && !ix?.length) || !solid(mesh)) continue;
    if (!G.boundingBox) G.computeBoundingBox();
    const im = mesh as THREE.InstancedMesh, n = P.count, end = ix ? ix.length : n;
    const raw = P.array, st = P.isInterleavedBufferAttribute ? P.data.stride : P.itemSize, o = P.isInterleavedBufferAttribute ? P.offset : 0;
    const k = (P.normalized ? UNIT.get(raw.constructor) : 1) ?? 0;
    for (let c = 0, copies = im.isInstancedMesh ? im.count : 1; c < copies; c++) {
      if (im.isInstancedMesh) { im.getMatrixAt(c, N); M.multiplyMatrices(mesh.matrixWorld, N); } else M.copy(mesh.matrixWorld);
      box.copy(G.boundingBox!).applyMatrix4(M);
      if (box.max.y < y0 || box.min.y > y1 || box.max.x < x0 || box.min.x > x1 || box.max.z < z0 || box.min.z > z1) continue;
      if (!any(Math.max(0, Math.floor(box.min.x - x0)), Math.max(0, Math.floor(box.min.z - z0)), Math.min(W - 1, Math.floor(box.max.x - x0)), Math.min(D - 1, Math.floor(box.max.z - z0)))) continue;
      if (v.length < n * 3) v = new Float64Array(n * 3);
      const e = M.elements, m0 = e[0] * k, m1 = e[1] * k, m2 = e[2] * k, m4 = e[4] * k, m5 = e[5] * k, m6 = e[6] * k, m8 = e[8] * k, m9 = e[9] * k, m10 = e[10] * k, tx = e[12] - x0, ty = e[13], tz = e[14] - z0;
      if (k) for (let i = 0, j = 0, q = o; i < n; i++, j += 3, q += st) {
        const x = raw[q], y = raw[q + 1], z = raw[q + 2];
        v[j] = m0 * x + m4 * y + m8 * z + tx; v[j + 1] = m1 * x + m5 * y + m9 * z + ty; v[j + 2] = m2 * x + m6 * y + m10 * z + tz;
      } else for (let i = 0, j = 0; i < n; i++, j += 3) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        v[j] = e[0] * x + e[4] * y + e[8] * z + tx; v[j + 1] = e[1] * x + e[5] * y + e[9] * z + ty; v[j + 2] = e[2] * x + e[6] * y + e[10] * z + tz;
      }
      owed += n;
      for (let from = 0; from < end; from += CHUNK) {
        if (owed >= CHUNK) { owed = 0; yield; }
        const to = Math.min(end, from + CHUNK);
        owed += to - from;
        scan(v, ix ?? null, from, to);
      }
    }
  }
  return spots.map((_, i) => probes.slice(i * PER, (i + 1) * PER).map((q) => q.hits));

  function scan(v: Float64Array, ix: ArrayLike<number> | null, from: number, to: number) {
    const wx = x1 - x0, wz = z1 - z0;
    for (let t = from; t + 2 < to; t += 3) {
      const a = (ix ? ix[t] : t) * 3, b = (ix ? ix[t + 1] : t + 1) * 3, c = (ix ? ix[t + 2] : t + 2) * 3;
      const ay = v[a + 1], by = v[b + 1], cy = v[c + 1];
      if ((ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue;
      const ax = v[a], bx = v[b], cx = v[c];
      const lx = ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx, hx = ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx;
      if (hx < 0 || lx > wx) continue;
      const az = v[a + 2], bz = v[b + 2], cz = v[c + 2];
      const lz = az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz, hz = az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz;
      if (hz < 0 || lz > wz) continue;
      const i0 = lx < 0 ? 0 : Math.floor(lx), i1 = Math.min(W - 1, Math.floor(hx)), j0 = lz < 0 ? 0 : Math.floor(lz), j1 = Math.min(D - 1, Math.floor(hz));
      if (i0 === i1 && j0 === j1 ? !grid[j0 * W + i0] : !any(i0, j0, i1, j1)) continue;
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-10) continue;
      const ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy), wide = (i1 - i0 + 1) * (j1 - j0 + 1) > probes.length;
      for (let j = wide ? 0 : j0; j <= (wide ? 0 : j1); j++) for (let i = wide ? 0 : i0; i <= (wide ? 0 : i1); i++) {
        const cell = wide ? probes : grid[j * W + i];
        if (!cell) continue;
        for (const q of cell) {
          const qx = q.x - x0, qz = q.z - z0;
          if (qx < lx || qx > hx || qz < lz || qz > hz || hy < q.y + FROM || ly > q.y + TO) continue;
          const u = ((bz - cz) * (qx - cx) + (cx - bx) * (qz - cz)) / den, w = ((cz - az) * (qx - cx) + (ax - cx) * (qz - cz)) / den;
          if (u < -1e-9 || w < -1e-9 || u + w > 1 + 1e-9) continue;
          const h = u * ay + w * by + (1 - u - w) * cy - q.y;
          if (h >= FROM && h <= TO && !q.hits.some((g) => Math.abs(g - h) < 0.005)) q.hits.push(h);
        }
      }
    }
  }
}

const may = (a: string) => isSeated(a) || isIndoor(a) || a === 'idle' || a === 'interact';

export function* measureTables(spec: Pick<HeroSpec, 'people' | 'parts'>, meshes: readonly THREE.Mesh[], part?: { path: string; maps?: Record<string, string> }): Steps {
  const parts = part ? spec.parts ?? [] : [];
  const id = parts.find((q) => [q.map, ...Object.values(q.mapLod)].some((k) => part!.maps?.[k] === part!.path))?.id ?? '';
  const who = spec.people.filter((p) => may(p.anim) && !seen.get(p)?.done.has(id));
  if (!who.length) return;
  const got = yield* readAhead(who, meshes);
  who.forEach((p, i) => {
    let s = seen.get(p);
    if (!s) seen.set(p, (s = { hits: got[i], owed: new Set(parts.length ? ['', ...parts.filter((q) => q.levels.includes(p.level)).map((q) => q.id)] : []), done: new Set() }));
    else if (!s.done.has(id)) got[i].forEach((l, k) => s!.hits[k].push(...l));
    s.done.add(id); s.owed.delete(id);
  });
}
