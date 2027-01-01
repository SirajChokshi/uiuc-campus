
import * as THREE from 'three/webgpu';
import type { Estate, EstateSpec } from '../../estate.ts';
import { obj, type P3 } from '../../meta.ts';
import { backToShut, leavesOf } from './fridge.ts';
import type { Placing } from './placings.ts';

interface Probe { x: number; z: number; drift?: number; top?: number; aside?: boolean }
const bed = (x: number, z: number): Probe => ({ x, z, drift: 10 });
const seat = (x: number, z: number): Probe => ({ x, z, drift: 8, top: 0.62 });
const desk = (x: number, z: number): Probe => ({ x, z, drift: 10, top: 1.0 });
const room = (x: number, z: number, top?: number): Probe => ({ x, z, top });
const stand = (x: number, z: number): Probe => ({ x, z, aside: true });

const LYING = [bed(0.25, 0.8), bed(0, 0.8), bed(-0.4, 0.75), bed(-0.7, 0.75), bed(0.1, 1.02), bed(-0.45, 1.0), bed(0.1, 0.58), bed(-0.4, 0.58)];
const SITTING = [bed(0, 0.52), room(-0.18, 0.15), room(0.18, 0.15)];
const STANDING = [stand(0, -0.05), stand(-0.22, -0.05), stand(0.22, -0.05), stand(0, -0.22)];
const STUDYING = [seat(-0.13, 0), seat(0.13, 0), seat(0, -0.06), seat(0, 0.08), desk(-0.15, -0.32), desk(0, -0.36), desk(0.15, -0.32), room(0, -0.3), room(0, 0), room(0, -0.14)];
const EATING = [room(0, -0.05), room(-0.22, -0.05), room(0.22, -0.05), room(0, -0.3), room(0.15, -0.28), room(0, 0.15)];

const RISE = 15, REACH = 20;
const SPREAD: [number, number][] = [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]];
const SOFT = /curtain|blind|drape|decal|glass|shadow/i;

function probesOf(p: Placing): Probe[] {
  if (p.act === 'desk') return STUDYING;
  if (p.act === 'fridge') return EATING;
  const show = p.variant ? undefined : p.show;
  return show === 'resting' ? LYING : show === 'seated' ? [...LYING, ...SITTING] : [...LYING, ...SITTING, ...STANDING];
}

export function detailedModel(e: Estate): THREE.Object3D | null {
  if (e.hifiModel && !e.reflecting) return null;
  return e.group.children.find((c) => c.visible && !(c as THREE.Mesh).isMesh) ?? null;
}

function fridgeDoors(extra: unknown) {
  const list = obj(extra).interactions;
  return new Set((Array.isArray(list) ? list : []).flatMap(leavesOf).flatMap((l) => [l.node, THREE.PropertyBinding.sanitizeNodeName(l.node)]));
}

interface Ray { o: P3; d: P3; lo: P3; hi: P3; hit: number }
const ray = (o: P3, d: P3): Ray => ({ o, d, hit: 1, lo: o.map((v, i) => Math.min(v, v + d[i])) as P3, hi: o.map((v, i) => Math.max(v, v + d[i])) as P3 });

export function survey(spec: EstateSpec, extra: unknown, group: THREE.Object3D, model: THREE.Object3D, level: number, floor: number, p: Placing): number[] | null {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw), m = p.left ? -1 : 1, top = 1.7 + Math.max(0, p.origin[1]);
  const px: number[] = [], pz: number[] = [], cap: number[] = [];
  for (const q of probesOf(p)) {
    const x = q.x * m, a = q.aside && p.aside ? p.aside : [0, 0];
    const X = p.origin[0] + a[0] + x * c + q.z * s, Z = p.origin[2] + a[1] - x * s + q.z * c;
    for (const [i, j] of SPREAD) { px.push(X + i); pz.push(Z + j); cap.push(q.top ?? top); }
  }
  const n = px.length, high = new Float32Array(n).fill(-1);
  const gx0 = Math.min(...px), gx1 = Math.max(...px), gz0 = Math.min(...pz), gz1 = Math.max(...pz);

  const [ex, ey, ez] = p.eye, rays = [ray(p.eye, [(p.look[0] - ex) * 0.8, (p.look[1] - ey) * 0.8, (p.look[2] - ez) * 0.8])];
  const far = Math.hypot(p.origin[0], p.origin[2]) || 1, reach = far + 0.6;
  if (p.act === 'fridge') {
    const ux = -p.origin[0] / far, uz = -p.origin[2] / far, y = Math.max(0.3, p.target[1] - floor);
    for (const k of [-0.12, 0, 0.12]) rays.push(ray([p.origin[0] - uz * k, y, p.origin[2] + ux * k], [ux * reach, 0, uz * reach]));
  }
  const x0 = Math.min(gx0, ...rays.map((r) => r.lo[0])), x1 = Math.max(gx1, ...rays.map((r) => r.hi[0]));
  const z0 = Math.min(gz0, ...rays.map((r) => r.lo[2])), z1 = Math.max(gz1, ...rays.map((r) => r.hi[2]));
  const y1 = Math.max(top, ...rays.map((r) => r.hi[1]));

  const name = spec.floors.find((f) => f.level === level)?.node, node = (name && model.getObjectByName(name)) || model;
  node.updateWorldMatrix(true, true);
  const inv = group.matrixWorld.clone().invert().premultiply(new THREE.Matrix4().makeTranslation(-p.target[0], -floor, -p.target[2]));
  const area = new THREE.Box3(new THREE.Vector3(x0, -0.2, z0), new THREE.Vector3(x1, y1, z1)), box = new THREE.Box3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  let V = new Float32Array(0), seen = 0;
  const take = (g: THREE.BufferGeometry, at: THREE.Matrix4) => {
    if (!g.boundingBox) g.computeBoundingBox();
    if (!box.copy(g.boundingBox!).applyMatrix4(at).intersectsBox(area)) return;
    const P = g.attributes.position, idx = g.index?.array, count = P.count, e = at.elements;
    if (V.length < count * 3) V = new Float32Array(count * 3);
    const raw = (P as THREE.BufferAttribute).isBufferAttribute && !P.normalized && P.itemSize === 3 ? P.array : null;
    for (let i = 0, k = 0; i < count; i++, k += 3) {
      const x = raw ? raw[k] : P.getX(i), y = raw ? raw[k + 1] : P.getY(i), z = raw ? raw[k + 2] : P.getZ(i);
      V[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; V[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; V[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const total = idx ? idx.length : count;
    for (let t = 0; t + 2 < total; t += 3) {
      const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, d = (idx ? idx[t + 2] : t + 2) * 3;
      const ax = V[a], bx = V[b], cx = V[d];
      if ((ax > x1 && bx > x1 && cx > x1) || (ax < x0 && bx < x0 && cx < x0)) continue;
      const az = V[a + 2], bz = V[b + 2], cz = V[d + 2];
      if ((az > z1 && bz > z1 && cz > z1) || (az < z0 && bz < z0 && cz < z0)) continue;
      const ay = V[a + 1], by = V[b + 1], cy = V[d + 1];
      if ((ay > y1 && by > y1 && cy > y1) || (ay < -0.2 && by < -0.2 && cy < -0.2)) continue;
      seen++;
      const lx = Math.min(ax, bx, cx), hx = Math.max(ax, bx, cx), lz = Math.min(az, bz, cz), hz = Math.max(az, bz, cz), ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy);
      if (hx >= gx0 && lx <= gx1 && hz >= gz0 && lz <= gz1 && ly <= top) {
        const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(det) > 1e-10) for (let i = 0; i < n; i++) {
          const x = px[i], z = pz[i];
          if (x < lx || x > hx || z < lz || z > hz || hy <= high[i]) continue;
          const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          const y = u * ay + v * by + w * cy;
          if (y <= cap[i] && y > high[i]) high[i] = y;
        }
      }
      for (const r of rays) {
        if (hx < r.lo[0] || lx > r.hi[0] || hz < r.lo[2] || lz > r.hi[2] || hy < r.lo[1] || ly > r.hi[1]) continue;
        const dx = r.d[0], dy = r.d[1], dz = r.d[2];
        const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
        const qx = dy * e2z - dz * e2y, qy = dz * e2x - dx * e2z, qz = dx * e2y - dy * e2x, k = e1x * qx + e1y * qy + e1z * qz;
        if (Math.abs(k) < 1e-12) continue;
        const sx = r.o[0] - ax, sy = r.o[1] - ay, sz = r.o[2] - az, u = (sx * qx + sy * qy + sz * qz) / k;
        if (u < 0 || u > 1) continue;
        const tx = sy * e1z - sz * e1y, ty = sz * e1x - sx * e1z, tz = sx * e1y - sy * e1x, v = (dx * tx + dy * ty + dz * tz) / k;
        if (v < 0 || u + v > 1) continue;
        const f = (e2x * tx + e2y * ty + e2z * tz) / k;
        if (f > 0 && f < r.hit) r.hit = f;
      }
    }
  };
  const doors = new Set(spec.doors.map((d) => d.node)), fridges = fridgeDoors(extra);
  const walk = (o: THREE.Object3D, to: THREE.Matrix4) => {
    const id: string = o.userData.name ?? o.name, flags = o as { _standIn?: boolean; _castOnly?: boolean };
    if (doors.has(o.name) || id.startsWith('shadow_proxy') || id === 'exterior' || flags._standIn || flags._castOnly) return;
    const shut = fridges.has(o.name) || fridges.has(id) ? backToShut(o) : null;
    if (shut) to = to.clone().multiply(shut);
    const mesh = o as THREE.InstancedMesh & { isBatchedMesh?: boolean }, mat = mesh.material as THREE.MeshPhysicalMaterial | undefined, g = mesh.geometry;
    if (mesh.isMesh && mesh.count !== 0 && !mesh.isBatchedMesh && mat && !Array.isArray(mat) && g?.attributes.position?.array?.length && (!g.index || g.index.array?.length)
      && !mat.transparent && !(mat.alphaTest > 0) && !(mat.transmission > 0) && mat.colorWrite !== false && !SOFT.test(mat.name ?? '')) {
      M.multiplyMatrices(to, mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        const base = M.clone();
        for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, I); take(g, M.multiplyMatrices(base, I)); }
      } else take(g, M);
    }
    for (const child of o.children) walk(child, to);
  };
  walk(node, inv);
  if (!seen) return null;
  const out: number[] = [];
  for (let i = 0; i < n; i += SPREAD.length) out.push(Math.max(0, Math.round(high.slice(i, i + SPREAD.length).sort()[SPREAD.length >> 1] * 100)));
  if (rays.length > 1) out.push(Math.round(rays.slice(1).map((r) => r.hit).sort((i, j) => i - j)[1] * reach * 100));
  out.push(Math.round(rays[0].hit * 100));
  return out;
}

export function unchanged(p: Placing, now: readonly number[]): boolean {
  const was = p.ground, list = probesOf(p), last = list.length + (p.act === 'fridge' ? 1 : 0);
  if (!was || was.length !== last + 1 || now.length !== was.length) return false;
  if (now[last] < was[last] - 10) return false;
  if (p.act === 'fridge' && Math.abs(now[list.length] - was[list.length]) > REACH) return false;
  return list.every((q, i) => {
    const d = now[i] - was[i];
    return q.drift ? Math.abs(d) <= q.drift : d <= RISE;
  });
}
