
import * as THREE from 'three/webgpu';
import type { TerrainGrid } from './data.ts';

interface Cascades {
  cams: THREE.Camera[]; data: THREE.Vector4[]; splits: number[]; coarse?: boolean; dirty?: boolean;
  soft?: { slack: number[]; pad: number } | null;
}

export interface Reach {
  texel: number;
  hits(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean;
}

let cascades: Cascades | null = null;
let scene: THREE.Object3D | null = null;
let view: THREE.PerspectiveCamera | null = null;
const passes = new Map<THREE.Camera, Pass>();
let tries = 0;
let culling = true;
const FOG = 140;
const SINK = 8;
const CELL = 128;
let ground: { x: number; z: number; w: number; h: number; low: Float32Array; all: number } | null = null;

function lowest(t: TerrainGrid | undefined) {
  if (!t?.heights?.length) return null;
  const w = Math.ceil((t.cols * t.cell) / CELL) + 1, h = Math.ceil((t.rows * t.cell) / CELL) + 1, low = new Float32Array(w * h).fill(Infinity);
  let all = Infinity;
  for (let j = 0; j < t.rows; j++) for (let i = 0; i < t.cols; i++) {
    const y = t.heights[j * t.cols + i];
    if (!Number.isFinite(y)) continue;
    const k = Math.floor((j * t.cell) / CELL) * w + Math.floor((i * t.cell) / CELL);
    if (y < low[k]) low[k] = y; if (y < all) all = y;
  }
  return Number.isFinite(all) ? { x: t.minX, z: t.minZ, w, h, low, all } : null;
}

function lowNear(x: number, z: number, r: number) {
  const G = ground!;
  const i0 = Math.floor((x - r - G.x) / CELL) - 1, i1 = Math.floor((x + r - G.x) / CELL) + 1, j0 = Math.floor((z - r - G.z) / CELL) - 1, j1 = Math.floor((z + r - G.z) / CELL) + 1;
  if (i0 < 0 || j0 < 0 || i1 >= G.w || j1 >= G.h) return G.all;
  let m = Infinity;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) m = Math.min(m, G.low[j * G.w + i]);
  return Number.isFinite(m) ? m : G.all;
}

export function trackShadows(root: THREE.Object3D, camera: THREE.Camera, terrain: TerrainGrid | undefined) {
  if (scene === root && view === camera) return;
  scene = root; view = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? (camera as THREE.PerspectiveCamera) : null;
  ground = lowest(terrain); floor = null;
  if (!ground) view = null;
  cascades = null; passes.clear(); tries = 0;
}

export const shadowCulling = {
  get on() { return culling; },
  set on(v: boolean) {
    if (!!v === culling) return;
    culling = !!v;
    if (!cascades && scene && view) find();
    if (cascades) cascades.dirty = true;
  },
};

class Pass implements Reach {
  texel = 1; on = false;
  private i: number; private cam: THREE.OrthographicCamera; private floor = 0;
  private P = new Float64Array(24);
  private stamp = new Float64Array(40).fill(NaN);
  private sx = 0; private sy = 0; private sz = 0; private most = 0;

  constructor(i: number, cam: THREE.OrthographicCamera) { this.i = i; this.cam = cam; }

  update(cs: Cascades, v: THREE.PerspectiveCamera) {
    const D = cs.data[this.i], M = v.matrixWorld.elements, L = this.cam.matrixWorld.elements, E = v.projectionMatrix.elements, S = this.stamp;
    let fresh = S[32] === D.x && S[33] === D.y && S[34] === E[0] && S[35] === E[5] && S[36] === D.w && S[37] === +!!cs.coarse && S[38] === +!!cs.soft;
    for (let k = 0; fresh && k < 16; k++) fresh = S[k] === M[k] && S[16 + k] === L[k];
    if (fresh) return this;
    S.set(M, 0); S.set(L, 16); S[32] = D.x; S[33] = D.y; S[34] = E[0]; S[35] = E[5]; S[36] = D.w; S[37] = +!!cs.coarse; S[38] = +!!cs.soft;
    this.texel = D.w > 0 ? D.w : 0;
    const fall = L[9], r = this.cam.right;
    this.on = !cs.coarse && fall > 0.1 && D.y < 1e8 && this.texel > 0 && E[11] === -1 && Math.abs(E[8]) + Math.abs(E[9]) < 0.01;
    if (!this.on) return this;
    this.sx = -L[8]; this.sy = -L[9]; this.sz = -L[10];
    this.most = this.cam.far - this.cam.near;
    const soft = cs.soft, pad = 3 + r * (soft ? Math.max(0.1, (soft.slack[this.i] ?? 0.1) + (soft.pad || 0) + 0.04) : 0.1);
    const near = (soft && D.x < FOG ? -1e10 : D.x) - pad, far = D.y + pad;
    this.floor = lowNear(M[12] - M[8] * D.y * 0.5, M[14] - M[10] * D.y * 0.5, r + pad) - SINK;
    const e = M, tx = 1 / E[0], ty = 1 / E[5];
    const put = (k: number, x: number, y: number, z: number, d: number) => {
      const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
      const X = e[0] * x + e[4] * y + e[8] * z, Y = e[1] * x + e[5] * y + e[9] * z, Z = e[2] * x + e[6] * y + e[10] * z, o = k * 4;
      this.P[o] = X; this.P[o + 1] = Y; this.P[o + 2] = Z; this.P[o + 3] = d - (X * e[12] + Y * e[13] + Z * e[14]);
    };
    put(0, 1, 0, -tx, pad); put(1, -1, 0, -tx, pad); put(2, 0, 1, -ty, pad); put(3, 0, -1, -ty, pad);
    put(4, 0, 0, -1, -near); put(5, 0, 0, 1, far);
    return this;
  }

  hits(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (!this.on || !culling) return true;
    const P = this.P, len = Math.min(this.most, Math.max(0, y1 - this.floor) / -this.sy);
    const ox = this.sx * len, oy = this.sy * len, oz = this.sz * len;
    for (let o = 0; o < 24; o += 4) {
      const a = P[o], b = P[o + 1], c = P[o + 2];
      let d = a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + P[o + 3];
      d += Math.max(0, a * ox + b * oy + c * oz);
      if (d < 0) return false;
    }
    return true;
  }
}

function find() {
  for (const o of scene!.children) {
    const s = (o as THREE.DirectionalLight).shadow as unknown as Cascades | undefined;
    if (s && Array.isArray(s.cams) && Array.isArray(s.data) && Array.isArray(s.splits) && s.cams.length === s.data.length) {
      cascades = s;
      s.cams.forEach((c, i) => passes.set(c, new Pass(i, c as THREE.OrthographicCamera)));
      return;
    }
  }
}

export function castReach(camera: THREE.Camera): Reach | null {
  if (!view || !(camera as THREE.OrthographicCamera).isOrthographicCamera) return null;
  if (!cascades) { if (tries++ % 2000 === 0) find(); if (!cascades) return null; }
  if (passes.size !== cascades.cams.length) { cascades = null; passes.clear(); find(); if (!cascades) return null; }
  const p = passes.get(camera)?.update(cascades, view);
  return p ?? null;
}

export interface Floor { readonly all: number; under(x0: number, z0: number, x1: number, z1: number): number }
let floor: Floor | null = null;

export function shadowFloor(root: THREE.Object3D): Floor | null {
  const G = ground;
  if (!G || scene !== root) return null;
  if (floor) return floor;
  const col = (x: number) => Math.min(G.w - 1, Math.max(0, Math.floor((x - G.x) / CELL))), row = (z: number) => Math.min(G.h - 1, Math.max(0, Math.floor((z - G.z) / CELL)));
  return (floor = { all: G.all - SINK, under(x0, z0, x1, z1) {
    const i0 = col(x0), i1 = col(x1), j1 = row(z1);
    let m = Infinity;
    for (let j = row(z0); j <= j1; j++) for (let i = i0; i <= i1; i++) m = Math.min(m, G.low[j * G.w + i]);
    return (Number.isFinite(m) ? m : G.all) - SINK;
  } });
}
