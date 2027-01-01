import * as THREE from 'three/webgpu';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { clamp } from './geom.ts';
import { shapeCasters } from './hero-casters.ts';
import { lum, type FloorLight } from './hero-daylight.ts';
import { someOpen } from './hero-open.ts';
import type { HeroLevel, HeroSpec } from './hero-spec.ts';
import { type Pace, type Steps } from './hero-pace.ts';

type Piece = HeroSpec['furniture'][number];

export type FurnitureShadows = boolean | { minSize: number };

export function readFurnitureShadows(raw: unknown): FurnitureShadows | undefined {
  const v = (raw as { furnitureShadows?: unknown } | null | undefined)?.furnitureShadows;
  if (typeof v === 'boolean') return v;
  const min = (v as { minSize?: unknown } | null | undefined)?.minSize;
  return typeof min === 'number' && Number.isFinite(min) && min >= 0 ? { minSize: min } : undefined;
}

const SMALL = 0.4, FLAT = 0.05;
const ERROR = 0.004;
const LIGHT = 150;
const DARK = 0.01, AROUND = 3;

let ready: boolean | undefined;
const loaded = MeshoptSimplifier.supported ? MeshoptSimplifier.ready.then(() => { ready = true; }, () => { ready = false; }) : Promise.resolve();

const made = new WeakMap<THREE.BufferGeometry, { g: THREE.BufferGeometry; error: number }>();

export function coarser(src: THREE.BufferGeometry, error: number): THREE.BufferGeometry {
  const was = made.get(src);
  if (was && Math.abs(was.error - error) < error * 0.25) return was.g;
  const P = src.attributes.position, ix = src.index, n = ix ? ix.count : P?.count ?? 0;
  if (!ready || n < LIGHT * 3 || src.morphAttributes.position) return src;
  const pos = new Float32Array(P.count * 3), idx = new Uint32Array(n);
  for (let i = 0; i < P.count; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
  for (let i = 0; i < n; i++) idx[i] = ix ? ix.getX(i) : i;
  let out: Uint32Array;
  try { [out] = MeshoptSimplifier.simplify(idx, pos, 3, 0, error, ['ErrorAbsolute']); } catch { return src; }
  let g = src;
  if (out.length && out.length < n * 0.85) {
    const to = new Int32Array(P.count).fill(-1), map = new Uint32Array(out.length);
    let k = 0;
    for (let i = 0; i < out.length; i++) { const v = out[i]; if (to[v] < 0) to[v] = k++; map[i] = to[v]; }
    const kept = new Float32Array(k * 3);
    for (let v = 0; v < P.count; v++) if (to[v] >= 0) { const o = to[v] * 3; kept[o] = pos[v * 3]; kept[o + 1] = pos[v * 3 + 1]; kept[o + 2] = pos[v * 3 + 2]; }
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(kept, 3)); g.setIndex(new THREE.BufferAttribute(map, 1));
    if (!src.boundingSphere) src.computeBoundingSphere();
    g.boundingSphere = src.boundingSphere!.clone();
  }
  made.set(src, { g, error });
  return g;
}

export interface Surround { floors: FloorLight[];   baked: boolean }

function sunless(spec: HeroSpec, l: HeroLevel) {
  if (someOpen(l)) return false;
  const L = spec.levels, i = L.indexOf(l);
  return !L.some((q, j) => someOpen(q) && (q.sees ? q.sees.includes(l.level) : Math.abs(j - i) <= 1 && (q.sealed === l.sealed || !l.sealed || spec.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level)))));
}

const daylit = new WeakMap<FloorLight, boolean>();

function dark(spec: HeroSpec, l: HeroLevel, f: FloorLight, x: number, z: number, r: number) {
  const G = f.G, reach = AROUND + r;
  let any = daylit.get(f);
  if (any === undefined) daylit.set(f, (any = f.measured && f.day.some((v) => v > 0.1 * spec.exposure)));
  if (!any || G.at(x, z) < 0) return false;
  for (const w of spec.windows) {
    const near = w.level === l.level || (w.y + w.h / 2 > l.y && w.y - w.h / 2 < l.y + l.h) || !w.n;
    if (near && Math.hypot(w.at[0] - x, w.at[1] - z) < reach + Math.max(w.w, w.h) / 2 + 6) return false;
  }
  const steps = Math.ceil(reach / G.cell), c = G.near(x, z), ci = c % G.nx, cj = (c - ci) / G.nx;
  for (let j = Math.max(0, cj - steps); j <= Math.min(G.nz - 1, cj + steps); j++) for (let i = Math.max(0, ci - steps); i <= Math.min(G.nx - 1, ci + steps); i++) {
    const k = (j * G.nx + i) * 3;
    if (!(lum([f.day[k], f.day[k + 1], f.day[k + 2]]) < DARK * spec.exposure * clamp(spec.layers.day, 0.25, 1))) return false;
  }
  return true;
}

export function casts(spec: HeroSpec, p: Piece, size: THREE.Vector3, around: Surround | null, rule?: FurnitureShadows): boolean {
  if (p.shadow !== undefined) return p.shadow;
  const long = Math.max(size.x, size.y, size.z);
  if (typeof rule === 'boolean') return rule;
  if (rule) return long >= rule.minSize;
  if (!around) return true;
  if (long < SMALL || size.y < FLAT) return false;
  const i = spec.levels.findIndex((l) => l.level === p.level), l = spec.levels[i];
  if (!l) return true;
  if (sunless(spec, l)) return false;
  return !(around.baked && around.floors[i] && dark(spec, l, around.floors[i], p.at[0], p.at[1], Math.hypot(size.x, size.z) / 2));
}

const apart = (m: THREE.Mesh) => { const s = m.material as THREE.MeshStandardMaterial; return Array.isArray(s) || s.alphaTest > 0 || !!s.alphaMap || !!(m as THREE.SkinnedMesh).isSkinnedMesh; };

interface Placed { fs: Piece[]; model: THREE.Object3D; copies: THREE.InstancedMesh[] }

export class FurnitureShade {
  private sets: Placed[] = [];
  private spec: HeroSpec; private around: Surround | null; private rule: FurnitureShadows | undefined;
  constructor(spec: HeroSpec, raw: unknown, around: Surround | null) { this.spec = spec; this.around = around; this.rule = readFurnitureShadows(raw); }

  add(fs: Piece[], model: THREE.Object3D, copies: THREE.InstancedMesh[]) { if (copies.some((c) => c.castShadow)) this.sets.push({ fs, model, copies }); }

  async settle(pace?: Pace) {
    if (!this.sets.length) return;
    if (this.around) await loaded;
    if (pace && !pace.urgent) { await pace.run(this.settling()); return; }
    const steps = this.settling();
    for (let since = performance.now(); !steps.next().done;) {
      if (performance.now() - since > 8) { await new Promise((r) => setTimeout(r, 0)); since = performance.now(); }
    }
  }
  private *settling(): Steps {
    const full = new THREE.Vector3(), size = new THREE.Vector3();
    for (const { fs, model, copies } of this.sets.splice(0)) {
      new THREE.Box3().setFromObject(model).getSize(full);
      const on: number[] = [];
      let most = 0;
      fs.forEach((f, k) => { if (casts(this.spec, f, size.copy(full).multiplyScalar(f.scale), this.around, this.rule)) { on.push(k); most = Math.max(most, f.scale); } });
      const e = fs.length ? copies[0].parent!.matrixWorld.getMaxScaleOnAxis() : 1;
      for (const c of copies) {
        if (!c.castShadow) continue;
        if (!on.length) { c.castShadow = false; continue; }
        if (!this.around) continue;
        if (apart(c)) continue;
        const a = c.instanceMatrix.array, k = (Math.hypot(a[0], a[1], a[2]) / fs[0].scale) * most * e || 1;
        shapeCasters(c, coarser(c.geometry, ERROR / k), on);
      }
      yield;
    }
  }
}
