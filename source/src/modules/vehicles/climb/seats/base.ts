
import * as THREE from 'three';
import type { Source } from '../../assets.ts';
import { MeshBuilder, M } from '../../mesh.ts';

const CELL = 0.04;
const v = new THREE.Vector3();

interface Face { mesh: number; t: number; a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; island: number }
interface Island { faces: Face[]; box: THREE.Box3 }

const key = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

function facesOf(meshes: THREE.Mesh[], from: number, low: number) {
  const faces: Face[] = [], islands: Island[] = [];
  meshes.forEach((mesh, k) => {
    const P = mesh.geometry.attributes.position, I = mesh.geometry.index, count = I ? I.count : P.count, flip = mesh.matrixWorld.determinant() < 0;
    const pts: (THREE.Vector3 | undefined)[] = new Array(P.count);
    const at = (i: number) => (pts[i] ??= new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld));
    const weld = new Map<string, number>(), up: number[] = [];
    const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    const id = (p: THREE.Vector3) => { const s = `${Math.round(p.x * 500)},${Math.round(p.y * 500)},${Math.round(p.z * 500)}`; let i = weld.get(s); if (i === undefined) { weld.set(s, (i = up.length)); up.push(i); } return i; };
    const own: { f: Face; w: number }[] = [];
    for (let t = 0; t + 2 < count; t += 3) {
      const a = at(I ? I.getX(t) : t), b = at(I ? I.getX(t + (flip ? 2 : 1)) : t + (flip ? 2 : 1)), c = at(I ? I.getX(t + (flip ? 1 : 2)) : t + (flip ? 1 : 2));
      if (Math.max(a.z, b.z, c.z) < from || Math.max(a.y, b.y, c.y) < low) continue;
      const i = id(a), j = id(b), l = id(c);
      up[find(i)] = find(j); up[find(j)] = find(l);
      const f = { mesh: k, t, a, b, c, island: -1 };
      own.push({ f, w: i });
    }
    const of = new Map<number, Island>();
    for (const { f, w } of own) {
      const r = find(w);
      let s = of.get(r);
      if (!s) { of.set(r, (s = { faces: [], box: new THREE.Box3() })); islands.push(s); s.faces.push(f); f.island = islands.length - 1; }
      else { s.faces.push(f); f.island = s.faces[0].island; }
      s.box.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c);
      faces.push(f);
    }
  });
  return { faces, islands };
}

function cells(f: Face, each: (k: number) => void) {
  const ab = f.a.distanceTo(f.b), ac = f.a.distanceTo(f.c), bc = f.b.distanceTo(f.c);
  const [o, p, q] = bc < ab && bc < ac ? [f.b, f.c, f.a] : ab < ac ? [f.a, f.b, f.c] : [f.a, f.c, f.b];
  const n = Math.max(1, Math.ceil(o.distanceTo(p) / CELL)), m = Math.max(1, Math.ceil(o.distanceTo(q) / CELL));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m * (1 - i / n) + 0.5; j++) {
    const s = i / n, t = Math.min(j / m, 1 - s);
    each(key(o.x + (p.x - o.x) * s + (q.x - o.x) * t, o.y + (p.y - o.y) * s + (q.y - o.y) * t, o.z + (p.z - o.z) * s + (q.z - o.z) * t));
  }
}

function cast(faces: Face[], p: THREE.Vector3, axis: 0 | 1 | 2, dir: number, skip: Set<number>, most: number) {
  const u = (axis + 1) % 3, w = (axis + 2) % 3, pu = p.getComponent(u), pw = p.getComponent(w);
  let best: { d: number; f: Face } | null = null;
  for (const f of faces) {
    if (skip.has(f.island)) continue;
    const au = f.a.getComponent(u), aw = f.a.getComponent(w), bu = f.b.getComponent(u) - au, bw = f.b.getComponent(w) - aw, cu = f.c.getComponent(u) - au, cw = f.c.getComponent(w) - aw;
    const det = bu * cw - cu * bw;
    if (Math.abs(det) < 1e-9) continue;
    const s = ((pu - au) * cw - cu * (pw - aw)) / det, t = (bu * (pw - aw) - (pu - au) * bw) / det;
    if (s < 0 || t < 0 || s + t > 1) continue;
    const d = (f.a.getComponent(axis) * (1 - s - t) + f.b.getComponent(axis) * s + f.c.getComponent(axis) * t - p.getComponent(axis)) * dir;
    if (d > 0 && d < (best?.d ?? most)) best = { d, f };
  }
  return best;
}

function append(mesh: THREE.Mesh, add: MeshBuilder, t: number) {
  const g = mesh.geometry, P = g.attributes.position, I = g.index, n = P.count, like = I ? I.getX(t) : t;
  const inv = mesh.matrixWorld.clone().invert(), nm = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld).transpose();
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const k = a.itemSize, arr = new Float32Array((n + add.count) * k);
    for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) arr[i * k + c] = a.getComponent(i, c);
    for (let i = 0; i < add.count; i++) {
      const o = (n + i) * k;
      if (name === 'position') v.fromArray(add.pos, i * 3).applyMatrix4(inv).toArray(arr, o);
      else if (name === 'normal') v.fromArray(add.nrm, i * 3).applyMatrix3(nm).normalize().toArray(arr, o);
      else for (let c = 0; c < k; c++) arr[o + c] = a.getComponent(like, c);
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, k));
  }
  const count = I ? I.count : n, idx = new Uint32Array(count + add.idx.length), flip = mesh.matrixWorld.determinant() < 0;
  for (let i = 0; i < count; i++) idx[i] = I ? I.getX(i) : i;
  for (let i = 0; i < add.idx.length; i += 3) { idx[count + i] = n + add.idx[i]; idx[count + i + 1] = n + add.idx[i + (flip ? 2 : 1)]; idx[count + i + 2] = n + add.idx[i + (flip ? 1 : 2)]; }
  out.setIndex(new THREE.BufferAttribute(n + add.count > 65535 ? idx : Uint16Array.from(idx), 1));
  out.userData = { ...g.userData };
  out.computeBoundingBox();
  mesh.geometry = out;
}

const moving = (o: THREE.Object3D) => { for (let a: THREE.Object3D | null = o; a; a = a.parent) if (/^(wheel_|door|steer|light_)/.test(a.name)) return true; return false; };

export function seatBases(scene: THREE.Object3D, lod = 0): number {
  scene.updateMatrixWorld(true);
  const seats: THREE.Vector3[] = [], meshes: THREE.Mesh[] = [];
  scene.traverse((o) => {
    if (/^anchor_seat_\d/.test(o.name)) seats.push(o.getWorldPosition(new THREE.Vector3()));
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material) && !m.material.transparent && !m.material.alphaTest && m.geometry.attributes.position && !moving(m)) meshes.push(m);
  });
  if (!seats.length) return 0;
  const last = Math.max(...seats.map((s) => s.z)), row = seats.filter((s) => s.z > last - 0.4);
  const { faces, islands } = facesOf(meshes, last - 0.8, Math.min(...row.map((s) => s.y)) - 1);
  const rowBox = new THREE.Box3().setFromPoints(row);
  rowBox.min.add(new THREE.Vector3(-0.3, -0.2, -0.4)); rowBox.max.add(new THREE.Vector3(0.3, 0.7, 0.45));
  const hanging = new Set<number>();
  islands.forEach((s, i) => { if (rowBox.containsBox(s.box)) hanging.add(i); });
  if (!row.every((r) => [...hanging].some((i) => islands[i].box.clone().expandByScalar(0.1).containsPoint(r)))) return 0;
  const mine = new Set<number>();
  for (const i of hanging) for (const f of islands[i].faces) cells(f, (k) => mine.add(k));
  const reach = rowBox.clone().expandByScalar(2 * CELL), fb = new THREE.Box3();
  for (const f of faces) {
    if (hanging.has(f.island) || !fb.makeEmpty().expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c).intersectsBox(reach)) continue;
    let touch = false;
    cells(f, (k) => {
      if (touch) return;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) if (mine.has(k + i * 1048576 + j * 1024 + l)) { touch = true; return; }
    });
    if (touch) return 0;
  }
  const box = new THREE.Box3();
  for (const i of hanging) box.union(islands[i].box);
  const mid = box.getCenter(new THREE.Vector3());
  const under = cast(faces, new THREE.Vector3(mid.x, box.min.y, mid.z), 1, -1, hanging, 0.8);
  if (!under || under.d < 0.05) return 0;
  const floor = box.min.y - under.d, wall = cast(faces, new THREE.Vector3(mid.x, (floor + box.min.y) / 2, mid.z), 2, 1, hanging, 1);
  const back = wall ? mid.z + wall.d + 0.01 : box.max.z, front = box.min.z + 0.07;
  const own = [...hanging].flatMap((i) => islands[i].faces);
  let top = Infinity;
  for (const s of row) { const h = cast(own, new THREE.Vector3(s.x, floor, box.min.z + 0.2), 1, 1, new Set(), 1); if (h) top = Math.min(top, floor + h.d); }
  top = Number.isFinite(top) ? top + 0.012 : box.min.y + 0.03;
  const x0 = box.min.x + 0.03, x1 = box.max.x - 0.03, b = new MeshBuilder(lod);
  b.extrude([[front, floor - 0.01], [front, top - 0.03], [front + 0.03, top], [back, top], [back, floor - 0.01]], x0, x1, M.cabin);
  append(meshes[under.f.mesh], b, under.f.t);
  return 1;
}

export function seated(src: Source, best: number): Source {
  return { owned: src.owned, maxTex: src.maxTex, texture: (...q) => src.texture(...q), gltf: async (id, lod, ...q) => { const g = await src.gltf(id, lod, ...q); if (g) seatBases(g.scene, lod === best ? 0 : 1); return g; } };
}
