import * as THREE from 'three/webgpu';

const SAMPLES = 7, hs = new Float64Array(SAMPLES), ds = new Float64Array(SAMPLES);

export class Treads {
  tri: Float32Array;
  private job: Generator<void, number[]> | null = null;
  constructor(tri: number[] | Float32Array = []) { this.tri = Float32Array.from(tri); }

  static read(root: THREE.Object3D, box: THREE.Box3): Treads {
    const t = new Treads();
    t.job = gather(root, box);
    return t;
  }
  get done() { return !this.job; }
  work(ms = Infinity) {
    if (!this.job) return true;
    const end = performance.now() + ms;
    do {
      const r = this.job.next();
      if (r.done) { this.tri = Float32Array.from(r.value); this.job = null; return true; }
    } while (performance.now() < end);
    return false;
  }

  below(x: number, z: number, lo: number, hi: number) {
    const T = this.tri;
    let best = NaN;
    for (let i = 0; i < T.length; i += 9) {
      const y = T[i + 1];
      if (y < lo || y > hi || y <= best) continue;
      const ax = T[i], az = T[i + 2], bx = T[i + 3], bz = T[i + 5], cx = T[i + 6], cz = T[i + 8];
      const d1 = (bx - ax) * (z - az) - (bz - az) * (x - ax), d2 = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), d3 = (ax - cx) * (z - cz) - (az - cz) * (x - cx);
      if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) continue;
      best = y;
    }
    return best;
  }

  under(P: ArrayLike<number>, o: number) {
    const l0 = Math.hypot(P[o + 3] - P[o], P[o + 5] - P[o + 2]), l1 = Math.hypot(P[o + 6] - P[o + 3], P[o + 8] - P[o + 5]), len = l0 + l1 || 1;
    for (let i = 0; i < SAMPLES; i++) {
      const s = ((i + 0.5) / SAMPLES) * len, j = s < l0 ? o : o + 3, u = s < l0 ? s / l0 : Math.min(1, (s - l0) / (l1 || 1));
      const x = P[j] + (P[j + 3] - P[j]) * u, y = P[j + 1] + (P[j + 4] - P[j + 1]) * u, z = P[j + 2] + (P[j + 5] - P[j + 2]) * u;
      hs[i] = this.below(x, z, y - 0.5, y + 0.12); ds[i] = Math.abs(y - hs[i]);
    }
    let best = NaN, most = 0;
    for (let i = 0; i < SAMPLES; i++) {
      if (Number.isNaN(hs[i])) continue;
      let w = 0;
      for (let k = 0; k < SAMPLES; k++) if (Math.abs(hs[k] - hs[i]) < 0.03) w += 1 / (0.05 + ds[k]);
      if (w > most) { most = w; best = hs[i]; }
    }
    return best;
  }
}

function* gather(root: THREE.Object3D, box: THREE.Box3): Generator<void, number[]> {
  const out: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
  const bb = new THREE.Box3(), local = new THREE.Box3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), meshes: THREE.Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh, P = m.geometry?.attributes.position, mat = m.material as THREE.Material;
    if (!m.isMesh || !P || Array.isArray(mat) || mat.transparent || mat.colorWrite === false || (m as unknown as { count: number }).count === 0) return;
    if ((P as THREE.BufferAttribute).array ?? (P as THREE.InterleavedBufferAttribute).data?.array) meshes.push(m);
  });
  for (const m of meshes) {
    const g = m.geometry, P = g.attributes.position, inst = m as THREE.InstancedMesh, many = inst.isInstancedMesh ? inst.count : 1;
    const A = (P as THREE.BufferAttribute).array, raw = A instanceof Float32Array && P.itemSize === 3 ? A : null, X = g.index?.array, count = X ? X.length : P.count;
    if (!g.boundingBox) g.computeBoundingBox();
    for (let n = 0; n < many; n++) {
      M.copy(m.matrixWorld);
      if (inst.isInstancedMesh) { inst.getMatrixAt(n, I); M.multiply(I); }
      if (!bb.copy(g.boundingBox!).applyMatrix4(M).intersectsBox(box)) continue;
      local.copy(box).applyMatrix4(I.copy(M).invert());
      const { x: x0, y: y0, z: z0 } = local.min, { x: x1, y: y1, z: z1 } = local.max, flip = M.determinant() < 0 ? -1 : 1;
      for (let i = 0; i + 2 < count; i += 3) {
        if (i && i % 12000 === 0) yield;
        const i0 = X ? X[i] : i, i1 = X ? X[i + 1] : i + 1, i2 = X ? X[i + 2] : i + 2;
        if (raw) {
          const p0 = i0 * 3, p1 = i1 * 3, p2 = i2 * 3;
          if ((raw[p0] < x0 && raw[p1] < x0 && raw[p2] < x0) || (raw[p0] > x1 && raw[p1] > x1 && raw[p2] > x1)) continue;
          if ((raw[p0 + 2] < z0 && raw[p1 + 2] < z0 && raw[p2 + 2] < z0) || (raw[p0 + 2] > z1 && raw[p1 + 2] > z1 && raw[p2 + 2] > z1)) continue;
          if ((raw[p0 + 1] < y0 && raw[p1 + 1] < y0 && raw[p2 + 1] < y0) || (raw[p0 + 1] > y1 && raw[p1 + 1] > y1 && raw[p2 + 1] > y1)) continue;
        }
        a.fromBufferAttribute(P, i0).applyMatrix4(M);
        if (a.y < box.min.y || a.y > box.max.y) continue;
        b.fromBufferAttribute(P, i1).applyMatrix4(M); c.fromBufferAttribute(P, i2).applyMatrix4(M);
        if (Math.max(a.x, b.x, c.x) < box.min.x || Math.min(a.x, b.x, c.x) > box.max.x || Math.max(a.z, b.z, c.z) < box.min.z || Math.min(a.z, b.z, c.z) > box.max.z) continue;
        e.subVectors(b, a); f.subVectors(c, a); e.cross(f);
        const area = e.length();
        if (area < 0.002 || (e.y * flip) / area < 0.95) continue;
        out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
      yield;
    }
  }
  return out;
}
