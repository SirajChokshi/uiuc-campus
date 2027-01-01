
import * as THREE from 'three/webgpu';
import type { Polygon } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { roleOf } from '../hifi-spec.ts';

const CELL = 0.5;
const MARGIN = 6;
const LEAST = 12;
const UNDER = 0.3;
const STEP = 0.6;
const DEEP = 1.5;
const UP = 0.5;
const DROP = 0.1;
const MOST = 20000;
export const CAP = 'shadow_proxy_roofcap';

export interface Plan {
  floors: readonly { level: number; y: number; clear: number }[];
  rooms: readonly { level: number; poly: Polygon }[];
}

type Std = THREE.MeshPhysicalMaterial;
const nameOf = (o: THREE.Object3D): string => o.userData.name ?? o.name;

function cover(G: Grid, T: ArrayLike<number>, o: number, f: (k: number, y: number) => void) {
  const ax = (T[o] - G.x0) / CELL, az = (T[o + 2] - G.z0) / CELL, bx = (T[o + 3] - G.x0) / CELL, bz = (T[o + 5] - G.z0) / CELL, cx = (T[o + 6] - G.x0) / CELL, cz = (T[o + 8] - G.z0) / CELL;
  const ar = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  if (Math.abs(ar) < 1e-9) return;
  const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(G.w - 1, Math.floor(Math.max(ax, bx, cx)));
  const j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(G.h - 1, Math.floor(Math.max(az, bz, cz)));
  if (i0 === i1 && (Math.max(ax, bx, cx) < i0 + 0.499 || Math.min(ax, bx, cx) > i0 + 0.501)) return;
  if (j0 === j1 && (Math.max(az, bz, cz) < j0 + 0.499 || Math.min(az, bz, cz) > j0 + 0.501)) return;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = i + 0.5, pz = j + 0.5;
    const u = ((bx - px) * (cz - pz) - (bz - pz) * (cx - px)) / ar, v = ((cx - px) * (az - pz) - (cz - pz) * (ax - px)) / ar, w = 1 - u - v;
    if (u >= -1e-6 && v >= -1e-6 && w >= -1e-6) f(j * G.w + i, u * T[o + 1] + v * T[o + 4] + w * T[o + 7]);
  }
}

interface Part { g: THREE.BufferGeometry; e: number[]; casts: boolean; both: boolean; flip: boolean; W?: Float32Array }
interface Grid { x0: number; z0: number; w: number; h: number; ceil: Float32Array }

function plan({ floors, rooms }: Plan): Grid | null {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const r of rooms) for (const [x, z] of r.poly[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (!(x1 > x0 && z1 > z0)) return null;
  x0 -= MARGIN; z0 -= MARGIN;
  const w = Math.ceil((x1 + MARGIN - x0) / CELL), h = Math.ceil((z1 + MARGIN - z0) / CELL), ceil = new Float32Array(w * h).fill(-Infinity);
  const xs: number[] = [], top = new Map(floors.map((f) => [f.level, f.y + f.clear]));
  for (const r of rooms) {
    const y = top.get(r.level);
    if (y === undefined) continue;
    let c = Infinity, d = -Infinity;
    for (const [, z] of r.poly[0]) { c = Math.min(c, z); d = Math.max(d, z); }
    for (let j = Math.floor((c - z0) / CELL); j <= Math.floor((d - z0) / CELL); j++) {
      const z = z0 + (j + 0.5) * CELL;
      xs.length = 0;
      for (const ring of r.poly) for (let i = 0, q = ring.length - 1; i < ring.length; q = i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[q];
        if (az > z !== bz > z) xs.push(ax + ((bx - ax) * (z - az)) / (bz - az));
      }
      xs.sort((a, b) => a - b);
      for (let n = 0; n + 1 < xs.length; n += 2) for (let i = Math.ceil((xs[n] - x0) / CELL - 0.5), e = Math.floor((xs[n + 1] - x0) / CELL - 0.5); i <= e; i++) {
        const k = j * w + i;
        if (y > ceil[k]) ceil[k] = y;
      }
    }
  }
  return { x0, z0, w, h, ceil };
}

export function openRoof(root: THREE.Object3D, spec: Plan): Float32Array {
  const it = roofing(root, spec);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

function* roofing(root: THREE.Object3D, spec: Plan): Generator<void, Float32Array> {
  const none = new Float32Array(0), G = plan(spec);
  if (!G) return none;
  let low = Infinity;
  for (const y of G.ceil) if (y > -Infinity && y < low) low = y;
  if (low === Infinity) return none;
  low -= UNDER;

  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  const shut = new Float32Array(G.w * G.h).fill(-Infinity), roof = new Float32Array(G.w * G.h).fill(-Infinity);
  const close = (k: number, y: number) => { if (y > shut[k]) shut[k] = y; };
  const raise = (k: number, y: number) => { if (y > roof[k]) roof[k] = y; };
  const T = new Float64Array(9), casters: Part[] = [], open: Part[] = [];
  let spare = new Float32Array(0), order = new Uint32Array(0);

  const take = (p: Part, f: () => boolean | void, within?: number[]) => {
    const { g, e, casts, both, flip } = p;
    const P = g.attributes.position as THREE.BufferAttribute, n = (g.index ?? P).count;
    let W = p.W ?? (casts ? spare : new Float32Array(P.count * 3));
    if (W.length < P.count * 3) W = spare = new Float32Array(P.count * 3);
    if (!p.W) {
      const raw = P.isBufferAttribute && P.itemSize === 3 && !P.normalized ? P.array : null;
      const e0 = e[0], e1 = e[1], e2 = e[2], e4 = e[4], e5 = e[5], e6 = e[6], e8 = e[8], e9 = e[9], e10 = e[10], e12 = e[12], e13 = e[13], e14 = e[14];
      for (let i = 0, a = 0; i < P.count; i++, a += 3) {
        const x = raw ? raw[a] : P.getX(i), y = raw ? raw[a + 1] : P.getY(i), z = raw ? raw[a + 2] : P.getZ(i);
        W[a] = e0 * x + e4 * y + e8 * z + e12; W[a + 1] = e1 * x + e5 * y + e9 * z + e13; W[a + 2] = e2 * x + e6 * y + e10 * z + e14;
      }
      if (!casts) p.W = W;
    }
    if (order.length < n) order = new Uint32Array(n);
    const X = order;
    if (g.index) X.set(g.index.array); else for (let i = 0; i < n; i++) X[i] = i;
    const x0 = within ? within[0] : -Infinity, z0 = within ? within[1] : -Infinity, x1 = within ? within[2] : Infinity, z1 = within ? within[3] : Infinity;
    const sign = flip ? -1 : 1;
    for (let i = 0; i + 2 < n; i += 3) {
      const a = X[i] * 3, b = X[i + 1] * 3, c = X[i + 2] * 3;
      const ay = W[a + 1], by = W[b + 1], cy = W[c + 1];
      if (ay < low && by < low && cy < low) continue;
      const ax = W[a], az = W[a + 2], bx = W[b], bz = W[b + 2], cx = W[c], cz = W[c + 2];
      if ((ax < x0 && bx < x0 && cx < x0) || (az < z0 && bz < z0 && cz < z0) || (ax > x1 && bx > x1 && cx > x1) || (az > z1 && bz > z1 && cz > z1)) continue;
      if (!casts) {
        const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, rise = both ? Math.abs(ny) : sign * ny;
        const q = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (q > 1e-5 && rise < UP * q * 0.999) continue;
        if (!(q > 1e-5 && rise > UP * q * 1.001)) {
          const l = Math.hypot(nx, ny, nz);
          if (l < 1e-6 || rise < UP * l) continue;
        }
      }
      T[0] = ax; T[1] = ay; T[2] = az; T[3] = bx; T[4] = by; T[5] = bz; T[6] = cx; T[7] = cy; T[8] = cz;
      if (f()) return true;
    }
    return false;
  };
  const lift = () => cover(G, T, 0, raise), seal = () => cover(G, T, 0, close);
  const part = (g: THREE.BufferGeometry, at: THREE.Matrix4, casts: boolean, both: boolean): Part => ({ g, e: at.elements.slice(), casts, both, flip: at.determinant() < 0 });
  const walk = (o: THREE.Object3D) => {
    if ((o !== root && !o.visible) || nameOf(o) === 'interior' || o.name === CAP) return;
    for (const c of o.children) walk(c);
    const m = o as THREE.Mesh, g = m.geometry, s = m.material as Std;
    if (!m.isMesh || !g?.attributes.position?.array || (g.index && !g.index.array) || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || !s || Array.isArray(s)) return;
    if (s.transparent || s.alphaTest > 0 || s.transmission > 0) return;
    const im = m as THREE.InstancedMesh;
    if (!m.castShadow && (im.isInstancedMesh || roleOf(s.name ?? '', { clear: false, extras: s.userData }) !== 'surface')) return;
    M.multiplyMatrices(inv, m.matrixWorld);
    if (!g.boundingBox) g.computeBoundingBox();
    if (!im.isInstancedMesh) {
      if (g.boundingBox!.clone().applyMatrix4(M).max.y < low) return;
      if (m.castShadow) casters.push(part(g, M, true, true));
      else { const p = part(g, M, false, s.side === THREE.DoubleSide); open.push(p); }
      return;
    }
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, I); casters.push(part(g, I.clone().premultiply(M), true, true)); }
  };
  walk(root);
  for (const p of open) { take(p, lift); yield; }
  let some = 0;
  for (let k = 0; k < roof.length; k++) if (G.ceil[k] > -Infinity && roof[k] >= G.ceil[k] - UNDER) some++;
  if (some * CELL * CELL < LEAST) return none;
  let i0 = G.w, j0 = G.h, i1 = -1, j1 = -1;
  for (let k = 0; k < roof.length; k++) if (roof[k] > -Infinity) {
    const i = k % G.w, j = (k / G.w) | 0;
    if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
  }
  const within = [G.x0 + (i0 - 1) * CELL, G.z0 + (j0 - 1) * CELL, G.x0 + (i1 + 2) * CELL, G.z0 + (j1 + 2) * CELL];
  for (const p of casters) { take(p, seal, within); yield; }

  const on = new Uint8Array(shut.length), todo: number[] = [];
  for (let k = 0; k < on.length; k++) {
    const c = G.ceil[k] - UNDER;
    if (c > -Infinity && roof[k] >= c && shut[k] < c) { on[k] = 1; todo.push(k); }
  }
  if (todo.length * CELL * CELL < LEAST) return none;
  while (todo.length) {
    const k = todo.pop()!, i = k % G.w;
    for (const n of [i > 0 ? k - 1 : -1, i < G.w - 1 ? k + 1 : -1, k - G.w, k + G.w]) {
      if (n < 0 || n >= on.length || on[n] || G.ceil[n] > -Infinity) continue;
      if (Math.abs(roof[n] - roof[k]) <= STEP && shut[n] < roof[n] - STEP) { on[n] = 1; todo.push(n); }
    }
  }

  const out: number[] = [];
  let hit = false;
  const test = (k: number, y: number) => { if (on[k] && y >= roof[k] - DEEP && y >= G.ceil[k] - UNDER) hit = true; };
  const keep = () => {
    hit = false;
    cover(G, T, 0, test);
    if (!hit) {
      const i = Math.floor(((T[0] + T[3] + T[6]) / 3 - G.x0) / CELL), j = Math.floor(((T[2] + T[5] + T[8]) / 3 - G.z0) / CELL);
      if (i >= 0 && j >= 0 && i < G.w && j < G.h) test(j * G.w + i, (T[1] + T[4] + T[7]) / 3);
    }
    if (hit) for (let q = 0; q < 9; q++) out.push(q % 3 === 1 ? T[q] - DROP : T[q]);
    return out.length >= MOST * 9;
  };
  for (const p of open) { if (take(p, keep, within)) break; yield; }
  return Float32Array.from(out);
}

let mat: THREE.MeshBasicNodeMaterial | null = null;

export function capRoof(ctx: Pick<Ctx, 'renderer'>, root: THREE.Object3D, spec: Plan) {
  if (wants(ctx, root)) hang(root, openRoof(root, spec));
}

export async function capRoofGently(ctx: Pick<Ctx, 'renderer'>, root: THREE.Object3D, spec: Plan, rest: () => Promise<void> | undefined) {
  if (!wants(ctx, root)) return;
  const it = roofing(root, spec);
  for (;;) {
    const r = it.next();
    if (r.done) { if (wants(ctx, root)) hang(root, r.value); return; }
    const wait = rest();
    if (wait) await wait;
  }
}

const wants = (ctx: Pick<Ctx, 'renderer'>, root: THREE.Object3D) => !!ctx.renderer?.shadowMap?.enabled && !root.children.some((c) => c.name === CAP);

function hang(root: THREE.Object3D, pos: Float32Array) {
  if (!pos.length) return;
  if (!mat) { mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); mat.shadowSide = THREE.DoubleSide; }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.instanceCount = 0;
  const c = new THREE.Mesh(g, mat);
  c.name = CAP; c.castShadow = true; c.receiveShadow = false; c.matrixAutoUpdate = false;
  c.raycast = () => {};
  c.onBeforeShadow = () => { g.instanceCount = 1; };
  c.onAfterShadow = () => { g.instanceCount = 0; };
  root.add(c);
  const gone = () => { root.removeEventListener('removed', gone); c.removeFromParent(); g.dispose(); c.dispose(); };
  root.addEventListener('removed', gone);
}
