import * as THREE from 'three/webgpu';
import type { P3 } from '../../../meta.ts';
import { shapeOf, type Shape } from '../../shapes.ts';
import { DOWN, LENS, SIDE, steps, UP, type Near, type Placed } from './near.ts';

export interface Piece { mesh: THREE.Mesh; mat: THREE.Material; role: string; indoor: boolean; leaf: boolean }

const SOFT = /foliage|lea(f|ves)|plant|shrub|bush|hedge|grass|ivy|tree|decal|bike/i;
const GLOWS = new Set(['lamp', 'window', 'glow']);

export interface Job { g: THREE.BufferGeometry; M: THREE.Matrix4; glows: boolean }

export function gather(lamps: P3[], parts: Piece[]): Near[] {
  const it = gathering(lamps, jobsOf(parts));
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

export function gathering(lamps: P3[], jobs: Job[]): Generator<void, Near[]> {
  return steps(lamps, placing(lamps, jobs));
}

export function jobsOf(parts: Piece[]): Job[] {
  const jobs: Job[] = [];
  for (const { mesh, mat, role, indoor, leaf } of parts) {
    const glows = GLOWS.has(role), pane = role === 'glass' || role === 'frosted';
    if (leaf || (indoor && !pane)) continue;
    if (!glows && !pane && (role !== 'surface' || mat.alphaTest > 0 || mat.transparent || SOFT.test(mat.name))) continue;
    if (!mesh.geometry.attributes.position) continue;
    const im = mesh as THREE.InstancedMesh;
    if (im.isInstancedMesh) for (let c = 0; c < im.count; c++) { const M = new THREE.Matrix4(); im.getMatrixAt(c, M); jobs.push({ g: mesh.geometry, M: M.premultiply(mesh.matrixWorld), glows }); }
    else jobs.push({ g: mesh.geometry, M: mesh.matrixWorld.clone(), glows });
  }
  return jobs;
}

const box = new THREE.Box3();
function reaches(lamps: P3[], { g, M, glows }: Job) {
  const A = g.attributes.position;
  if (!A?.array && !(A as THREE.InterleavedBufferAttribute)?.data?.array) return false;
  if (!g.boundingBox) g.computeBoundingBox();
  box.copy(g.boundingBox!).applyMatrix4(M);
  const r = glows ? LENS : SIDE, up = glows ? LENS : UP, down = glows ? LENS : DOWN;
  return lamps.some(([x, y, z]) => x > box.min.x - r && x < box.max.x + r && z > box.min.z - r && z < box.max.z + r && y > box.min.y - up && y < box.max.y + down);
}
function* placing(lamps: P3[], jobs: Job[]): Generator<Placed> {
  for (const j of jobs) if (reaches(lamps, j)) yield { ...shapeOf(j.g), e: j.M.elements, glows: j.glows };
}

export function* parcel(lamps: P3[], jobs: Job[]): Generator<void, Placed[]> {
  const out: Placed[] = [], known = new Map<THREE.BufferGeometry, Shape>();
  for (const j of jobs) {
    if (!reaches(lamps, j)) continue;
    let s = known.get(j.g);
    if (!s) { known.set(j.g, (s = shapeOf(j.g))); yield; }
    out.push({ ...s, e: j.M.elements.slice(), glows: j.glows });
  }
  return out;
}
