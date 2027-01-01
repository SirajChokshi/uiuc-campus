import * as THREE from 'three/webgpu';

const V = () => new THREE.Vector3();
const SECTORS = 48, SLICES = 24, TAU = Math.PI * 2;

export class Hull {
  y0: number; y1: number;
  private r = new Float32Array(SLICES * SECTORS);
  private step: number;
  private ex = new Float32Array(SLICES * 2);
  hx = 0; hz = 0;
  private quad = new Float32Array(SLICES * 4);
  private wide = new Float32Array(SLICES * SECTORS);
  private most = 0;
  private col = new Float32Array(SLICES * SECTORS);
  private fine: boolean;

  constructor(o: THREE.Object3D, to: THREE.Matrix4, half: THREE.Vector3, fine = false) {
    this.fine = fine;
    this.y0 = -half.y; this.y1 = half.y;
    this.step = Math.max(1e-3, (this.y1 - this.y0) / SLICES);
    const a = V(), b = V(), c = V(), p = V(), mid = V();
    let any = false;
    const walk = (n: THREE.Object3D, m: THREE.Matrix4) => {
      const mesh = n as THREE.Mesh, G = mesh.isMesh ? mesh.geometry : null, P = G?.attributes.position;
      const mat = mesh.material as THREE.Material | undefined;
      if (G && P && !(mesh as THREE.InstancedMesh).isInstancedMesh && !(mat && !Array.isArray(mat) && mat.transparent && mat.depthWrite === false)) {
        const I = G.index, count = I ? I.count : P.count, skip = Math.max(1, Math.floor(count / 3 / 20000)) * 3;
        if (fine && skip > 3) for (let i = 0; i < P.count; i++) this.mark(p.fromBufferAttribute(P, i).applyMatrix4(m));
        const at = (i: number, v: THREE.Vector3) => v.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(m);
        for (let i = 0; i + 2 < count; i += skip) {
          at(i, a); at(i + 1, b); at(i + 2, c);
          this.edge(a, b, p); this.edge(b, c, p); this.edge(c, a, p);
          this.edge(a, mid.lerpVectors(b, c, 0.5), p);
          any = true;
        }
      }
      for (const ch of n.children) if (ch.visible) { if (ch.matrixAutoUpdate) ch.updateMatrix(); walk(ch, new THREE.Matrix4().multiplyMatrices(m, ch.matrix)); }
    };
    walk(o, to);
    if (!any) {
      for (let s = 0; s < SLICES; s++) for (let k = 0; k < SECTORS; k++) {
        const t = ((k + 0.5) / SECTORS) * TAU;
        this.r[s * SECTORS + k] = Math.min(half.x / Math.max(1e-6, Math.abs(Math.cos(t))), half.z / Math.max(1e-6, Math.abs(Math.sin(t))));
      }
      this.hx = half.x; this.hz = half.z;
      for (let s = 0; s < SLICES; s++) { this.ex[s * 2] = half.x; this.ex[s * 2 + 1] = half.z; this.quad.set([half.x, half.x, half.z, half.z], s * 4); }
    }
    for (let s = 0; s < SLICES; s++) {
      const row = this.r.subarray(s * SECTORS, (s + 1) * SECTORS);
      let most = 0; for (const v of row) most = Math.max(most, v);
      if (most === 0) continue;
      for (let k = 0; k < SECTORS; k++) if (row[k] === 0) {
        let l = 1, r = 1;
        while (row[(k - l + SECTORS) % SECTORS] === 0) l++;
        while (row[(k + r) % SECTORS] === 0) r++;
        const L = row[(k - l + SECTORS) % SECTORS], R = row[(k + r) % SECTORS];
        for (let i = 0; i < r; i++) row[(k + i) % SECTORS] = L + ((R - L) * (l + i)) / (l + r);
      }
    }
    for (let s = 1; s < SLICES; s++) if (this.r[s * SECTORS] === 0) { this.r.copyWithin(s * SECTORS, (s - 1) * SECTORS, s * SECTORS); this.ex.copyWithin(s * 2, (s - 1) * 2, s * 2); this.quad.copyWithin(s * 4, (s - 1) * 4, s * 4); }
    if (fine) for (let s = SLICES - 2; s >= 0; s--) if (this.r[s * SECTORS] === 0) { this.r.copyWithin(s * SECTORS, (s + 1) * SECTORS, (s + 2) * SECTORS); this.ex.copyWithin(s * 2, (s + 1) * 2, (s + 2) * 2); this.quad.copyWithin(s * 4, (s + 1) * 4, (s + 2) * 4); }
    for (let s = 0; s < SLICES; s++) for (let k = 0; k < SECTORS; k++) {
      const o = s * SECTORS;
      this.wide[o + k] = Math.max(this.r[o + k], this.r[o + ((k + 1) % SECTORS)], this.r[o + ((k + SECTORS - 1) % SECTORS)]);
      this.col[k * SLICES + s] = this.wide[o + k];
      this.most = Math.max(this.most, this.r[o + k]);
    }
  }

  private edge(a: THREE.Vector3, b: THREE.Vector3, p: THREE.Vector3) {
    const n = this.fine ? Math.min(48, Math.max(1, Math.ceil(a.distanceTo(b) / 0.008))) : Math.min(16, Math.max(1, Math.ceil(a.distanceTo(b) / 0.01)));
    for (let i = 0; i <= n; i++) this.mark(p.lerpVectors(a, b, i / n));
  }
  private mark(p: THREE.Vector3) {
    this.hx = Math.max(this.hx, Math.abs(p.x)); this.hz = Math.max(this.hz, Math.abs(p.z));
    const s = Math.min(SLICES - 1, Math.max(0, Math.floor((p.y - this.y0) / this.step)));
    const k = this.sector(p.x, p.z), r = Math.hypot(p.x, p.z), j = s * SECTORS + k;
    if (r > this.r[j]) this.r[j] = r;
    this.ex[s * 2] = Math.max(this.ex[s * 2], Math.abs(p.x)); this.ex[s * 2 + 1] = Math.max(this.ex[s * 2 + 1], Math.abs(p.z));
    const qx = s * 4 + (p.x < 0 ? 1 : 0), qz = s * 4 + (p.z < 0 ? 3 : 2);
    if (Math.abs(p.x) > this.quad[qx]) this.quad[qx] = Math.abs(p.x);
    if (Math.abs(p.z) > this.quad[qz]) this.quad[qz] = Math.abs(p.z);
  }

  gap(x: number, y: number, z: number, far = 0.06) {
    const below = this.y0 - y, above = y - this.y1;
    if (below >= far) return below;
    if (above >= far) return above;
    const r = Math.sqrt(x * x + z * z);
    if (r - this.most >= far) return r - this.most;
    let t = Math.atan2(z, x); if (t < 0) t += TAU;
    const k = Math.min(SECTORS - 1, (t * (SECTORS / TAU)) | 0);
    const ax = Math.abs(x), az = Math.abs(z), qx = x < 0 ? 1 : 0, qz = z < 0 ? 3 : 2;
    const W = this.col, Q = this.quad, step = this.step, h = y - this.y0, col = k * SLICES, deep = Math.max(below, above);
    const mid = Math.min(SLICES - 1, Math.max(0, Math.floor(h / step)));
    let best = far;
    for (let dir = 1; dir >= -1; dir -= 2) for (let s = dir > 0 ? mid : mid - 1; s >= 0 && s < SLICES; s += dir) {
      const b = Math.abs(h - (s + 0.5) * step) - step / 2;
      if (b >= best) break;
      const o = s * 4;
      let a = r - W[col + s];
      const bx = ax - Q[o + qx], bz = az - Q[o + qz];
      if (bx > a) a = bx; if (bz > a) a = bz;
      if (a >= best) continue;
      const d = a > 0 ? (b > 0 ? Math.sqrt(a * a + b * b) : a) : b > 0 ? b : Math.max(a, deep);
      if (d < best) best = d;
    }
    return best;
  }
  flank(y0: number, y1: number, x = 1) {
    let m = 0;
    const lo = Math.max(0, Math.floor((y0 - this.y0) / this.step)), hi = Math.min(SLICES - 1, Math.floor((y1 - this.y0) / this.step));
    for (let s = lo; s <= hi; s++) m = Math.max(m, this.quad[s * 4 + (x < 0 ? 1 : 0)]);
    return m;
  }
  face(y0: number, y1: number, z = 1) {
    let m = 0;
    const lo = Math.max(0, Math.floor((y0 - this.y0) / this.step)), hi = Math.min(SLICES - 1, Math.floor((y1 - this.y0) / this.step));
    for (let s = lo; s <= hi; s++) m = Math.max(m, this.quad[s * 4 + (z < 0 ? 3 : 2)]);
    return m;
  }
  under(x: number, z: number) {
    const r = Math.hypot(x, z), k = this.sector(x, z);
    for (let s = 0; s < SLICES; s++) {
      const o = s * 4;
      if (r <= this.wide[s * SECTORS + k] && Math.abs(x) <= this.quad[o + (x < 0 ? 1 : 0)] && Math.abs(z) <= this.quad[o + (z < 0 ? 3 : 2)]) return this.y0 + s * this.step;
    }
    return Infinity;
  }
  edgeAt(y0: number, y1: number, x: number, z: number, dx: number, dz: number, out: THREE.Vector3) {
    const lo = Math.max(0, Math.floor((y0 - this.y0) / this.step)), hi = Math.min(SLICES - 1, Math.floor((y1 - this.y0) / this.step));
    const start = this.most + 0.02;
    for (let t = start; t > -start; t -= 0.003) {
      const px = x + dx * t, pz = z + dz * t, r = Math.hypot(px, pz), k = this.sector(px, pz);
      for (let s = lo; s <= hi; s++) {
        const o = s * 4;
        if (r <= this.wide[s * SECTORS + k] && Math.abs(px) <= this.quad[o + (px < 0 ? 1 : 0)] && Math.abs(pz) <= this.quad[o + (pz < 0 ? 3 : 2)]) return out.set(px, y0, pz);
      }
    }
    return out.set(x, y0, z);
  }
  private sector(x: number, z: number) { return Math.floor(((Math.atan2(z, x) + TAU) % TAU) / TAU * SECTORS) % SECTORS; }

  reach(x: number, y: number, z: number) {
    const s = Math.min(SLICES - 1, Math.max(0, Math.floor((y - this.y0) / this.step))) * SECTORS, k = this.sector(x, z);
    return Math.max(this.r[s + k], this.r[s + ((k + 1) % SECTORS)], this.r[s + ((k + SECTORS - 1) % SECTORS)]);
  }
  side(y0: number, y1: number, x = 1, z = 0) {
    let m = 0;
    for (let y = y0; y <= y1 + 1e-6; y += this.step * 0.5) m = Math.max(m, this.reach(x, y, z));
    return m;
  }
  width(y0: number, y1: number) {
    let m = 0;
    for (let y = y0; y <= y1 + 1e-6; y += this.step * 0.5) m = Math.max(m, this.ex[Math.min(SLICES - 1, Math.max(0, Math.floor((y - this.y0) / this.step))) * 2]);
    return m;
  }
  dist(x: number, y: number, z: number) {
    const r = Math.hypot(x, z), k = this.sector(x, z), k0 = (k + SECTORS - 1) % SECTORS, k1 = (k + 1) % SECTORS;
    let best = Infinity;
    const lo = Math.max(0, Math.floor((y - 0.03 - this.y0) / this.step)), hi = Math.min(SLICES - 1, Math.floor((y + 0.03 - this.y0) / this.step));
    for (let s = lo; s <= hi; s++) {
      const o = s * SECTORS, R = Math.max(this.r[o + k], this.r[o + k0], this.r[o + k1]);
      const a = Math.max(r - R, Math.abs(x) - this.ex[s * 2], Math.abs(z) - this.ex[s * 2 + 1]), b = Math.abs(y - (this.y0 + (s + 0.5) * this.step)) - this.step / 2;
      const d = a > 0 || b > 0 ? Math.hypot(Math.max(a, 0), Math.max(b, 0)) : Math.max(a, Math.min(b, -Math.min(y - this.y0, this.y1 - y)));
      if (d < best) best = d;
    }
    return best === Infinity ? Math.max(this.y0 - y, y - this.y1) : Math.min(best, 0.03);
  }
}
