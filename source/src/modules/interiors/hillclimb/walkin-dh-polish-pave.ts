
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../materials/api.ts';
import type { Doorway } from './walkin-api.ts';
import { stoopOf } from './walkin-dh-stoop.ts';
import { obj, recordOf } from './walkin-leaf-hint.ts';
import { placed, toWorld, type Frame } from './walkin-sill-probe.ts';

interface Face { p: number[][]; n: number[] }

const HARD = /conc|cement|stone|granite|slate|lime|sandst|bluestone|flag|pav|brick|asphalt|screed/i;

export const staysInside = (name: string) => !HARD.test(name);

const KEY: Record<string, string> = { concrete: 'concrete', stone: 'limestone', brick: 'brick_red', wood: 'wood', metal: 'concrete' };
const coarse = (c: number) => { const q = (s: number) => Math.min(255, Math.round(((c >> s) & 255) / 12) * 12) << s; return q(16) | q(8) | q(0); };
let plain: THREE.Material | null = null;

export function pavingAt(ctx: Ctx, d: Doorway): THREE.Material {
  const s = d.spec && d.exit ? stoopOf(d) : null;
  const key = KEY[s?.stuff ?? 'concrete'] ?? 'concrete', color = s?.color ? coarse(s.color) : 0xa8a49c;
  try { const m = ctx.services?.materials?.get(key, { vertexColors: true, color }); if (m) return m; } catch {   }
  return (plain ??= new THREE.MeshStandardNodeMaterial({ name: 'walkin-paving', color: 0x9a978f, roughness: 0.9, vertexColors: true }));
}

export function pave(f: Frame, faces: readonly Face[], mat: THREE.Material, src: THREE.Mesh, name: string, flatTone?: number): { mesh: THREE.Mesh; src: THREE.Mesh; own: true } | null {
  if (!faces.length || !src.parent) return null;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [];
  const all = faces.flatMap((q) => q.p.map((p) => p[2])), a0 = Math.min(...all), a1 = Math.max(...all);
  const inv = placed(src.parent).invert(), N = new THREE.Matrix3().getNormalMatrix(inv), flip = inv.determinant() < 0;
  for (const q of faces) {
    const P = q.p.map(([s, y, a]) => { const w = toWorld(f, s, y, a); return new THREE.Vector3(w.x, w.y, w.z); });
    const n = new THREE.Vector3(f.nx * q.n[2] - f.nz * q.n[0], q.n[1], f.nz * q.n[2] + f.nx * q.n[0]);
    const c = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0]));
    const order = (c.dot(n) < 0) !== flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 3, 2];
    const flat = Math.abs(q.n[1]) > 0.7, ln = n.clone().applyMatrix3(N).normalize();
    for (const i of order) {
      const [s, y, a] = q.p[i], w = P[i].clone().applyMatrix4(inv);
      pos.push(w.x, w.y, w.z); nor.push(ln.x, ln.y, ln.z); uv.push(s, flat ? a : y);
      const k = flatTone ?? (flat ? 0.82 + 0.18 * Math.min(1, (a - a0) / Math.max(0.3, a1 - a0)) : 0.75);
      col.push(k, k, k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mat);
  m.name = `walkin-line:${name}`;
  m.userData = { walkinSill: true, walkinRest: true, noOcclude: true };
  m.castShadow = false; m.receiveShadow = true; m.raycast = () => {};
  m.matrixAutoUpdate = false;
  return { mesh: m, src, own: true };
}

interface Box { s0: number; s1: number; y0: number; y1: number }

export function transom(W: Box, a: number, head: number | undefined): Face[] {
  if (head === undefined || W.y1 - head < 0.06) return [];
  const y0 = head - 0.01, y1 = W.y1 + 0.02, s0 = W.s0 - 0.02, s1 = W.s1 + 0.02, b = a - 0.03, c = a + 0.03;
  const q = (n: number[], ...p: number[][]): Face => ({ n, p });
  return [
    q([0, 0, 1], [s0, y0, c], [s1, y0, c], [s1, y1, c], [s0, y1, c]),
    q([0, 0, -1], [s0, y0, b], [s1, y0, b], [s1, y1, b], [s0, y1, b]),
    q([0, -1, 0], [s0, y0, b], [s1, y0, b], [s1, y0, c], [s0, y0, c]),
  ];
}

const WIDER = 0.6;

export function mouthOf(half: number, gate?: { s0: number; s1: number } | null): [number, number] {
  const g = gate ?? { s0: -half - 0.1, s1: half + 0.1 };
  return [Math.max(-half - WIDER, Math.min(-half, g.s0)), Math.min(half + WIDER, Math.max(half, g.s1))];
}

export function through(s0: number, s1: number, a0: number, a1: number, y: number, top: number): (Face & { k: number[]; part: 'tread' | 'cheek' })[] {
  const l = s0 - 0.02, r = s1 + 0.02, b = a0 - 0.03, t = Math.max(y, top) + 0.015, z = y - 0.003;
  const out: (Face & { k: number[]; part: 'tread' | 'cheek' })[] = [{ part: 'tread', n: [0, 1, 0], p: [[l, z, b], [r, z, b], [r, z, a1], [l, z, a1]], k: [0.9, 0.9, 1, 1] }];
  if (t - y > 0.05) for (const [m, d] of [[l, 1], [r, -1]]) out.push({ part: 'cheek', n: [d, 0, 0], p: [[m, y - 0.01, b], [m, y - 0.01, a1], [m, t, a1], [m, t, b]], k: [0.6, 0.6, 0.8, 0.8] });
  return out;
}

const frames = new Map<number, THREE.Material>();
export function frameAt(d: Doorway): THREE.Material {
  let c: unknown;
  try { const p = recordOf(d).portal; c = obj(p.frame).color ?? p.color; } catch { c = undefined; }
  const hex = coarse(new THREE.Color(typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#4a4a48').getHex());
  let m = frames.get(hex);
  if (!m) frames.set(hex, (m = new THREE.MeshStandardNodeMaterial({ name: 'walkin-transom', color: hex, roughness: 0.5, metalness: 0.2, vertexColors: true })));
  return m;
}

export interface Finish { paving(): THREE.Material; frame(): THREE.Material }
export const finishAt = (ctx: Ctx, d: Doorway): Finish => ({ paving: () => pavingAt(ctx, d), frame: () => frameAt(d) });
