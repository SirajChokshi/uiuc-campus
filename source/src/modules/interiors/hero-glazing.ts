
import * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import type { HeroSpec, HeroWindow } from './hero-spec.ts';
import { admitsLight } from './hero-open.ts';

const DAYLIT = /^window_(daylight|diffus)/i;
const LEGACY: Record<string, RegExp> = { int_arc: /^emissive_vault/i };
const SCATTERS = /(glass|glaz|skylight|rooflight).*(frost|diffus|transluc|opal|obscur|milk|etched|privac)|(frost|diffus|transluc|opal|obscur|milk|etched).*(glass|glaz|skylight|rooflight)|kalwall/i;
const LAMPISH = /lamp|shade|bulb|fixture|troffer|ware/i;

type Mat = THREE.MeshStandardMaterial;
const shallow = (m: THREE.Material) => !!(m as Mat).isMeshStandardMaterial;
const emits = (m: Mat) => !!m.emissiveMap || m.emissive.r + m.emissive.g + m.emissive.b > 0;
const clear = (m: Mat) => m.transparent || (m as THREE.MeshPhysicalMaterial).transmission > 0;

const daylit = (m: THREE.Material, id: string, live: boolean) =>
  DAYLIT.test(m.name) || m.userData?.diffuser === true || (live && !!LEGACY[id]?.test(m.name));

interface Cover { lm: { content?: string }; t: THREE.Texture | null; sky: unknown; attr: string | null }
const covered = (m: THREE.Mesh, b: Cover) => {
  const A = m.geometry.attributes;
  if (b.t) return !!b.sky && !!A[b.t.channel ? `uv${b.t.channel}` : 'uv'];
  return !!b.attr && !!A.color && !!(A[b.attr] ?? A.skylight);
};

export function glazing(meshes: THREE.Mesh[], spec: HeroSpec, over: Map<THREE.Object3D, Cover>): HeroSpec {
  const all = [...over.values()], live = all.some((b) => b.lm.content), panes: THREE.Mesh[] = [];
  for (const m of meshes) {
    if (Array.isArray(m.material) || !shallow(m.material)) continue;
    const s = m.material as Mat, glow = daylit(s, spec.id, live);
    if (s.userData?.diffuser === false || (!glow && !(SCATTERS.test(s.name || m.name || '') && !LAMPISH.test(s.name)))) continue;
    let b: Cover | undefined;
    for (let o: THREE.Object3D | null = m; o && !b; o = o.parent) b = over.get(o);
    const shines = glow && (emits(s) || clear(s) || !b || !covered(m, b));
    m.userData.glazing = shines ? 'glow' : 'scatter';
    if (shines) panes.push(m);
  }
  if (!live || !panes.length || spec.windows.length || all.some((b) => b.sky || b.attr)) return spec;
  let top: THREE.Object3D = panes[0];
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);
  const windows = glazingWindows(spec, panes);
  return windows.length ? { ...spec, windows } : spec;
}

export const glowsByDay = (m: THREE.Mesh) => m.userData.glazing === 'glow';
export const stopSun = (m: THREE.Mesh, sun: boolean) => { if (sun && m.userData.glazing) m.castShadow = true; };

const LEAST = 4;

export function glazingWindows(spec: HeroSpec, panes: Iterable<THREE.Mesh>): HeroWindow[] {
  if (spec.windows.length || !spec.levels.length) return [];
  const TILE = 8, tiles = new Map<string, { box: THREE.Box3; n: THREE.Vector3; area: number }>();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3(), mid = new THREE.Vector3(), I = new THREE.Matrix4(), M = new THREE.Matrix4();
  for (const m of panes) {
    const g = m.geometry, P = g.attributes.position, ix = g.index, im = m as THREE.InstancedMesh;
    if (!P) continue;
    for (let k = 0, copies = im.isInstancedMesh ? Math.min(im.count, 64) : 1; k < copies; k++) {
      if (im.isInstancedMesh) { im.getMatrixAt(k, I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
      for (let t = 0, n = ix ? ix.count : P.count; t + 2 < n; t += 3) {
        A.fromBufferAttribute(P, ix ? ix.getX(t) : t).applyMatrix4(M);
        B.fromBufferAttribute(P, ix ? ix.getX(t + 1) : t + 1).applyMatrix4(M);
        C.fromBufferAttribute(P, ix ? ix.getX(t + 2) : t + 2).applyMatrix4(M);
        N.subVectors(C, B).cross(E.subVectors(A, B));
        const area = N.length() / 2;
        if (area < 1e-4) continue;
        mid.copy(A).add(B).add(C).divideScalar(3);
        const key = `${Math.floor(mid.x / TILE)},${Math.floor(mid.y / TILE)},${Math.floor(mid.z / TILE)}`;
        let q = tiles.get(key);
        if (!q) tiles.set(key, (q = { box: new THREE.Box3(), n: new THREE.Vector3(), area: 0 }));
        q.box.expandByPoint(A).expandByPoint(B).expandByPoint(C);
        N.multiplyScalar(N.dot(q.n) < 0 ? -0.5 : 0.5);
        q.n.add(N); q.area += area;
      }
    }
  }
  const out: HeroWindow[] = [];
  for (const { box, n, area } of tiles.values()) {
    if (area < LEAST) continue;
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    n.normalize();
    const below = spec.levels.filter((l) => l.low <= c.y && admitsLight(l, [c.x, c.z]));
    const inside = below.filter((l) => c.x > l.box.x0 - 2 && c.x < l.box.x1 + 2 && c.z > l.box.z0 - 2 && c.z < l.box.z1 + 2);
    const serves = inside.length ? inside : below.slice(-1);
    const roof = Math.abs(n.y) > 0.5;
    for (const l of roof ? serves : serves.slice(-1)) {
      let dir: XZ | null = null;
      if (!roof) {
        const d = Math.hypot(n.x, n.z) || 1, flip = n.x * ((l.box.x0 + l.box.x1) / 2 - c.x) + n.z * ((l.box.z0 + l.box.z1) / 2 - c.z) < 0 ? -1 : 1;
        dir = [(flip * n.x) / d, (flip * n.z) / d];
      }
      out.push({ level: l.level, room: '', at: [c.x, c.z], y: c.y, yaw: dir ? Math.atan2(-dir[0], -dir[1]) : 0, n: dir, w: Math.min(80, Math.max(0.5, dir ? Math.max(s.x, s.z) : s.x)), h: Math.min(80, Math.max(0.5, dir ? s.y : s.z)) });
    }
    if (out.length > 64) break;
  }
  return out;
}
