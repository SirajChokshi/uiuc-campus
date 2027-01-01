import * as THREE from 'three';

export interface Island { tris: number[]; vol: number; area: number; box: THREE.Box3; open: number; edges: number; clash: number }

export function worldFaces(mesh: THREE.Mesh) {
  const P = mesh.geometry.attributes.position, I = mesh.geometry.index, n = I ? I.count : P.count;
  const pos = new Float32Array(P.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3);
  const flip = mesh.matrixWorld.determinant() < 0, idx = new Uint32Array(n - (n % 3));
  for (let t = 0; t < idx.length; t += 3) {
    idx[t] = I ? I.getX(t) : t;
    idx[t + 1] = I ? I.getX(t + (flip ? 2 : 1)) : t + (flip ? 2 : 1);
    idx[t + 2] = I ? I.getX(t + (flip ? 1 : 2)) : t + (flip ? 1 : 2);
  }
  return { pos, idx };
}

export class Sets {
  up: Int32Array;
  constructor(n: number) { this.up = Int32Array.from({ length: n }, (_, i) => i); }
  find(i: number) { const u = this.up; while (u[i] !== i) { u[i] = u[u[i]]; i = u[i]; } return i; }
  join(a: number, b: number) { const x = this.find(a), y = this.find(b); if (x !== y) this.up[x] = y; }
}

export function welder(per = 1000) {
  const seen = new Map<string, number>();
  return { at: (x: number, y: number, z: number) => { const k = `${Math.round(x * per)},${Math.round(y * per)},${Math.round(z * per)}`; let i = seen.get(k); if (i === undefined) seen.set(k, (i = seen.size)); return i; }, get size() { return seen.size; } };
}

export function islandsOf(pos: Float32Array, idx: Uint32Array, per = 1000): Island[] {
  const w = welder(per), n = pos.length / 3, id = new Int32Array(n);
  for (let i = 0; i < n; i++) id[i] = w.at(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const sets = new Sets(w.size);
  for (let t = 0; t < idx.length; t += 3) { sets.join(id[idx[t]], id[idx[t + 1]]); sets.join(id[idx[t + 1]], id[idx[t + 2]]); }
  const of = new Map<number, Island>(), v = new THREE.Vector3();
  for (let t = 0; t < idx.length; t += 3) {
    const r = sets.find(id[idx[t]]);
    let s = of.get(r);
    if (!s) of.set(r, (s = { tris: [], vol: 0, area: 0, box: new THREE.Box3(), open: 0, edges: 0, clash: 0 }));
    s.tris.push(t / 3);
    for (let k = 0; k < 3; k++) s.box.expandByPoint(v.fromArray(pos, idx[t + k] * 3));
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Vector3(), W = w.size;
  for (const s of of.values()) {
    s.box.getCenter(o);
    const edges = new Map<number, number>();
    for (const f of s.tris) {
      a.fromArray(pos, idx[f * 3] * 3).sub(o); b.fromArray(pos, idx[f * 3 + 1] * 3).sub(o); c.fromArray(pos, idx[f * 3 + 2] * 3).sub(o);
      s.vol += a.dot(v.crossVectors(b, c)) / 6;
      s.area += v.crossVectors(b.sub(a), c.sub(a)).length() / 2;
      for (let k = 0; k < 3; k++) {
        const i = id[idx[f * 3 + k]], j = id[idx[f * 3 + ((k + 1) % 3)]];
        if (i !== j) edges.set(i * W + j, (edges.get(i * W + j) ?? 0) + 1);
      }
    }
    for (const [e, k] of edges) {
      const j = e % W, i = (e - j) / W, back = edges.get(j * W + i) ?? 0;
      if (back && i > j) continue;
      s.edges++;
      if (!back) { if (k === 1) s.open++; else s.clash++; }
    }
  }
  return [...of.values()];
}
