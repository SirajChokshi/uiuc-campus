
import * as THREE from 'three/webgpu';
import { inPolygon, wrapAngle, yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Estate } from '../../estate.ts';
import { toLocal2, toWorld2, type Frame2 } from '../../fit.ts';
import { obj, point, type P3 } from '../../meta.ts';
import type { StageSpot } from './stage.ts';

const R = 1.5, CELL = 0.05, N = Math.round((2 * R) / CELL);
const SOFT = /curtain|blind|drape|decal|glass|shadow/i;

export interface Box { c: P3; s: P3; yaw: number; kind: string }

export class Patch {
  private T: Float32Array;
  private cells: number[][] = Array.from({ length: N * N }, () => []);
  readonly count: number;

  constructor(tris: ArrayLike<number>) {
    this.T = Float32Array.from(tris); this.count = this.T.length / 9;
    const T = this.T;
    for (let k = 0; k < T.length; k += 9) {
      const i0 = this.cell(Math.min(T[k], T[k + 3], T[k + 6])), i1 = this.cell(Math.max(T[k], T[k + 3], T[k + 6]));
      const j0 = this.cell(Math.min(T[k + 2], T[k + 5], T[k + 8])), j1 = this.cell(Math.max(T[k + 2], T[k + 5], T[k + 8]));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.cells[j * N + i].push(k);
    }
  }
  private cell(v: number) { return Math.max(0, Math.min(N - 1, Math.floor((v + R) / CELL))); }
  get tris(): Float32Array { return this.T; }

  private over(k: number, x: number, z: number) {
    const T = this.T, ax = T[k], az = T[k + 2], bx = T[k + 3], bz = T[k + 5], cx = T[k + 6], cz = T[k + 8];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-10) return NaN;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
    return u < 0 || v < 0 || w < 0 ? NaN : u * T[k + 1] + v * T[k + 4] + w * T[k + 7];
  }
  private at(x: number, z: number) { return Math.abs(x) >= R || Math.abs(z) >= R ? [] : this.cells[this.cell(z) * N + this.cell(x)]; }
  top(x: number, z: number, lo: number, hi: number) {
    let best = -Infinity;
    for (const k of this.at(x, z)) { const y = this.over(k, x, z); if (y >= lo && y <= hi && y > best) best = y; }
    return best > -Infinity ? best : null;
  }
  under(x: number, z: number, lo: number, hi: number) {
    let best = Infinity;
    for (const k of this.at(x, z)) { const y = this.over(k, x, z); if (y >= lo && y <= hi && y < best) best = y; }
    return best < Infinity ? best : null;
  }
  reach(x: number, y: number, z: number, dx: number, dz: number, max: number) {
    const T = this.T, seen = new Set<number>();
    let best = max;
    for (let t = 0; t <= best + CELL; t += CELL / 2) {
      for (const k of this.at(x + dx * t, z + dz * t)) {
        if (seen.has(k)) continue;
        seen.add(k);
        const e1x = T[k + 3] - T[k], e1y = T[k + 4] - T[k + 1], e1z = T[k + 5] - T[k + 2], e2x = T[k + 6] - T[k], e2y = T[k + 7] - T[k + 1], e2z = T[k + 8] - T[k + 2];
        const px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y, det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = x - T[k], sy = y - T[k + 1], sz = z - T[k + 2], u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (dx * qx + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (d > 0 && d < best) best = d;
      }
    }
    return best;
  }
}

export function shownModel(e: Estate) { return e.group.children.find((c) => c.visible && !(c as THREE.Mesh).isMesh) ?? null; }

function gather(e: Estate, level: number, [cx, y0, cz]: P3, ceiling: number, without: THREE.Object3D[]) {
  const root = shownModel(e), out: number[] = [];
  if (!root) return new Patch(out);
  const name = e.spec.floors.find((f) => f.level === level)?.node, node = (name && root.getObjectByName(name)) || root;
  node.updateWorldMatrix(true, true);
  const inv = e.group.matrixWorld.clone().invert().premultiply(new THREE.Matrix4().makeTranslation(-cx, -y0, -cz));
  const doors = new Set(e.spec.doors.map((d) => d.node)), M = new THREE.Matrix4(), I = new THREE.Matrix4(), box = new THREE.Box3();
  const area = new THREE.Box3(new THREE.Vector3(-R, -0.2, -R), new THREE.Vector3(R, ceiling, R));
  let V = new Float32Array(0);
  const take = (g: THREE.BufferGeometry, m: THREE.Matrix4) => {
    if (!g.boundingBox) g.computeBoundingBox();
    if (!box.copy(g.boundingBox!).applyMatrix4(m).intersectsBox(area)) return;
    const P = g.attributes.position, idx = g.index?.array, n = P.count, q = m.elements;
    if (V.length < n * 3) V = new Float32Array(n * 3);
    const raw = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !P.normalized && P.itemSize === 3 ? P.array : null;
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      const x = raw ? raw[k] : P.getX(i), y = raw ? raw[k + 1] : P.getY(i), z = raw ? raw[k + 2] : P.getZ(i);
      V[k] = q[0] * x + q[4] * y + q[8] * z + q[12]; V[k + 1] = q[1] * x + q[5] * y + q[9] * z + q[13]; V[k + 2] = q[2] * x + q[6] * y + q[10] * z + q[14];
    }
    const total = idx ? idx.length : n;
    for (let t = 0; t + 2 < total; t += 3) {
      const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
      if ((V[a] > R && V[b] > R && V[c] > R) || (V[a] < -R && V[b] < -R && V[c] < -R)) continue;
      if ((V[a + 2] > R && V[b + 2] > R && V[c + 2] > R) || (V[a + 2] < -R && V[b + 2] < -R && V[c + 2] < -R)) continue;
      if ((V[a + 1] > ceiling && V[b + 1] > ceiling && V[c + 1] > ceiling) || (V[a + 1] < -0.2 && V[b + 1] < -0.2 && V[c + 1] < -0.2)) continue;
      out.push(V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2]);
    }
  };
  const walk = (o: THREE.Object3D) => {
    const id: string = o.userData.name ?? o.name;
    if (doors.has(o.name) || without.includes(o) || id.startsWith('shadow_proxy') || id === 'exterior' || (o as { _standIn?: boolean })._standIn || (o as { _castOnly?: boolean })._castOnly) return;
    const m = o as THREE.Mesh & { isInstancedMesh?: boolean; isBatchedMesh?: boolean }, mat = m.material as THREE.Material | undefined;
    if (m.isMesh && !m.isBatchedMesh && mat && !Array.isArray(mat) && m.geometry?.attributes.position?.array?.length && (!m.geometry.index || m.geometry.index.array?.length)
      && !mat.transparent && !(mat.alphaTest > 0) && !SOFT.test(mat.name ?? '')) {
      M.multiplyMatrices(inv, m.matrixWorld);
      if (m.isInstancedMesh) {
        const im = m as unknown as THREE.InstancedMesh, base = M.clone();
        for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, I); take(m.geometry, M.multiplyMatrices(base, I)); }
      } else take(m.geometry, M);
    }
    for (const c of o.children) walk(c);
  };
  walk(node);
  return new Patch(out);
}

export interface Fixture {
  act: string;
  h: number;
  stand: [number, number];
  face: number | null;
  out: number;
  clear: number;
  patch: Patch;
  box: Box | null;
  boxes: Box[];
  inRoom(x: number, z: number): boolean;
  W(x: number, y: number, z: number): V3;
  L(v: V3): P3;
  turn: number;
}

export function gap(b: Box, x: number, z: number) {
  const [u, v] = toLocal2({ x: b.c[0], z: b.c[2], yaw: b.yaw, w: 0, d: 0 }, x, z);
  return Math.hypot(Math.max(0, Math.abs(u) - b.s[0] / 2), Math.max(0, Math.abs(v) - b.s[2] / 2));
}

export function entryOf(e: Estate, sp: StageSpot) {
  const t = e.L(sp.at), list = e.entry.extra?.interactions;
  return (Array.isArray(list) ? list.map(obj) : []).find((i) => {
    if (i.act !== sp.act) return false;
    const w = point(i.position), p = point(i.local) ?? (w && e.L({ x: w[0], y: w[1], z: w[2] }));
    return !!p && Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]) < 0.05;
  }) ?? null;
}

const known = new WeakMap<StageSpot, Fixture>();

export function fixtureOf(e: Estate, sp: StageSpot, without: THREE.Object3D[] = []): Fixture {
  const had = known.get(sp);
  if (had) return had;
  const [cx, y0, cz] = e.L(sp.at), [ox, , oz] = e.U([0, 0, 0]);
  const tx = sp.target[0] - ox, tz = sp.target[2] - oz, h = sp.target[1] - y0;
  const storey = [...e.spec.floors].reverse().find((f) => y0 > f.y - 0.5) ?? e.spec.floors[0], clear = storey.clear;
  const raw = entryOf(e, sp), seat = raw?.seatYaw;
  const boxes = e.spec.boxes.filter((b) => b.kind !== 'floor' && b.kind !== 'ceiling' && b.c[1] + b.s[1] / 2 > y0 + 0.15 && b.c[1] - b.s[1] / 2 < y0 + 2 && Math.hypot(b.c[0] - tx, b.c[2] - tz) < 4 + Math.max(b.s[0], b.s[2]) / 2)
    .map((b): Box => ({ c: [b.c[0] - tx, b.c[1] - y0, b.c[2] - tz], s: b.s, yaw: b.yaw, kind: b.kind }));
  const box = boxes.filter((b) => b.kind !== 'wall' && b.kind !== 'solid' && b.c[1] - b.s[1] / 2 < 0.8 && Math.min(b.s[0], b.s[2]) > 0.3 && gap(b, 0, 0) < 0.15)
    .sort((a, b) => gap(a, 0, 0) - gap(b, 0, 0) || Math.hypot(a.c[0], a.c[2]) - Math.hypot(b.c[0], b.c[2]))[0] ?? null;
  const room = e.spec.rooms.find((r) => r.id === sp.room);
  const frame: Frame2 = { x: 0, z: 0, yaw: e.spec.yaw, w: 0, d: 0 }, o = e.W([tx, y0, tz]);
  frame.x = o.x; frame.z = o.z;
  const stand: [number, number] = [cx - tx, cz - tz];
  const f: Fixture = {
    act: sp.act, h, stand, clear, boxes, box, turn: e.spec.yaw,
    face: typeof seat === 'number' && Number.isFinite(seat) ? wrapAngle(seat - e.spec.yaw) : null,
    out: Math.hypot(...stand) > 0.05 ? yawFromDir(...stand) : wrapAngle((sp.yaw ?? 0) + Math.PI),
    patch: gather(e, storey.level, [tx, y0, tz], clear - 0.03, without),
    inRoom: (x, z) => !room || inPolygon(room.poly, x + tx, z + tz),
    W: (x, y, z) => { const [a, b] = toWorld2(frame, x, z); return { x: a, y: o.y + y, z: b }; },
    L: (v) => { const [a, b] = toLocal2(frame, v.x, v.z); return [a, v.y - o.y, b]; },
  };
  if (f.patch.count) known.set(sp, f);
  return f;
}

export function frontOf(f: Fixture) {
  if (f.face !== null && Math.abs(wrapAngle(f.face - f.out)) < 1.3) return f.face;
  const base = f.box?.yaw ?? 0;
  return wrapAngle(base + Math.round(wrapAngle(f.out - base) / (Math.PI / 2)) * (Math.PI / 2));
}

const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];

export function hobOf(f: Fixture) {
  const [fx, fz] = yawForward(frontOf(f)), P = f.patch;
  let x = 0, z = 0;
  if (f.box && Math.max(f.box.s[0], f.box.s[2]) < 1.1) [x, , z] = f.box.c;
  const ys: number[] = [];
  for (const a of [-0.15, 0, 0.15]) for (const b of [-0.15, 0, 0.15]) { const y = P.top(x + a, z + b, 0.6, 1.25); if (y !== null) ys.push(y); }
  const lid = f.box ? f.box.c[1] + f.box.s[1] / 2 : 0;
  const y = ys.length >= 3 ? median(ys) : f.h > 0.75 && f.h < 1.15 ? f.h : lid > 0.75 && lid < 1.1 ? lid : 0.92;
  let edge = 0.32;
  if (ys.length >= 3) for (edge = 0.1; edge < 0.6; edge += 0.02) if (P.top(x + fx * edge, z + fz * edge, y - 0.12, y + 0.15) === null) break;
  const roof = P.under(x, z, y + 0.25, f.clear) ?? f.clear;
  const burners: P3[] = [];
  for (const a of [0.13, -0.13]) for (const s of [-0.16, 0.16]) {
    const bx = x + fx * a - fz * s, bz = z + fz * a + fx * s;
    if (![[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]].some(([i, j]) => P.top(bx + i, bz + j, y + 0.07, y + 0.4) !== null)) burners.push([bx, y, bz]);
  }
  if (!burners.length) burners.push([x, y, z]);
  return { x, y, z, fx, fz, edge, room: Math.max(0.3, roof - y), burners };
}

export function sprayOf(f: Fixture) {
  const P = f.patch, T = P.tris, [fx, fz] = yawForward(frontOf(f));
  const wall = (x: number, z: number, dx: number, dz: number, max: number) => Math.max(...[[-0.15, 1.4], [0.15, 1.4], [0, 1.25]].map(([s, y]) => P.reach(x - dz * s, y, z + dx * s, dx, dz, max)));
  const dirs = [[-fx, -fz], [-fz, fx], [fz, -fx]].map(([dx, dz]) => ({ dx, dz, d: wall(0, 0, dx, dz, 1.4) }));
  const floor = P.top(0, 0, -0.15, 0.45) ?? 0;
  const G = 0.05, hi = Math.min(2.25, f.clear - 0.15), small: P3[] = [], low: P3[] = [];
  const bins = new Map<number, { n: number; x: number; y: number; z: number }>();
  for (let k = 0; k < T.length; k += 9) {
    const y = (T[k + 1] + T[k + 4] + T[k + 7]) / 3;
    if (y < 0.4 || y > hi) continue;
    if (Math.max(Math.abs(T[k] - T[k + 3]), Math.abs(T[k + 2] - T[k + 8]), Math.abs(T[k + 1] - T[k + 4]), Math.abs(T[k + 2] - T[k + 5]), Math.abs(T[k] - T[k + 6])) > 0.12) continue;
    const x = (T[k] + T[k + 3] + T[k + 6]) / 3, z = (T[k + 2] + T[k + 5] + T[k + 8]) / 3;
    if (x * fx + z * fz > 0.15) continue;
    if (y < 1.5) { low.push([x, y, z]); continue; }
    small.push([x, y, z]);
    if (dirs.some((q) => q.d < 1.4 && q.d - (x * q.dx + z * q.dz) < 0.07)) continue;
    const key = (Math.floor(x / G) + 100) * 1000 + Math.floor(z / G) + 100;
    let b = bins.get(key);
    if (!b) bins.set(key, (b = { n: 0, x: 0, y: 0, z: 0 }));
    b.n++; b.x += x; b.y += y; b.z += z;
  }
  const seeds: { x: number; y: number; z: number; n: number; wide: number }[] = [];
  for (const [key, b] of bins) {
    if (b.n < 4) continue;
    let n = 0, x = 0, y = 0, z = 0, wide = 0;
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
      const c = bins.get(key + i * 1000 + j); if (!c) continue;
      if (Math.abs(i) > 2 || Math.abs(j) > 2) { wide += c.n; continue; }
      n += c.n; x += c.x; y += c.y; z += c.z;
    }
    if (n >= 24) seeds.push({ x: x / n, y: y / n, z: z / n, n, wide });
  }
  seeds.sort((a, b) => b.n - b.wide / 4 - (a.n - a.wide / 4));
  const tried: typeof seeds = [];
  let best: { x: number; y: number; z: number; w: number; score: number } | null = null;
  for (const s of seeds) {
    if (tried.length >= 6) break;
    if (tried.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 0.2)) continue;
    tried.push(s);
    const body = small.filter((p) => Math.hypot(p[0] - s.x, p[2] - s.z) < 0.12 && Math.abs(p[1] - s.y) < 0.15);
    if (body.length < 12) continue;
    const lo = Math.min(...body.map((p) => p[1]));
    if (low.filter((p) => p[1] > 1.1 && Math.hypot(p[0] - s.x, p[2] - s.z) < 0.04).length > 30 && P.top(s.x, s.z, 1.2, lo - 0.1) !== null) continue;
    dirs.forEach((q, w) => {
      if (q.d >= 1.4) return;
      const off = q.d - (s.x * q.dx + s.z * q.dz), side = s.z * q.dx - s.x * q.dz;
      if (off < 0.07 || off > 0.4) return;
      const toward = (p: P3) => (p[0] - s.x) * q.dx + (p[2] - s.z) * q.dz, across = (p: P3) => Math.abs((p[2] - s.z) * q.dx - (p[0] - s.x) * q.dz);
      let arm = 0, taps = 0;
      for (const p of small) { const t = toward(p); if (t > off - 0.08 && t < off + 0.01 && across(p) < 0.06 && p[1] > s.y - 0.1 && p[1] < s.y + 0.2) arm++; }
      for (const p of low) { const t = toward(p); if (t > -0.05 && t < off + 0.01 && across(p) < 0.2) taps++; }
      const score = Math.log(s.n) - 2 * Math.log(1 + s.wide / 10) - Math.abs(side) * 3 - Math.hypot(s.x, s.z) + Math.log(1 + arm) * 0.8 + Math.log(1 + taps) * 0.6;
      if (!best || score > best.score) best = { x: s.x, y: Math.max(lo, s.y - 0.06), z: s.z, w, score };
    });
  }
  const found = best as { x: number; y: number; z: number; w: number } | null;
  let head: P3, dx: number, dz: number;
  if (found) { head = [found.x, found.y, found.z]; dx = -dirs[found.w].dx; dz = -dirs[found.w].dz; }
  else {
    const q = (dirs[0].d < 0.9 && dirs[0].d > 0.3) || dirs[1].d >= 1.4 ? dirs[0] : dirs[1], d = Math.max(0, Math.min(q.d, 0.9) - 0.15);
    head = [q.dx * d, Math.min(1.9, f.clear - 0.3), q.dz * d]; dx = -q.dx; dz = -q.dz;
  }
  const ahead = wall(head[0], head[2], dx, dz, 1.2), throwTo = Math.max(0.2, Math.min(0.55, ahead * 0.55));
  const side = Math.max(-0.25, Math.min(0.25, (head[2] * dx - head[0] * dz) * 0.7));
  let ex = dx * throwTo + dz * side, ez = dz * throwTo - dx * side;
  const len = Math.hypot(ex, ez), free = P.reach(head[0], 1.0, head[2], ex / len, ez / len, len + 0.15);
  if (free < len + 0.15) { const k = Math.max(0.1, free - 0.15) / len; ex *= k; ez *= k; }
  const land = P.top(head[0] + ex, head[2] + ez, -0.15, 0.45) ?? floor;
  return { head, dx: ex, dz: ez, land, found: !!found };
}

export function stanceOf(f: Fixture) {
  const h = hobOf(f), { fx, fz } = h;
  const x = h.x + fx * (h.edge + 0.3) - fz * 0.22, z = h.z + fz * (h.edge + 0.3) + fx * 0.22;
  if (!f.inRoom(x, z) || f.boxes.some((b) => gap(b, x, z) < 0.15)) return null;
  const look: P3 = [h.x, h.y, h.z];
  return { x, z, yaw: yawFromDir(look[0] - x, look[2] - z), look };
}

export function open(f: Fixture, x: number, y: number, z: number, dx: number, dz: number, max: number) {
  let d = f.patch.reach(x, y, z, dx, dz, max);
  for (const b of f.boxes) {
    if (y < b.c[1] - b.s[1] / 2 || y > b.c[1] + b.s[1] / 2 || gap(b, x, z) <= 0) continue;
    for (let t = 0.1; t < d; t += 0.1) if (gap(b, x + dx * t, z + dz * t) <= 0) { d = t; break; }
  }
  for (let t = 0.1; t < d; t += 0.1) if (!f.inRoom(x + dx * t, z + dz * t)) { d = t - 0.1; break; }
  return d;
}

export function viewOf(f: Fixture, spray?: ReturnType<typeof sprayOf>) {
  const base = frontOf(f);
  let at: P3, turns: number[], far: number, eye: number, ahead = 0;
  if (f.act === 'cook') {
    const h = hobOf(f);
    at = [h.x, h.y + 0.25, h.z]; turns = [60, 50, 70, 40, -60, -50, -70, -40]; far = 1.3; eye = 1.85; ahead = 0.7;
  } else {
    const s = spray ?? sprayOf(f);
    at = [s.head[0] + s.dx * 0.6, 1.15, s.head[2] + s.dz * 0.6]; turns = [0, 10, -10, 20, -20, 35, -35, 50, -50]; far = 1.4; eye = Math.min(1.7, f.clear - 0.3);
  }
  const [bx, bz] = yawForward(base), ox = at[0] + bx * ahead, oz = at[2] + bz * ahead, least = 0.8;
  let best: P3 | null = null, top = -Infinity;
  turns.forEach((t, i) => {
    const [dx, dz] = yawForward(base + (t * Math.PI) / 180);
    const d = Math.min(far, Math.min(open(f, ox, eye, oz, dx, dz, far + 0.2), open(f, ox, Math.max(at[1], 1.3), oz, dx, dz, far + 0.2)) - (ahead ? 0.2 : 0.15));
    if (d < least) return;
    const c: P3 = [ox + dx * d, eye, oz + dz * d];
    let score = d - i * (ahead ? 0.1 : 0.04);
    if (spray) {
      const hx = c[0] - spray.head[0], hz = c[2] - spray.head[2], l = Math.hypot(hx, hz);
      if (f.patch.reach(spray.head[0], eye, spray.head[2], hx / l, hz / l, l) < l - 0.02) score -= 1;
    }
    if (score > top) { top = score; best = c; }
  });
  const from = best as P3 | null;
  return from && { from: f.W(...from), at: f.W(...at) };
}
