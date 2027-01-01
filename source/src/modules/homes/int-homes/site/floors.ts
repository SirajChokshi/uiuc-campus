import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { NatureService, PlantSpot } from '../../../nature/api.ts';

const LOW = -0.2, HIGH = 1.8;
const HARD = /pav(e|ing|er)|concrete|asphalt|tarmac|gravel|cobble|flagstone|sidewalk|walkway|deck|mulch|soil/i;
const SOFT = /grass|lawn|turf|meadow|roof|glass/i;
export const coversLawn = (name: string) => HARD.test(name) && !SOFT.test(name);

const CELL = 8, RES = 16, TEXEL = CELL / RES;
const SLICE = 2;
const NONE: readonly PlantSpot[] = [];
const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;

interface Cell { i: number; j: number; mask: Uint8Array; spots: PlantSpot[] }

export class Cover {
  private cells = new Map<number, Cell>();
  private dirty = new Set<Cell>();

  fill(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
    if (Math.abs(det) < 1e-9) return;
    const i0 = Math.ceil(Math.min(a.x, b.x, c.x) / TEXEL - 0.5), i1 = Math.floor(Math.max(a.x, b.x, c.x) / TEXEL - 0.5);
    const j0 = Math.ceil(Math.min(a.z, b.z, c.z) / TEXEL - 0.5), j1 = Math.floor(Math.max(a.z, b.z, c.z) / TEXEL - 0.5);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = (i + 0.5) * TEXEL - a.x, v = (j + 0.5) * TEXEL - a.z;
      const s = (u * (c.z - a.z) - (c.x - a.x) * v) / det, t = ((b.x - a.x) * v - u * (b.z - a.z)) / det;
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
      const ci = Math.floor(i / RES), cj = Math.floor(j / RES), k = key(ci, cj);
      let cell = this.cells.get(k);
      if (!cell) this.cells.set(k, (cell = { i: ci, j: cj, mask: new Uint8Array(RES * RES), spots: [] }));
      const o = (j - cj * RES) * RES + i - ci * RES;
      if (!cell.mask[o]) { cell.mask[o] = 1; this.dirty.add(cell); }
    }
  }

  settle() {
    const changed = [...this.dirty].map((c) => [c.i, c.j] as const);
    for (const cell of this.dirty) {
      const m = cell.mask.slice();
      cell.spots = [];
      for (let v = 0; v < RES; v++) for (let u = 0; u < RES; u++) {
        if (!m[v * RES + u]) continue;
        let w = 1, d = 1;
        while (u + w < RES && m[v * RES + u + w]) w++;
        const full = (r: number) => { for (let q = 0; q < w; q++) if (!m[r * RES + u + q]) return false; return true; };
        while (v + d < RES && full(v + d)) d++;
        for (let r = v; r < v + d; r++) m.fill(0, r * RES + u, r * RES + u + w);
        cell.spots.push({ x: cell.i * CELL + (u + w / 2) * TEXEL, z: cell.j * CELL + (v + d / 2) * TEXEL, yaw: 0, sx: w * TEXEL, sy: 0, sz: d * TEXEL });
      }
    }
    this.dirty.clear();
    return changed;
  }

  near = (x: number, z: number, r: number): readonly PlantSpot[] => {
    let out: PlantSpot[] | undefined;
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      const s = this.cells.get(key(i, j))?.spots;
      if (s) for (const q of s) if (Math.abs(q.x - x) <= r + q.sx / 2 && Math.abs(q.z - z) <= r + q.sz / 2) (out ??= []).push(q);
    }
    return out ?? NONE;
  };
}

export function* readFloors(level: THREE.Object3D, ground: (x: number, z: number) => number, cover: Cover) {
  const out = level.getObjectByName('exterior');
  if (!out) return;
  out.updateWorldMatrix(true, true);
  const list: THREE.Mesh[] = [];
  out.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material | undefined;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !mat || Array.isArray(mat) || mat.transparent || mat.alphaTest > 0) return;
    if (m.geometry.attributes.position && coversLawn(mat.name || m.name)) list.push(m);
  });
  const heights = new Map<number, number>();
  const under = (x: number, z: number) => {
    const i = Math.round(x), j = Math.round(z), k = key(i, j);
    let y = heights.get(k);
    if (y === undefined) heights.set(k, (y = ground(i, j)));
    return y;
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), box = new THREE.Box3();
  for (const m of list) {
    const g = m.geometry, p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count, M = m.matrixWorld.clone();
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox!).applyMatrix4(M);
    let top = under((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
    for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]]) top = Math.max(top, under(x, z));
    top += HIGH + 2;
    for (let t = 0; t + 2 < n; t += 3) {
      if (t % 3000 === 2997) yield;
      a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(M);
      if (a.y > top) continue;
      b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(M);
      c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(M);
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (ny * ny < 1e-8 || ny * ny < 0.72 * (nx * nx + ny * ny + nz * nz)) continue;
      const up = (a.y + b.y + c.y) / 3 - under((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3);
      if (up > LOW && up < HIGH) cover.fill(a, b, c);
    }
  }
}

export function keepLawnOffFloors(ctx: Pick<Ctx, 'geo' | 'services' | 'config'>, homes: readonly { group: THREE.Object3D }[]) {
  const nature: Pick<NatureService, 'keepLawnOff'> | undefined = ctx.services.nature, world = ctx.services.world;
  if (!nature?.keepLawnOff || !homes.length) return;
  const ground = (x: number, z: number) => {
    const t = ctx.geo.height(x, z), g = world?.groundY(x, z, t);
    return g !== undefined && Number.isFinite(g) && Math.abs(g - t) < 1.5 ? g : t;
  };
  const cover = new Cover(), jobs: Generator<void>[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = () => {
    timer = undefined;
    const until = ctx.config.capture ? Infinity : performance.now() + SLICE;
    while (jobs.length) {
      let done = true;
      try { done = !!jobs[0].next().done; } catch (e) { console.warn('[homes] floors', e); }
      if (done) { jobs.shift(); continue; }
      if (performance.now() > until) { timer = setTimeout(work, 16); return; }
    }
    const changed = cover.settle();
    if (changed.length) nature.keepLawnOff!(cover.near, 'home-floors', changed);
  };
  const take = (level: THREE.Object3D) => {
    if (!level.getObjectByName('exterior')) return;
    jobs.push(readFloors(level, ground, cover));
    if (ctx.config.capture) work(); else timer ??= setTimeout(work, 0);
  };
  for (const { group } of homes) {
    group.children.forEach(take);
    group.addEventListener('childadded', ({ child }) => take(child));
  }
}
