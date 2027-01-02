
import * as THREE from 'three/webgpu';
import { keepPlain } from '../../../../core/slim/geometry.ts';

const SIGN = /^emissive_elevator_floor/;
const ROWS = 4, ROW = 96 / 512, SIDE = 384 / 512, KEY = 64 / 512;

interface Face { uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; from: Float32Array; rows: Int8Array; keys: Int8Array; lit: Int8Array; shown: string }

export class Indicators {
  private faces: Face[] = [];
  private levels: readonly number[];
  constructor(root: THREE.Object3D, levels: readonly number[]) {
    this.levels = levels;
    if (levels.length > ROWS) return;
    const seen = new Set<THREE.BufferGeometry>();
    root.traverse((o) => {
      const m = o as THREE.Mesh, g = m.geometry;
      if (!m.isMesh || !g || seen.has(g) || Array.isArray(m.material) || !SIGN.test(m.material.name)) return;
      const uv = g.attributes.uv as Face['uv'] | undefined;
      if (!uv) return;
      seen.add(g);
      keepPlain((uv as THREE.InterleavedBufferAttribute).data ?? (uv as THREE.BufferAttribute));
      const from = new Float32Array(uv.count * 2), rows = new Int8Array(uv.count).fill(-1), keys = new Int8Array(uv.count).fill(-1), lit = new Int8Array(uv.count);
      for (let i = 0; i < uv.count; i++) { from[i * 2] = uv.getX(i); from[i * 2 + 1] = uv.getY(i); }
      const idx = g.index, n = idx ? idx.count : uv.count, at = (k: number) => (idx ? idx.getX(k) : k);
      for (let k = 0; k + 2 < n; k += 3) {
        const t = [at(k), at(k + 1), at(k + 2)], u = t.reduce((s, i) => s + from[i * 2], 0) / 3, w = t.reduce((s, i) => s + from[i * 2 + 1], 0) / 3;
        if (u < SIDE && w < ROW * ROWS) for (const i of t) rows[i] = Math.floor(w / ROW);
        else if (u > SIDE && w < KEY * ROWS) for (const i of t) { keys[i] = Math.floor(w / KEY); lit[i] = Math.floor((u - SIDE) / KEY); }
      }
      if (!rows.some((r) => r >= 0)) return;
      this.faces.push({ uv, from, rows, keys, lit, shown: '' });
    });
  }

  show(at: number, to: number) {
    const row = this.levels.indexOf(at), key = this.levels.indexOf(to), shown = `${at}/${to}`;
    if (row < 0) return;
    for (const f of this.faces) {
      if (f.shown === shown) continue;
      f.shown = shown;
      for (let i = 0; i < f.rows.length; i++) {
        const u = f.from[i * 2], v = f.from[i * 2 + 1];
        if (f.rows[i] >= 0) f.uv.setXY(i, u, v + (row - f.rows[i]) * ROW);
        else if (f.keys[i] >= 0) f.uv.setXY(i, u + ((f.keys[i] === key ? 1 : 0) - f.lit[i]) * KEY, v);
      }
      f.uv.needsUpdate = true;
    }
  }

  free() {
    for (const f of this.faces) {
      for (let i = 0; i < f.rows.length; i++) f.uv.setXY(i, f.from[i * 2], f.from[i * 2 + 1]);
      f.uv.needsUpdate = true;
    }
    this.faces = [];
  }
}
