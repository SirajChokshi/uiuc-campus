import * as THREE from 'three/webgpu';
import { Build, clamp, finish, mix, sm, type P3, type Paint } from './mesh.ts';
import { DROP, FRONT, TAIL, TIP } from './pose.ts';

type V3 = { x: number; y: number; z: number };
export interface Block { position: V3; yaw: number; size: V3 }

export const RADIUS = 0.03;
const RINGS = 72, SIDES = 8, HANG = 22;

const ink = (c: string, f: Paint['f'], k = 1): Paint => ({ c, f, k });

function nozzle() {
  const B = new Build(1), o: P3 = [0, 0, 0], d: P3 = [0, 0, -1];
  const alu = ink('#c4c8cc', 'metal'), brass = ink('#c9a04a', 'metal'), rub = ink('#1c1c1e', 'rubber'), red = ink('#c22a1e', 'gloss');
  B.lathe(o, d, [[TAIL, 0], [TAIL, 0.04], [TAIL + 0.005, 0.046], [TAIL + 0.06, 0.046], [TAIL + 0.065, 0.036]], brass);
  for (const s of [-1, 1]) B.box([s * 0.05, 0, -(TAIL + 0.03)], [0.008, 0.01, 0.02], brass);
  B.lathe(o, d, [[TAIL + 0.065, 0.034], [-0.02, 0.036], [0.0, 0.044], [0.07, 0.044], [0.09, 0.034], [FRONT - 0.08, 0.032]], alu);
  B.lathe(o, d, [[FRONT - 0.08, 0.032], [FRONT - 0.075, 0.039], [FRONT + 0.07, 0.037], [FRONT + 0.075, 0.033]], rub);
  B.lathe(o, d, [[FRONT + 0.075, 0.033], [FRONT + 0.1, 0.036], [FRONT + 0.11, 0.045], [TIP - 0.06, 0.045]], red);
  B.lathe(o, d, [[TIP - 0.06, 0.045], [TIP - 0.055, 0.054], [TIP, 0.056], [TIP, 0.036], [TIP - 0.03, 0.03], [TIP - 0.03, 0]], rub);
  B.tube([[0, -0.03, 0.0], [0, -DROP, 0.012], [0, -DROP - 0.06, 0.028], [0, -DROP - 0.068, 0.03]], (v) => (v > 0.9 ? [0.012, 0.014] : [0.017, 0.024]), rub, 8);
  B.tube([[-0.046, 0, -0.035], [-0.05, 0.07, -0.02], [-0.03, 0.095, -0.01], [0.03, 0.095, -0.01], [0.05, 0.07, -0.02], [0.046, 0, -0.035]], 0.008, alu, 6);
  B.tube([[-0.035, 0.095, -0.01], [0.035, 0.095, -0.01]], 0.014, red, 8);
  return B.done();
}

export function clear(b: Block, p: { x: number; z: number }, gap: number) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p.x - b.position.x, dz = p.z - b.position.z;
  let lx = dx * c - dz * s, lz = dx * s + dz * c;
  const hx = b.size.x / 2 + gap, hz = b.size.z / 2 + gap, ox = hx - Math.abs(lx), oz = hz - Math.abs(lz);
  if (ox <= 0 || oz <= 0) return false;
  if (ox < oz) lx = Math.sign(lx || 1) * hx; else lz = Math.sign(lz || 1) * hz;
  p.x = b.position.x + lx * c + lz * s; p.z = b.position.z - lx * s + lz * c;
  return true;
}
const local = (b: Block, lx: number, lz: number, y = 0) => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return new THREE.Vector3(b.position.x + lx * c + lz * s, b.position.y + y, b.position.z - lx * s + lz * c);
};

const into = (b: Block, p: { x: number; z: number }) => {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = p.x - b.position.x, dz = p.z - b.position.z;
  return { x: dx * c - dz * s, z: dx * s + dz * c };
};

export function outlet(v: Block, to: V3) {
  const side = into(v, to).x < 0 ? -1 : 1, z = v.size.z * 0.02;
  return { side, at: local(v, side * (v.size.x / 2 - 0.12), z, 1.0), foot: local(v, side * (v.size.x / 2 + 0.7), z + 0.3) };
}

export function around(v: Block, from: V3, side: number): THREE.Vector3[] {
  const p = into(v, from), hx = v.size.x / 2 + 0.6, hz = v.size.z / 2 + 0.6;
  if (p.x * side > v.size.x / 2) return [];
  const end = p.z < 0 ? -1 : 1, near = local(v, side * hx, end * hz);
  return p.x * side < -v.size.x / 2 + 0.2 ? [local(v, -side * hx, end * hz), near] : [near];
}

export class Line {
  readonly mesh: THREE.Mesh;
  readonly path = Array.from({ length: RINGS }, () => new THREE.Vector3());
  readonly tip = new THREE.Vector3();
  private P: Float32Array; private N: Float32Array;
  private head = nozzle();
  private origin = new THREE.Vector3();
  private ground: (x: number, z: number, y: number) => number;
  private engine: Block; private blocks: readonly Block[];
  private port: ReturnType<typeof outlet>;
  private floor = new Float32Array(RINGS);
  private laid = new THREE.Vector3(1e9, 0, 0);
  private lie = Array.from({ length: RINGS - HANG }, () => new THREE.Vector3());
  private bend: number;
  reeled = 0;

  constructor(engine: Block, toward: V3, blocks: readonly Block[], ground: (x: number, z: number, y: number) => number) {
    this.engine = engine; this.blocks = blocks; this.ground = ground;
    this.port = outlet(engine, toward);
    this.port.foot.y = ground(this.port.foot.x, this.port.foot.z, engine.position.y) + RADIUS;
    this.origin.copy(this.port.at);
    this.bend = (Math.abs(Math.round(toward.x * 7 + toward.z * 3)) % 2) ? 1 : -1;
    const H = this.head, n = H.n + RINGS * (SIDES + 1), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx: number[] = Array.from(H.index);
    this.P = new Float32Array(n * 3); this.N = new Float32Array(n * 3);
    col.set(H.col); uv.set(H.uv);
    const B = new Build(1);
    for (let i = 0; i < RINGS; i++) for (let k = 0; k <= SIDES; k++) {
      const stripe = k === 1 || k === 5;
      B.vert([0, 0, 0], [0, 1, 0], stripe ? ink('#b8402a', 'weave') : ink('#d9b23a', 'weave'), i % 2 ? 0.94 : 1);
      if (i && k) { const a = H.n + (i - 1) * (SIDES + 1) + k - 1, b = a + SIDES + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    col.set(B.col, H.n * 3); uv.set(B.uv, H.n * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, finish());
    this.mesh.name = 'crew-hose'; this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.mesh.position.copy(this.origin); this.mesh.updateMatrixWorld(true);
  }

  lay(at: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3, via: readonly THREE.Vector3[], scale = 1) {
    const X = ax.crossVectors(dir, up).normalize(), Y = ay.crossVectors(X, dir).normalize(), O = this.origin;
    this.tip.copy(at).addScaledVector(dir, TIP * scale);
    const H = this.head, P = this.P, N = this.N, shrink = this.reeled > 0 ? 1 - sm(0.85, 1, this.reeled) : 1;
    for (let i = 0; i < H.n * 3; i += 3) {
      const x = H.pos[i] * scale * shrink, y = H.pos[i + 1] * scale * shrink, z = -H.pos[i + 2] * scale * shrink;
      P[i] = at.x - O.x + X.x * x + Y.x * y + dir.x * z; P[i + 1] = at.y - O.y + X.y * x + Y.y * y + dir.y * z; P[i + 2] = at.z - O.z + X.z * x + Y.z * y + dir.z * z;
      const a = H.nrm[i], b = H.nrm[i + 1], c = -H.nrm[i + 2];
      N[i] = X.x * a + Y.x * b + dir.x * c; N[i + 1] = X.y * a + Y.y * b + dir.y * c; N[i + 2] = X.z * a + Y.z * b + dir.z * c;
    }
    const K = keys; K.length = 0;
    const tail = k0.copy(at).addScaledVector(dir, (TAIL + 0.01) * scale);
    K.push(tail, k1.copy(tail).addScaledVector(dir, -0.22));
    for (const v of via) K.push(v);
    const last = K[K.length - 1], prev = K[K.length - 2];
    const bx = last.x - prev.x, bz = last.z - prev.z, bl = Math.hypot(bx, bz) || 1, gy = this.ground(last.x, last.z, last.y);
    const drop = clamp(last.y - gy, 0, 1.5), land = k2.set(last.x + (bx / bl) * drop * 0.9, 0, last.z + (bz / bl) * drop * 0.9);
    const ex = this.port.foot.x - land.x, ez = this.port.foot.z - land.z, el = Math.hypot(ex, ez) || 1;
    land.x += (ex / el) * 0.5 * drop; land.z += (ez / el) * 0.5 * drop;
    land.y = this.ground(land.x, land.z, gy) + RADIUS;
    if (drop > 0.3) K.push(k3.set(mix(last.x, land.x, 0.45), mix(last.y, land.y, 0.72), mix(last.z, land.z, 0.45)));
    K.push(land);
    spline(K, this.path, HANG + 1);
    for (let i = 1; i < HANG; i++) if (this.path[i].y < land.y) this.path[i].y = Math.max(this.path[i].y, Math.min(land.y, gy + RADIUS));
    this.settle(land);
    for (let i = 1; i < this.lie.length; i++) this.path[HANG + i].copy(this.lie[i]);
    this.path[HANG].copy(land);
    if (this.reeled > 0) {
      const cut = this.reeled * (RINGS - 1), j = Math.min(RINGS - 2, Math.floor(cut));
      k4.lerpVectors(this.path[j], this.path[j + 1], cut - j);
      const sx = k4.x - tail.x, sy = k4.y - tail.y, sz = k4.z - tail.z;
      for (let i = 0; i < H.n * 3; i += 3) { P[i] += sx; P[i + 1] += sy; P[i + 2] += sz; }
      for (let i = 0; i <= j; i++) this.path[i].copy(k4);
    }
    this.skin(H.n);
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  }

  private settle(from: THREE.Vector3) {
    const L = this.lie, n = L.length, F = this.port.foot, E = this.port.at, run = n - 5;
    const moved = Math.hypot(from.x - this.laid.x, from.z - this.laid.z) > 0.25;
    const way = [from, ...around(this.engine, from, this.port.side), F], seg: number[] = [0];
    for (let i = 1; i < way.length; i++) seg.push(seg[i - 1] + Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z) + 1e-3);
    const len = seg[seg.length - 1], amp = Math.min(0.9, len * 0.07) * this.bend;
    for (let i = 0, k = 1; i < run; i++) {
      const u = i / (run - 1), d = u * len;
      while (k < way.length - 1 && seg[k] < d) k++;
      const A = way[k - 1], B = way[k], l = seg[k] - seg[k - 1], t = (d - seg[k - 1]) / l, dx = (B.x - A.x) / l, dz = (B.z - A.z) / l;
      const w = k === 1 ? Math.sin(t * Math.PI) * Math.min(1, l / 6) * (Math.sin(t * Math.PI * 2.5) * amp + amp * 0.5) : 0, p = L[i];
      p.set(A.x + (B.x - A.x) * t - dz * w, 0, A.z + (B.z - A.z) * t + dx * w);
      if (i > 0 && i < run - 1) { for (const b of this.blocks) clear(b, p, 0.35); clear(this.engine, p, 0.3); }
    }
    for (let it = 0; it < 4; it++) for (let i = 1; i < run - 1; i++) {
      L[i].x = (L[i - 1].x + L[i].x * 2 + L[i + 1].x) / 4; L[i].z = (L[i - 1].z + L[i].z * 2 + L[i + 1].z) / 4;
    }
    if (moved) { this.laid.copy(from); for (let i = 0; i < run; i += 3) this.floor[i] = this.ground(L[i].x, L[i].z, mix(from.y, F.y, i / run)); this.floor[run - 1] = F.y - RADIUS; }
    for (let i = 0; i < run; i++) {
      const a = i - (i % 3), b = Math.min(run - 1, a + 3);
      L[i].y = mix(this.floor[a], this.floor[b], b > a ? (i - a) / (b - a) : 0) + RADIUS;
    }
    L[0].y = from.y;
    for (let i = 1; i <= 5; i++) {
      const u = i / 5, p = L[run - 1 + i], h = 1 - (1 - u) ** 2;
      p.set(mix(F.x, E.x, h), mix(F.y, E.y, u * u), mix(F.z, E.z, h));
    }
  }

  private skin(o: number) {
    const P = this.P, N = this.N, O = this.origin, S = this.path;
    nrm.set(0, 1, 0);
    for (let i = 0; i < RINGS; i++) {
      let a = i, b = i;
      while (a > 0 && S[a].distanceToSquared(S[i]) < 1e-8) a--;
      while (b < RINGS - 1 && S[b].distanceToSquared(S[i]) < 1e-8) b++;
      tan.subVectors(S[b], S[a]);
      if (tan.lengthSq() < 1e-10) tan.set(0, 0, 1);
      tan.normalize();
      nrm.addScaledVector(tan, -nrm.dot(tan));
      if (nrm.lengthSq() < 1e-4) nrm.set(1, 0, 0).addScaledVector(tan, -tan.x);
      nrm.normalize(); bin.crossVectors(tan, nrm);
      for (let k = 0; k <= SIDES; k++, o++) {
        const t = (k / SIDES) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), x = nrm.x * c + bin.x * s, y = nrm.y * c + bin.y * s, z = nrm.z * c + bin.z * s, j = o * 3;
        P[j] = S[i].x - O.x + x * RADIUS; P[j + 1] = S[i].y - O.y + y * RADIUS; P[j + 2] = S[i].z - O.z + z * RADIUS;
        N[j] = x; N[j + 1] = y; N[j + 2] = z;
      }
    }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

const ax = new THREE.Vector3(), ay = new THREE.Vector3(), tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3();
const k0 = new THREE.Vector3(), k1 = new THREE.Vector3(), k2 = new THREE.Vector3(), k3 = new THREE.Vector3(), k4 = new THREE.Vector3();
const keys: THREE.Vector3[] = [];

function spline(K: readonly THREE.Vector3[], out: THREE.Vector3[], n: number) {
  const m = K.length - 1, len = [0];
  for (let i = 0; i < m; i++) len.push(len[i] + Math.max(1e-4, K[i].distanceTo(K[i + 1])));
  let i = 0;
  for (let j = 0; j < n; j++) {
    const d = (j / (n - 1)) * len[m];
    while (i < m - 1 && len[i + 1] < d) i++;
    const t = clamp((d - len[i]) / (len[i + 1] - len[i])), t2 = t * t, t3 = t2 * t;
    const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], e = K[Math.min(m, i + 2)];
    const f = (p: number, q: number, r: number, s: number) => 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t2 + (3 * q - p - 3 * r + s) * t3);
    out[j].set(f(a.x, b.x, c.x, e.x), f(a.y, b.y, c.y, e.y), f(a.z, b.z, c.z, e.z));
  }
}
