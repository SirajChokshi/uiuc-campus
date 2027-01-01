import * as THREE from 'three/webgpu';

export type Mat = 'matte' | 'wood' | 'fabric' | 'gloss' | 'metal' | 'floor0' | 'floor1' | 'floor2' | 'wall' | 'wall2' | 'decal' | 'glow' | 'glass' | 'shade' | 'screen';
export type V = [number, number, number];
export type UVR = [number, number, number, number];

export class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
}

const tmpC = new THREE.Color();
const cache = new Map<string, V>();
export function rgb(c: string | number, k = 1): V {
  const key = `${c}|${k}`;
  let v = cache.get(key);
  if (!v) { tmpC.set(c as THREE.ColorRepresentation); v = [tmpC.r * k, tmpC.g * k, tmpC.b * k]; cache.set(key, v); }
  return v;
}

export class Kit {
  bufs = new Map<Mat, Buf>();
  m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];
  private v = new THREE.Vector3();
  private nm = new THREE.Matrix3();
  detail = 1;
  rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }

  buf(k: Mat) { let b = this.bufs.get(k); if (!b) this.bufs.set(k, (b = new Buf())); return b; }

  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s: number | V = 1) {
    this.stack.push(this.m.clone());
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
    const sc = typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s);
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, sc));
    return this;
  }
  pop() { this.m = this.stack.pop()!; return this; }
  at(x: number, y: number, z: number): V { return this.v.set(x, y, z).applyMatrix4(this.m).toArray() as V; }

  private vert(b: Buf, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, c: V) {
    const p = this.v.set(x, y, z).applyMatrix4(this.m);
    b.pos.push(p.x, p.y, p.z);
    p.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    b.nor.push(p.x, p.y, p.z);
    b.uv.push(u, v);
    b.col.push(c[0], c[1], c[2]);
  }
  private begin(k: Mat) { this.nm.getNormalMatrix(this.m); return this.buf(k); }

  quad(k: Mat, c: V, o: V, a: V, b: V, seg = 0, r?: UVR) {
    const B = this.begin(k), la = Math.hypot(...a), lb = Math.hypot(...b);
    const na = seg ? Math.max(1, Math.ceil(la / seg)) : 1, nb = seg ? Math.max(1, Math.ceil(lb / seg)) : 1;
    const nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = a[0] * b[1] - a[1] * b[0], base = B.n;
    for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
      const s = i / na, t = j / nb;
      this.vert(B, o[0] + a[0] * s + b[0] * t, o[1] + a[1] * s + b[1] * t, o[2] + a[2] * s + b[2] * t, nx, ny, nz,
        r ? r[0] + (r[2] - r[0]) * s : s * la, r ? r[1] + (r[3] - r[1]) * t : t * lb, c);
    }
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) {
      const q = base + j * (na + 1) + i;
      B.idx.push(q, q + 1, q + na + 2, q, q + na + 2, q + na + 1);
    }
  }
  decal(r: UVR, x: number, y: number, z: number, w: number, h: number, c: V = [1, 1, 1], k: Mat = 'decal') {
    this.quad(k, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], 0.5, r);
  }
  flat(r: UVR, x: number, y: number, z: number, w: number, d: number, c: V = [1, 1, 1], k: Mat = 'decal', seg = 0.4) {
    this.quad(k, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d], seg, r);
  }

  box(k: Mat, c: V, x: number, y: number, z: number, w: number, h: number, d: number, seg = 0) {
    const x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2;
    const sg = seg || (Math.max(w, h, d) > 1.2 ? 0.6 : 0);
    this.quad(k, c, [x0, y, z1], [w, 0, 0], [0, h, 0], sg);
    this.quad(k, c, [x1, y, z0], [-w, 0, 0], [0, h, 0], sg);
    this.quad(k, c, [x1, y, z1], [0, 0, -d], [0, h, 0], sg);
    this.quad(k, c, [x0, y, z0], [0, 0, d], [0, h, 0], sg);
    this.quad(k, c, [x0, y1, z1], [w, 0, 0], [0, 0, -d], sg);
    if (y > 0.02) this.quad(k, c, [x0, y, z0], [w, 0, 0], [0, 0, d], sg);
  }

  rbox(k: Mat, c: V, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03, bulge = 0) {
    r = Math.min(r, w / 2, h / 2, d / 2);
    if (this.detail < 1 && r < 0.02) return this.box(k, c, x, y, z, w, h, d);
    const B = this.begin(k), half: V = [w / 2, h / 2, d / 2], cy = y + h / 2;
    const steps = this.detail > 1 ? 3 : 2;
    const axis = (hf: number) => {
      const out: number[] = [];
      for (let i = 0; i <= steps; i++) out.push(-(hf - r) - r * Math.tan(((steps - i) / steps) * Math.PI / 4));
      const inner = 2 * (hf - r), n = bulge ? 3 : Math.min(4, Math.floor(inner / 0.5));
      for (let i = 1; i <= n; i++) out.push(-(hf - r) + (inner * i) / (n + 1));
      for (let i = 0; i <= steps; i++) out.push(hf - r + r * Math.tan((i / steps) * Math.PI / 4));
      return out;
    };
    const ax = half.map(axis);
    for (let f = 0; f < 3; f++) for (const sg of [1, -1]) {
      const ua = (f + 1) % 3, va = (f + 2) % 3, A = ax[ua], C = ax[va], base = B.n;
      for (const cv of C) for (const av of A) {
        const p = [0, 0, 0]; p[f] = sg * half[f]; p[ua] = av; p[va] = cv;
        const q = p.map((e, i) => Math.max(-(half[i] - r), Math.min(half[i] - r, e)));
        let n = p.map((e, i) => e - q[i]); const l = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map((e) => e / l);
        const o = q.map((e, i) => e + n[i] * r);
        if (bulge) {
          const fu = 1 - (av / half[ua]) ** 2, fv = 1 - (cv / half[va]) ** 2;
          o[f] += sg * bulge * Math.max(0, fu) * Math.max(0, fv);
        }
        this.vert(B, x + o[0], cy + o[1], z + o[2], n[0], n[1], n[2], av + f, cv, c);
      }
      const W = A.length;
      for (let j = 0; j < C.length - 1; j++) for (let i = 0; i < W - 1; i++) {
        const q = base + j * W + i;
        if (sg > 0) B.idx.push(q, q + 1, q + W + 1, q, q + W + 1, q + W);
        else B.idx.push(q, q + W + 1, q + 1, q, q + W, q + W + 1);
      }
    }
  }

  lathe(k: Mat, c: V, x: number, y: number, z: number, prof: [number, number][], n = 16, both = false) {
    const B = this.begin(k);
    n = Math.max(6, Math.round(n * (this.detail < 1 ? 0.6 : 1)));
    for (const side of both ? [1, -1] : [1]) {
      const base = B.n;
      for (let j = 0; j < prof.length; j++) {
        const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)];
        const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
        for (let i = 0; i <= n; i++) {
          const t = (i / n) * Math.PI * 2, cs = Math.cos(t), sn = Math.sin(t);
          this.vert(B, x + cs * prof[j][0], y + prof[j][1], z + sn * prof[j][0], (side * cs * dy) / l, (-side * dr) / l, (side * sn * dy) / l, (i / n) * 1, prof[j][1], c);
        }
      }
      for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < n; i++) {
        const q = base + j * (n + 1) + i;
        if (side > 0) B.idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2);
        else B.idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1);
      }
    }
  }
  cyl(k: Mat, c: V, x: number, y: number, z: number, r: number, h: number, r2 = r, n = 14) {
    this.lathe(k, c, x, y, z, [[0, 0], [r, 0], [r, 0.0005], [r2, h - 0.0005], [r2, h], [0, h]], n);
  }
  ball(k: Mat, c: V, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, n = 10) {
    this.push(x, y, z, 0, 0, 0, [rx, ry, rz]);
    const prof: [number, number][] = [];
    const rows = Math.max(4, n >> 1);
    for (let i = 0; i <= rows; i++) { const t = -Math.PI / 2 + (i / rows) * Math.PI; prof.push([Math.max(0, Math.cos(t)), Math.sin(t)]); }
    this.lathe(k, c, 0, 0, 0, prof, n);
    this.pop();
  }
  rod(k: Mat, c: V, a: V, b: V, r: number, n = 8, r2 = r) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
    if (len < 1e-5) return;
    this.stack.push(this.m.clone());
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1)));
    this.cyl(k, c, 0, 0, 0, r, len, r2, n);
    this.pop();
  }
  sheet(k: Mat, c: V | ((u: number, v: number) => V), nu: number, nv: number, fn: (u: number, v: number) => V, both = false) {
    const B = this.begin(k), P: V[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(fn(i / nu, j / nv));
    const g = (i: number, j: number) => P[Math.max(0, Math.min(nv, j)) * (nu + 1) + Math.max(0, Math.min(nu, i))];
    for (const side of both ? [1, -1] : [1]) {
      const base = B.n;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const p = g(i, j), a0 = g(i - 1, j), a1 = g(i + 1, j), b0 = g(i, j - 1), b1 = g(i, j + 1);
        const ax = a1[0] - a0[0], ay = a1[1] - a0[1], az = a1[2] - a0[2], bx = b1[0] - b0[0], by = b1[1] - b0[1], bz = b1[2] - b0[2];
        const col = typeof c === 'function' ? c(i / nu, j / nv) : c;
        this.vert(B, p[0], p[1], p[2], side * (ay * bz - az * by), side * (az * bx - ax * bz), side * (ax * by - ay * bx), (i / nu) * 2, (j / nv) * 2, col);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const q = base + j * (nu + 1) + i;
        if (side > 0) B.idx.push(q, q + 1, q + nu + 2, q, q + nu + 2, q + nu + 1);
        else B.idx.push(q, q + nu + 2, q + 1, q, q + nu + 1, q + nu + 2);
      }
    }
  }
}
