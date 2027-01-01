import * as THREE from 'three/webgpu';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function meshesOf(scene: THREE.Object3D, name: RegExp): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] {
  const out: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (m.isMesh && m.material && !Array.isArray(m.material) && name.test(m.material.name)) out.push(m);
  });
  return out;
}

export function floats(a: Attr): Float32Array {
  const n = a.itemSize, out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k);
  return out;
}

export function withAttributes(g: THREE.BufferGeometry, swap: Record<string, THREE.BufferAttribute>): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  for (const [k, a] of Object.entries(swap)) out.setAttribute(k, a);
  out.setIndex(g.index);
  out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
  return out;
}

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];
export type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

export const isPiece = (m: THREE.Object3D, name: RegExp) => name.test(m.name) || (!!m.parent && name.test(m.parent.name));

export function reshape(meshes: Part[], make: (g: THREE.BufferGeometry) => THREE.BufferGeometry | null) {
  const done = new Map<THREE.BufferGeometry, THREE.BufferGeometry | null>();
  for (const m of meshes) {
    if (!done.has(m.geometry)) done.set(m.geometry, make(m.geometry));
    const g = done.get(m.geometry);
    if (g) m.geometry = g;
  }
}

export const boxOf = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);

export class Faces {
  private p: number[] = []; private n: number[] = []; private uv: number[] = []; private c: number[] = []; private i: number[] = [];
  private scale: number;
  constructor(scale = 0.5) { this.scale = scale; }

  poly(pts: readonly V3[], col: V3 | number) {
    const [a, b, c] = pts, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), at = this.p.length / 3, rgb = typeof col === 'number' ? [col, col, col] : col;
    for (const [x, y, z] of pts) {
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(rgb[0], rgb[1], rgb[2]);
      const [u, v] = az >= ax && az >= ay ? [x, -y] : ax >= ay ? [z, -y] : [x, z];
      this.uv.push(u * this.scale, v * this.scale);
    }
    for (let k = 2; k < pts.length; k++) this.i.push(at, at + k - 1, at + k);
  }

  front(pts: readonly V2[], z: number, col: V3 | number) {
    let s = 0;
    pts.forEach(([x, y], k) => { const [u, v] = pts[(k + 1) % pts.length]; s += x * v - u * y; });
    this.poly((s < 0 ? [...pts].reverse() : pts).map(([x, y]) => [x, y, z] as V3), col);
  }

  rect(x0: number, y0: number, x1: number, y1: number, z: number, col: V3 | number) {
    this.front([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z, col);
  }

  bar(a: V2, b: V2, w: number, z: number, col: V3 | number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ox = (-dy / l) * w / 2, oy = (dx / l) * w / 2;
    this.front([[a[0] - ox, a[1] - oy], [b[0] - ox, b[1] - oy], [b[0] + ox, b[1] + oy], [a[0] + ox, a[1] + oy]], z, col);
  }

  arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number, n: number, z: number, col: V3 | number) {
    const at = (r: number, k: number): V2 => { const a = a0 + ((a1 - a0) * k) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
    for (let k = 0; k < n; k++) this.front([at(r0, k), at(r1, k), at(r1, k + 1), at(r0, k + 1)], z, col);
  }

  slab(pts: readonly V2[], z0: number, z1: number, col: number, side = col * 0.8) {
    let s = 0;
    pts.forEach(([x, y], k) => { const [u, v] = pts[(k + 1) % pts.length]; s += x * v - u * y; });
    const q = s < 0 ? [...pts].reverse() : pts;
    this.front(q, z1, col);
    q.forEach(([x, y], k) => { const [u, v] = q[(k + 1) % q.length]; this.poly([[x, y, z1], [x, y, z0], [u, v, z0], [u, v, z1]], side); });
  }

  box(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, col: number, side = col * 0.8) {
    this.slab([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, col, side);
  }

  build(g?: THREE.BufferGeometry, keep?: (a: V3, b: V3, c: V3, col: V3) => boolean): THREE.BufferGeometry {
    let p: number[] = [], n: number[] = [], uv: number[] = [], c: number[] = [], idx: number[] = [];
    if (g) {
      const P = g.attributes.position, C = g.attributes.color, I = g.index;
      p = Array.from(floats(P)); n = Array.from(floats(g.attributes.normal)); uv = Array.from(floats(g.attributes.uv));
      for (let k = 0; k < P.count; k++) c.push(C.getX(k), C.getY(k), C.getZ(k));
      const pos = (k: number): V3 => [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
      const count = (I ?? P).count, at = (k: number) => (I ? I.getX(k) : k);
      for (let k = 0; k + 2 < count; k += 3) {
        const a = at(k), b = at(k + 1), d = at(k + 2);
        if (!keep || keep(pos(a), pos(b), pos(d), [c[a * 3], c[a * 3 + 1], c[a * 3 + 2]])) idx.push(a, b, d);
      }
    }
    const base = p.length / 3, out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(p.concat(this.p), 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(n.concat(this.n), 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv.concat(this.uv), 2));
    out.setAttribute('color', new THREE.Float32BufferAttribute(c.concat(this.c), 3));
    idx = idx.concat(this.i.map((k) => k + base));
    out.setIndex(idx);
    out.computeBoundingBox(); out.computeBoundingSphere();
    return out;
  }
}

export const joinable = (g: THREE.BufferGeometry) => !!(g.attributes.position && g.attributes.normal && g.attributes.uv && g.attributes.color);

export interface Face { p: [V3, V3, V3]; n: V3; col: V3; uv: V2 }

export function move(mesh: Part, to: THREE.Material, pick: (f: Face) => boolean, gain = 1, scale = 1): number {
  const g = mesh.geometry, { position: P, normal: N, uv: U, color: C } = g.attributes, I = g.index;
  if (!mesh.parent || !P || !N || !U || !C || !I) return 0;
  const stay: number[] = [], pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const at = (i: number): V3 => [P.getX(i), P.getY(i), P.getZ(i)];
  for (let t = 0; t + 2 < I.count; t += 3) {
    const ix = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], p = ix.map(at) as [V3, V3, V3];
    const e = [0, 1, 2].map((k) => p[1][k] - p[0][k]), f = [0, 1, 2].map((k) => p[2][k] - p[0][k]);
    const nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0], l = Math.hypot(nx, ny, nz) || 1;
    const mid = (k: number) => (U.getComponent(ix[0], k) + U.getComponent(ix[1], k) + U.getComponent(ix[2], k)) / 3;
    const face: Face = { p, n: [nx / l, ny / l, nz / l], col: [C.getX(ix[0]), C.getY(ix[0]), C.getZ(ix[0])], uv: [mid(0), mid(1)] };
    if (!pick(face)) { stay.push(...ix); continue; }
    const flat = Math.abs(face.n[1]) > 0.7, h = Math.hypot(nx, nz) || 1;
    ix.forEach((i, k) => {
      const [x, y, z] = p[k];
      pos.push(x, y, z); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(C.getX(i) * gain, C.getY(i) * gain, C.getZ(i) * gain);
      if (flat) uv.push(x * scale, z * scale);
      else uv.push(((x * nz - z * nx) / h) * scale, -y * scale);
    });
  }
  if (!pos.length) return 0;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i));
  const part = new THREE.Mesh(out, to);
  part.name = mesh.name;
  part.position.copy(mesh.position); part.quaternion.copy(mesh.quaternion); part.scale.copy(mesh.scale);
  mesh.parent.add(part);
  const rest = withAttributes(g, {});
  rest.setIndex(stay);
  mesh.geometry = rest;
  return pos.length / 9;
}

export function borrowed(key: string) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.name = `lib_${key}__south`;
  m.userData = { lib: key };
  m.color.setScalar(0.99);
  return m;
}

export interface Baked {
  mark: readonly [w: number, h: number, at: V3];
  lo: V3; hi: V3; tris: number;
}

export class Merged {
  private p: number[]; private n: number[]; private uv: number[]; private c: number[]; private idx: number[];
  private gone: Uint8Array;
  private count: number;
  private cells = new Map<number, number[]>();
  changed = false;

  constructor(g: THREE.BufferGeometry) {
    const { position: P, normal: N, uv: U, color: C } = g.attributes, I = g.index;
    this.p = Array.from(floats(P)); this.n = Array.from(floats(N)); this.uv = Array.from(floats(U)); this.c = [];
    for (let k = 0; k < P.count; k++) this.c.push(C.getX(k), C.getY(k), C.getZ(k));
    this.count = (I ?? P).count;
    this.idx = Array.from({ length: this.count }, (_, k) => (I ? I.getX(k) : k));
    this.gone = new Uint8Array(this.count / 3);
    for (let t = 0; t < this.count; t += 3) {
      const i = this.idx[t] * 3, k = this.cell(this.p[i], this.p[i + 2]);
      const l = this.cells.get(k);
      if (l) l.push(t); else this.cells.set(k, [t]);
    }
  }

  private cell(x: number, z: number) { return Math.floor(x / 4) * 4096 + Math.floor(z / 4); }

  replace(kind: Baked, make: (g: THREE.BufferGeometry) => THREE.BufferGeometry | null, into: Merged = this): number {
    const [w, h, at] = kind.mark, p = this.p, E = 0.012;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Vector3();
    const get = (v: THREE.Vector3, t: number) => v.fromArray(p, this.idx[t] * 3);
    const reach = Math.max(Math.abs(kind.lo[0]), Math.abs(kind.hi[0]), Math.abs(kind.lo[2]), Math.abs(kind.hi[2])) + 4;
    let done = 0;
    for (let t = 0; t < this.count; t += 3) {
      if (this.gone[t / 3]) continue;
      get(a, t); get(b, t + 1); get(c, t + 2);
      const y0 = Math.min(a.y, b.y, c.y);
      if (Math.abs(Math.max(a.y, b.y, c.y) - y0 - h) > E) continue;
      const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z, e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
      let nx = e1y * e2z - e1z * e2y, nz = e1x * e2y - e1y * e2x;
      const l = Math.hypot(nx, nz);
      if (l < 1e-9 || Math.abs(e1z * e2x - e1x * e2z) > l * 0.01) continue;
      nx /= l; nz /= l;
      const ua = a.x * nz - a.z * nx, ub = b.x * nz - b.z * nx, uc = c.x * nz - c.z * nx, u0 = Math.min(ua, ub, uc), u1 = Math.max(ua, ub, uc);
      if (Math.abs(u1 - u0 - w) > E) continue;
      const u = (u0 + u1) / 2 - at[0], d = a.x * nx + a.z * nz - at[2];
      o.set(u * nz + d * nx, y0 - at[1], -u * nx + d * nz);
      const inside = (v: THREE.Vector3) => {
        const dx = v.x - o.x, dz = v.z - o.z, x = dx * nz - dz * nx, y = v.y - o.y, z = dx * nx + dz * nz;
        return x > kind.lo[0] - E && x < kind.hi[0] + E && y > kind.lo[1] - E && y < kind.hi[1] + E && z > kind.lo[2] - E && z < kind.hi[2] + E;
      };
      const mine: number[] = [];
      for (let x = o.x - reach; x <= o.x + reach + 4; x += 4) for (let z = o.z - reach; z <= o.z + reach + 4; z += 4)
        for (const s of this.cells.get(this.cell(x, z)) ?? [])
          if (!this.gone[s / 3] && inside(get(a, s)) && inside(get(b, s + 1)) && inside(get(c, s + 2))) mine.push(s);
      if (mine.length !== kind.tris) continue;
      const frame = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).setPosition(o);
      const made = make(this.cut(mine).applyMatrix4(frame.clone().invert()));
      if (!made) continue;
      for (const s of mine) this.gone[s / 3] = 1;
      this.changed = true;
      into.add(made.applyMatrix4(frame));
      done++;
    }
    return done;
  }

  private cut(list: number[]) {
    const g = new THREE.BufferGeometry(), ix = list.flatMap((t) => [this.idx[t], this.idx[t + 1], this.idx[t + 2]]);
    const take = (src: number[], n: number) => new THREE.Float32BufferAttribute(ix.flatMap((i) => src.slice(i * n, i * n + n)), n);
    g.setAttribute('position', take(this.p, 3)); g.setAttribute('normal', take(this.n, 3));
    g.setAttribute('uv', take(this.uv, 2)); g.setAttribute('color', take(this.c, 3));
    g.setIndex(ix.map((_, i) => i));
    return g;
  }

  private add(g: THREE.BufferGeometry) {
    const base = this.p.length / 3, { position: P, normal: N, uv: U, color: C } = g.attributes, I = g.index;
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      this.uv.push(U.getX(i), U.getY(i)); this.c.push(C.getX(i), C.getY(i), C.getZ(i));
    }
    for (let i = 0; i < (I ?? P).count; i++) this.idx.push(base + (I ? I.getX(i) : i));
    this.changed = true;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.idx.filter((_, i) => !this.gone[(i / 3) | 0]));
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}
