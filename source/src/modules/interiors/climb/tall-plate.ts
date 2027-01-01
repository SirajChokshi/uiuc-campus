import * as THREE from 'three/webgpu';
import { edgeDist, inPoly, nearestEdge } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { coreDoor } from './staircore-spec.ts';
import { drumCore, isDrumDoor } from './tall-core.ts';

const STEEL = /stainless/i, DIGIT = /steel_red/i, FLIGHT = /stair5|atriumup/i;
const BESIDE = 1.2;
const PAD = 0.06;

interface Piece { tris: number[]; box: THREE.Box3 }
interface Soup { mesh: THREE.Mesh; at: Float32Array; ix: (i: number) => number; n: number }

function soupOf(mesh: THREE.Mesh): Soup {
  const a = mesh.geometry.attributes.position, ix = mesh.geometry.index, at = new Float32Array(a.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < a.count; i++) v.fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld).toArray(at, i * 3);
  return { mesh, at, ix: (i) => (ix ? ix.getX(i) : i), n: ix ? ix.count : a.count };
}

function pieces({ at, ix, n }: Soup): Piece[] {
  const up = Int32Array.from({ length: Math.floor(n / 3) }, (_, i) => i), seen = new Map<string, number>();
  const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < up.length; t++) {
    for (let j = 0; j < 3; j++) {
      const k = ix(t * 3 + j) * 3, key = `${Math.round(at[k] * 1000)},${Math.round(at[k + 1] * 1000)},${Math.round(at[k + 2] * 1000)}`, had = seen.get(key);
      if (had === undefined) seen.set(key, t); else up[find(t)] = find(had);
    }
  }
  const out = new Map<number, Piece>(), v = new THREE.Vector3();
  for (let t = 0; t < up.length; t++) {
    const r = find(t), p = out.get(r) ?? { tris: [], box: new THREE.Box3() };
    p.tris.push(t);
    for (let j = 0; j < 3; j++) p.box.expandByPoint(v.fromArray(at, ix(t * 3 + j) * 3));
    out.set(r, p);
  }
  return [...out.values()];
}

function drop({ mesh, ix, n }: Soup, gone: Set<number>) {
  const g = new THREE.BufferGeometry(), keep: number[] = [];
  for (const [k, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(k, a);
  for (let i = 0; i + 2 < n; i += 3) if (!gone.has(i / 3)) keep.push(ix(i), ix(i + 1), ix(i + 2));
  g.setIndex(keep);
  g.computeBoundingBox(); g.computeBoundingSphere();
  mesh.geometry = g;
  return { dispose() { g.attributes = {}; g.dispose(); } };
}

const onFlight = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (FLIGHT.test(p.name)) return true; return false; };

export function dropPlates(spec: HeroSpec, root: THREE.Object3D): { dispose(): void }[] {
  const core = drumCore(spec);
  if (!core) return [];
  const doors = spec.hops.filter((k) => isDrumDoor(spec, k)).map((k) => coreDoor(k)!);
  if (!doors.length) return [];
  const steel: Soup[] = [], red: Soup[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || m.geometry.groups.length > 1 || !onFlight(m)) return;
    if (STEEL.test(m.material.name)) steel.push(soupOf(m)); else if (DIGIT.test(m.material.name)) red.push(soupOf(m));
  });
  if (!steel.length || !red.length) return [];
  const digits = red.map((s) => ({ s, list: pieces(s), gone: new Set<number>() })), made: { dispose(): void }[] = [], v = new THREE.Vector3();
  for (const s of steel) {
    const gone = new Set<number>();
    for (const { tris, box } of pieces(s)) {
      const h = box.max.y - box.min.y, w = Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z);
      if (tris.length > 16 || h < 0.3 || h > 0.7 || w < 0.2 || w > 0.6) continue;
      const c = box.getCenter(new THREE.Vector3());
      if (edgeDist(core.outline, c.x, c.z) > 0.3) continue;
      const e = nearestEdge(core.outline, c.x, c.z), ux = (e.b[0] - e.a[0]) / (e.len || 1), uz = (e.b[1] - e.a[1]) / (e.len || 1);
      const beside = doors.some((d) => {
        if (Math.abs(d.hop.at.y + 1.6 - c.y) > 0.6 || Math.abs(d.n[0] * ux + d.n[1] * uz) > 0.3) return false;
        const dx = c.x - d.at[0], dz = c.z - d.at[1];
        return Math.abs(dx * d.n[0] + dz * d.n[1]) < 3 && Math.abs(dz * d.n[0] - dx * d.n[1]) < d.width / 2 + BESIDE;
      });
      if (!beside) continue;
      const near = box.clone().expandByScalar(PAD), mid = new THREE.Vector3();
      let count = 0;
      const found = digits.map((d) => d.list.filter((p) => near.containsBox(p.box)));
      digits.forEach((d, i) => { for (const p of found[i]) for (const t of p.tris) for (let j = 0; j < 3; j++) { mid.add(v.fromArray(d.s.at, d.s.ix(t * 3 + j) * 3)); count++; } });
      if (count < 60) continue;
      mid.divideScalar(count).sub(c);
      const nx = -uz, nz = ux, side = Math.sign(mid.x * nx + mid.z * nz);
      if (!side || !inPoly(core.outline, c.x + nx * side * 0.5, c.z + nz * side * 0.5)) continue;
      for (const t of tris) gone.add(t);
      digits.forEach((d, i) => { for (const p of found[i]) for (const t of p.tris) d.gone.add(t); });
    }
    if (gone.size) made.push(drop(s, gone));
  }
  for (const d of digits) if (d.gone.size) made.push(drop(d.s, d.gone));
  return made;
}
