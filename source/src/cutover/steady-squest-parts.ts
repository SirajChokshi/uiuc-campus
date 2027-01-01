

import * as THREE from 'three/webgpu';

export const fastParts = { on: typeof location === 'undefined' || new URLSearchParams(location.search).get('steadysquest') !== '0' };

type Tint = number | ((p: THREE.Vector3, c: THREE.Color) => void);
interface Shape { p: Float32Array; n: Float32Array; i: Uint32Array;   q?: Float32Array }

const shapeOf = (g: THREE.BufferGeometry, other?: THREE.BufferGeometry): Shape => {
  const p = g.attributes.position.array as Float32Array, n = g.attributes.normal.array as Float32Array;
  const i = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: p.length / 3 }, (_, k) => k);
  return { p, n, i, ...(other && { q: other.attributes.position.array as Float32Array }) };
};

const shapes = new Map<string, Shape>();
const kept = (key: string, make: () => Shape) => { let s = shapes.get(key); if (!s) shapes.set(key, (s = make())); return s; };

type Form = { a: Float32Array; b: Float32Array; r: Float32Array; d: Float32Array; n: Float32Array; i: Uint32Array };
function form(make: (a: number, b: number, r: number, d: number) => THREE.BufferGeometry): Form {
  const o = shapeOf(make(1, 1, 1, 1)), more = (g: THREE.BufferGeometry) => shapeOf(g).p.map((v, k) => v - o.p[k]);
  return { a: more(make(2, 1, 1, 1)), b: more(make(1, 2, 1, 1)), r: more(make(1, 1, 2, 1)), d: more(make(1, 1, 1, 2)), n: o.n, i: o.i };
}
let padForm: Form | null = null, slabForm: Form | null = null;
const pad = () => (padForm ??= form((a, b, r, d) => {
  const s = new THREE.Shape();
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 2 });
}));
const slab = () => (slabForm ??= form((a, b, r, d) => {
  const s = new THREE.Shape(), k = r * 0.5;
  s.moveTo(-a, -b - k); s.absarc(a, -b, k, -Math.PI / 2, 0); s.absarc(a, b, k, 0, Math.PI / 2); s.absarc(-a, b, k, Math.PI / 2, Math.PI); s.absarc(-a, -b, k, Math.PI, Math.PI * 1.5);
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: k, bevelThickness: k, bevelSegments: 2, curveSegments: 4 });
}));

const tints = new Map<number, [number, number, number]>();
function tint(hex: number) {
  let t = tints.get(hex);
  if (!t) { const c = new THREE.Color(hex); tints.set(hex, (t = [c.r, c.g, c.b])); }
  return t;
}

let sp = new Float32Array(3 * 512), sn = new Float32Array(3 * 512);
const scratch = (n: number) => { if (sp.length < n * 3) { sp = new Float32Array(n * 6); sn = new Float32Array(n * 6); } };

const M = new THREE.Matrix4(), N = new THREE.Matrix3(), Q = new THREE.Quaternion(), D = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const C = new THREE.Color(), P = new THREE.Vector3();

export class FastParts {
  private p = new Float32Array(3 * 256);
  private n = new Float32Array(3 * 256);
  private c = new Float32Array(3 * 256);
  private i = new Uint32Array(512);
  private nv = 0;
  private ni = 0;
  private parts = 0;

  get empty() { return this.parts === 0; }

  private room(v: number, i: number) {
    if ((this.nv + v) * 3 > this.p.length) {
      const l = Math.max(this.p.length * 2, (this.nv + v) * 3);
      const grow = (a: Float32Array) => { const b = new Float32Array(l); b.set(a.subarray(0, this.nv * 3)); return b; };
      this.p = grow(this.p); this.n = grow(this.n); this.c = grow(this.c);
    }
    if (this.ni + i > this.i.length) { const b = new Uint32Array(Math.max(this.i.length * 2, this.ni + i)); b.set(this.i.subarray(0, this.ni)); this.i = b; }
  }

  private put(p: ArrayLike<number>, n: ArrayLike<number>, i: ArrayLike<number> | null, v: number, xf: THREE.Matrix4 | null, col: Tint) {
    const k = i ? i.length : v, base = this.nv, o = base * 3;
    this.room(v, k);
    const A = this.p, B = this.n, K = this.c;
    if (xf) {
      const e = xf.elements, m = N.getNormalMatrix(xf).elements;
      for (let j = 0; j < v * 3; j += 3) {
        const x = p[j], y = p[j + 1], z = p[j + 2], a = n[j], b = n[j + 1], c = n[j + 2];
        A[o + j] = e[0] * x + e[4] * y + e[8] * z + e[12];
        A[o + j + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        A[o + j + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        const u = m[0] * a + m[3] * b + m[6] * c, w = m[1] * a + m[4] * b + m[7] * c, t = m[2] * a + m[5] * b + m[8] * c, l = 1 / (Math.sqrt(u * u + w * w + t * t) || 1);
        B[o + j] = u * l; B[o + j + 1] = w * l; B[o + j + 2] = t * l;
      }
    } else for (let j = 0; j < v * 3; j++) { A[o + j] = p[j]; B[o + j] = n[j]; }
    if (typeof col === 'number') {
      const t = tint(col), r = t[0], g = t[1], b = t[2];
      for (let j = 0; j < v * 3; j += 3) { K[o + j] = r; K[o + j + 1] = g; K[o + j + 2] = b; }
    } else {
      C.set(0xffffff);
      for (let j = 0; j < v * 3; j += 3) { col(P.set(A[o + j], A[o + j + 1], A[o + j + 2]), C); K[o + j] = C.r; K[o + j + 1] = C.g; K[o + j + 2] = C.b; }
    }
    const I = this.i, s = this.ni;
    if (i) for (let j = 0; j < k; j++) I[s + j] = i[j] + base;
    else for (let j = 0; j < k; j++) I[s + j] = base + j;
    this.nv += v; this.ni += k; this.parts++;
  }

  static takes(g: THREE.BufferGeometry) {
    for (const k in g.attributes) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') return false;
    const p = g.attributes.position as THREE.BufferAttribute | undefined, n = g.attributes.normal as THREE.BufferAttribute | undefined;
    return !!p && !!n && p.array instanceof Float32Array && n.array instanceof Float32Array && p.itemSize === 3 && n.itemSize === 3 && !p.normalized && !n.normalized && !Object.keys(g.morphAttributes).length;
  }

  add(g: THREE.BufferGeometry, xf: THREE.Matrix4 | null, col: Tint) {
    this.put(g.attributes.position.array, g.attributes.normal.array, g.index ? g.index.array : null, g.attributes.position.count, xf, col);
  }

  box(xf: THREE.Matrix4 | null, col: number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const s = kept('box', () => shapeOf(new THREE.BoxGeometry(1, 1, 1))), v = s.p.length / 3;
    scratch(v);
    for (let j = 0; j < v * 3; j += 3) { sp[j] = s.p[j] * w + x; sp[j + 1] = s.p[j + 1] * h + y; sp[j + 2] = s.p[j + 2] * d + z; }
    this.put(sp, s.n, s.i, v, xf, col);
  }

  pad(xf: THREE.Matrix4 | null, col: number, x: number, y: number, z: number, w: number, h: number, d: number, r: number) {
    r = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
    this.soft(pad(), xf, col, x, y, z - d / 2 + r, w / 2 - r, h / 2 - r, r, Math.max(0.001, d - 2 * r));
  }

  slab(col: number, x: number, y: number, z: number, w: number, h: number, d: number, r: number) {
    this.soft(slab(), null, col, x, y, z - d / 2 + r * 0.5, w / 2 - r, h / 2 - r, r, Math.max(0.005, d - r));
  }

  private soft(f: Form, xf: THREE.Matrix4 | null, col: number, x: number, y: number, z: number, a: number, b: number, r: number, e: number) {
    const v = f.i.length;
    scratch(v);
    for (let j = 0; j < v * 3; j += 3) {
      sp[j] = f.a[j] * a + f.b[j] * b + f.r[j] * r + f.d[j] * e + x;
      sp[j + 1] = f.a[j + 1] * a + f.b[j + 1] * b + f.r[j + 1] * r + f.d[j + 1] * e + y;
      sp[j + 2] = f.a[j + 2] * a + f.b[j + 2] * b + f.r[j + 2] * r + f.d[j + 2] * e + z;
    }
    this.put(sp, f.n, f.i, v, xf, col);
  }

  private tube(top: number, bot: number, h: number, seg: number) {
    const kt = top > 0 ? 1 : 0, kb = bot > 0 ? 1 : 0;
    const s = kept(`cyl${seg},${kt},${kb}`, () => shapeOf(new THREE.CylinderGeometry(kt, kb, 1, seg), new THREE.CylinderGeometry(kt * 2, kb * 3, 1, seg)));
    const v = s.p.length / 3, q = s.q!, side = (seg + 1) * 2, slope = (bot - top) / h, l = 1 / Math.sqrt(1 + slope * slope);
    scratch(v);
    for (let j = 0; j < v * 3; j += 3) {
      const y = s.p[j + 1], k = y > 0 ? top : bot / 2;
      sp[j] = (q[j] - s.p[j]) * k; sp[j + 1] = y * h; sp[j + 2] = (q[j + 2] - s.p[j + 2]) * k;
      if (j < side * 3) {
        const m = Math.sqrt(s.n[j] * s.n[j] + s.n[j + 2] * s.n[j + 2]) || 1;
        sn[j] = (s.n[j] / m) * l; sn[j + 1] = slope * l; sn[j + 2] = (s.n[j + 2] / m) * l;
      } else { sn[j] = s.n[j]; sn[j + 1] = s.n[j + 1]; sn[j + 2] = s.n[j + 2]; }
    }
    return s;
  }

  cyl(xf: THREE.Matrix4 | null, col: number, x: number, y: number, z: number, r: number, h: number, top: number, seg: number) {
    const s = this.tube(top, r, h, seg), v = s.p.length / 3;
    for (let j = 0; j < v * 3; j += 3) { sp[j] += x; sp[j + 1] += y; sp[j + 2] += z; }
    this.put(sp, sn, s.i, v, xf, col);
  }

  rod(xf: THREE.Matrix4 | null, col: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, r1: number, seg: number) {
    D.set(bx - ax, by - ay, bz - az);
    const l = D.length(), s = this.tube(r1, r, l, seg), v = s.p.length / 3;
    const e = M.makeRotationFromQuaternion(Q.setFromUnitVectors(UP, D.normalize())).elements;
    const x = ax + D.x * (l / 2), y = ay + D.y * (l / 2), z = az + D.z * (l / 2);
    for (let j = 0; j < v * 3; j += 3) {
      const a = sp[j], b = sp[j + 1], c = sp[j + 2], u = sn[j], w = sn[j + 1], t = sn[j + 2];
      sp[j] = e[0] * a + e[4] * b + e[8] * c + x; sp[j + 1] = e[1] * a + e[5] * b + e[9] * c + y; sp[j + 2] = e[2] * a + e[6] * b + e[10] * c + z;
      const na = e[0] * u + e[4] * w + e[8] * t, nb = e[1] * u + e[5] * w + e[9] * t, nc = e[2] * u + e[6] * w + e[10] * t, k = 1 / (Math.sqrt(na * na + nb * nb + nc * nc) || 1);
      sn[j] = na * k; sn[j + 1] = nb * k; sn[j + 2] = nc * k;
    }
    this.put(sp, sn, s.i, v, xf, col);
  }

  ball(xf: THREE.Matrix4 | null, col: number, x: number, y: number, z: number, r: number, sx: number, sy: number, sz: number, seg: number) {
    const s = kept(`ball${seg}`, () => shapeOf(new THREE.SphereGeometry(1, seg, Math.max(6, seg >> 1)))), v = s.p.length / 3;
    const ix = 1 / sx, iy = 1 / sy, iz = 1 / sz;
    scratch(v);
    for (let j = 0; j < v * 3; j += 3) {
      sp[j] = s.p[j] * r * sx + x; sp[j + 1] = s.p[j + 1] * r * sy + y; sp[j + 2] = s.p[j + 2] * r * sz + z;
      const a = s.n[j] * ix, b = s.n[j + 1] * iy, c = s.n[j + 2] * iz, k = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
      sn[j] = a * k; sn[j + 1] = b * k; sn[j + 2] = c * k;
    }
    this.put(sp, sn, s.i, v, xf, col);
  }

  hoop(xf: THREE.Matrix4 | null, col: number, x: number, y: number, z: number, R: number, r: number, seg: number, side = 6, around = seg * 2) {
    const s = kept(`hoop${side},${around}`, () => shapeOf(new THREE.TorusGeometry(2, 1, side, around).rotateX(Math.PI / 2), new THREE.TorusGeometry(3, 1, side, around).rotateX(Math.PI / 2))), v = s.p.length / 3, q = s.q!, k = R - 2 * r;
    scratch(v);
    for (let j = 0; j < v * 3; j += 3) {
      sp[j] = s.p[j] * r + (q[j] - s.p[j]) * k + x; sp[j + 1] = s.p[j + 1] * r + (q[j + 1] - s.p[j + 1]) * k + y; sp[j + 2] = s.p[j + 2] * r + (q[j + 2] - s.p[j + 2]) * k + z;
    }
    this.put(sp, s.n, s.i, v, xf, col);
  }

  lathe(xf: THREE.Matrix4 | null, col: number, prof: [number, number][], x: number, y: number, z: number, seg: number) {
    const s = kept(`lathe${seg}:${prof.join(';')}`, () => shapeOf(new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg))), v = s.p.length / 3;
    scratch(v);
    for (let j = 0; j < v * 3; j += 3) { sp[j] = s.p[j] + x; sp[j + 1] = s.p[j + 1] + y; sp[j + 2] = s.p[j + 2] + z; }
    this.put(sp, s.n, s.i, v, xf, col);
  }

  build() {
    const g = new THREE.BufferGeometry(), l = this.nv * 3, I = this.i.subarray(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(this.nv > 65535 ? I.slice() : Uint16Array.from(I), 1));
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, l), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.n.slice(0, l), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, l), 3));
    this.nv = this.ni = this.parts = 0;
    return g;
  }
}
