import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { geometryBytes, isHifi, texturesOf, type Stream } from '../../../core/stream.ts';
import type { Quality } from '../../../core/types.ts';
import { drawnOnly, keepDrawn } from '../drive-stopmaps/authored.ts';
import { UNIT, solids, type Solid } from './models.ts';


export const SHELTER = 'prop_shelter_mtd_bus', SIGN = 'prop_bus_stop_sign_mtd';
export const SIGN_SCALE = 1.2;
const SCALE: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 1, ultra: 1.4 };
const MOST: Record<Quality, number> = { low: 6000, medium: 12000, high: 30000, ultra: 60000 };
const CASE = { x: 0.915, y: 1.4005, z: 0.662, w: 0.86, h: 1.075 };

export interface Card { x: number; y: number; z: number; w: number; h: number; back?: boolean }
interface Part { geometry: THREE.BufferGeometry; material: THREE.Material }
export interface Tier { parts: Part[]; cards: Card[]; glow: { m: THREE.MeshStandardMaterial; on: number }[]; free(): void }

const vec = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

function anchor(e: AssetEntry, root: THREE.Object3D | null, name: string): number[] | null {
  const o = root?.getObjectByName(name);
  if (o) return o.getWorldPosition(new THREE.Vector3()).toArray();
  const a = (e.extra?.anchors as Record<string, unknown> | undefined)?.[name] as { position?: unknown } | undefined;
  const p = Array.isArray(a) ? a : a?.position;
  return vec(p, 3) ? p : null;
}

function depths(parts: Part[], x: number, y: number): number[] {
  const out: number[] = [];
  for (const { geometry: g, material } of parts) {
    if (material.transparent) continue;
    const P = g.attributes.position.array, I = g.index!.array;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], d = ux * vy - vx * uy;
      if (Math.abs(d) < 1e-10) continue;
      const px = x - P[a], py = y - P[a + 1], u = (px * vy - vx * py) / d, v = (ux * py - px * uy) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(P[a + 2] + u * (P[b + 2] - P[a + 2]) + v * (P[c + 2] - P[a + 2]));
    }
  }
  return out;
}
function surface(parts: Part[], c: Card, tol: number): number | null {
  let best: number | null = null;
  const s = c.back ? -1 : 1;
  for (const [i, j] of [[0, 0], [-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
    for (const z of depths(parts, c.x + i * c.w, c.y + j * c.h)) if (Math.abs(z - c.z) <= tol && (best === null || z * s < best * s)) best = z;
  }
  return best;
}

const KEEP = ['position', 'normal', 'uv', 'uv1', 'color', 'tangent'];

function bake(list: THREE.Mesh[], k: number, turn?: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  const names = KEEP.filter((n) => n === 'normal' || list.every((m) => m.geometry.attributes[n]));
  let nv = 0, ni = 0;
  for (const { geometry: g } of list) { nv += g.attributes.position.count; ni += g.index?.count ?? g.attributes.position.count; }
  const room = turn ? 2 : 1, out = new Map<string, Float32Array>(), size = new Map<string, number>(), I = new Uint32Array(ni * room);
  for (const n of names) {
    const s = list[0].geometry.attributes[n]?.itemSize ?? 3;
    size.set(n, s); out.set(n, new Float32Array(nv * s * room));
  }
  const P = out.get('position')!, N = out.get('normal')!, T = out.get('tangent'), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let ov = 0, oi = 0;
  for (const { geometry: src, matrixWorld: M } of list) {
    let g = src;
    if (!g.attributes.normal) { g = src.clone(); g.computeVertexNormals(); }
    nm.getNormalMatrix(M);
    const cnt = g.attributes.position.count;
    for (const n of names) {
      const A = g.attributes[n], s = size.get(n)!, O = out.get(n)!;
      for (let i = 0; i < cnt; i++) {
        const o = (ov + i) * s;
        for (let c = 0; c < s; c++) O[o + c] = A.getComponent(i, c);
        if (n === 'position') { v.fromArray(O, o).applyMatrix4(M).multiplyScalar(k).toArray(O, o); }
        else if (n === 'normal') v.fromArray(O, o).applyMatrix3(nm).normalize().toArray(O, o);
        else if (n === 'tangent') { v.fromArray(O, o).transformDirection(M); O[o] = v.x; O[o + 1] = v.y; O[o + 2] = v.z; }
      }
    }
    const flip = M.determinant() < 0, idx = g.index, m = idx?.count ?? cnt;
    for (let t = 0; t + 2 < m; t += 3) for (let c = 0; c < 3; c++) { const q = t + (flip ? 2 - c : c); I[oi++] = ov + (idx ? idx.getX(q) : q); }
    ov += cnt;
  }
  if (turn) {
    const map = new Map<number, number>(), end = oi;
    const on = (i: number) => turn(P[i * 3] / k, P[i * 3 + 1] / k, P[i * 3 + 2] / k);
    for (let t = 0; t < end; t += 3) {
      if (!on(I[t]) || !on(I[t + 1]) || !on(I[t + 2])) continue;
      for (let c = 0; c < 3; c++) {
        const i = I[t + c];
        let j = map.get(i);
        if (j === undefined) {
          map.set(i, (j = ov++));
          for (const n of names) { const s = size.get(n)!, O = out.get(n)!; for (let q = 0; q < s; q++) O[j * s + q] = O[i * s + q]; }
          P[j * 3] *= -1; P[j * 3 + 2] *= -1; N[j * 3] *= -1; N[j * 3 + 2] *= -1;
          if (T) { T[j * 4] *= -1; T[j * 4 + 2] *= -1; }
        }
        I[oi++] = j;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const n of names) { const s = size.get(n)!; g.setAttribute(n, new THREE.BufferAttribute(out.get(n)!.slice(0, ov * s), s)); }
  g.setIndex(new THREE.BufferAttribute(I.slice(0, oi), 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

function groupsOf(root: THREE.Object3D) {
  const groups = new Map<THREE.Material, THREE.Mesh[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material) || !m.geometry.attributes.position) return;
    const l = groups.get(m.material);
    if (l) l.push(m); else groups.set(m.material, [m]);
  });
  return groups;
}

interface Panel { anchor?: string; size_m?: unknown }
function panel(e: AssetEntry, root: THREE.Object3D | null, key: string): Card | null {
  const p = e.extra?.[key] as Panel | null | undefined;
  if (!p?.anchor || !vec(p.size_m, 2) || !(p.size_m[0] > 0 && p.size_m[1] > 0)) return null;
  const at = anchor(e, root, p.anchor);
  return at && { x: at[0], y: at[1], z: at[2], w: p.size_m[0], h: p.size_m[1] };
}
export const liveHeight = (h: number) => (h * UNIT.live) / CASE.h;
export function caseAspect(e: AssetEntry) {
  const size = (e.extra?.map_case as Panel | undefined)?.size_m, [w, h] = vec(size, 2) && size[1] > 0 ? size : [CASE.w, CASE.h];
  return Math.min(1.8, Math.max(0.6, w / (h - liveHeight(h))));
}

export function prepare(e: AssetEntry, root: THREE.Object3D): Tier {
  root.updateMatrixWorld(true);
  const sign = e.id === SIGN, k = sign ? SIGN_SCALE : 1, groups = [...groupsOf(root)];
  if (!groups.length) throw new Error(`${e.id} has nothing to draw`);
  const make = (s: number, turn?: (x: number, y: number, z: number) => boolean): Part[] => groups.map(([material, l]) => ({ material, geometry: bake(l, s, turn) }));
  let parts = make(1), baked = false;
  const drop = () => { for (const p of parts) p.geometry.dispose(); };
  const box = new THREE.Box3();
  for (const p of parts) box.union(p.geometry.boundingBox!);
  if (!sign && (box.max.x - box.min.x < 1.5 || box.max.x - box.min.x > 12)) { drop(); throw new Error(`${e.id} is not shelter sized`); }
  const cards: Card[] = [];
  if (sign) {
    const c = panel(e, root, 'route_panel');
    if (c) {
      const face = surface(parts, c, 0.05) ?? c.z, card = { x: c.x, y: c.y, z: face - 0.004, w: c.w + 0.012, h: c.h + 0.012 };
      cards.push(card);
      const side = c.w * 0.35, here = depths(parts, c.x + side, c.y).sort((a, b) => a - b), mirror = depths(parts, -c.x - side, c.y);
      let rear = here.find((z) => z >= face - 1e-3) ?? face;
      for (const z of here) if (z > rear && z - rear < 0.015) rear = z;
      const behind = Math.max(-Infinity, ...mirror);
      if (here.length && face < -0.005) {
        if (behind > 0.005) cards.push({ ...card, x: -c.x, z: behind + 0.004, back: true });
        else {
          let y0 = Infinity, y1 = -Infinity;
          for (const p of parts) { const P = p.geometry.attributes.position.array; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i]) > 0.1 && P[i + 2] < rear + 0.01) { y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); } }
          drop();
          parts = make(k, (_x, y, z) => z > face - 0.02 && z < rear + 0.003 && y > y0 - 0.01 && y < y1 + 0.01);
          baked = true;
          cards.push({ ...card, x: -c.x, z: -card.z, back: true });
        }
      }
    }
    if (!baked) for (const p of parts) p.geometry.scale(k, k, k);
    for (const c of cards) { c.x *= k; c.y *= k; c.z *= k; c.w *= k; c.h *= k; }
  } else if (e.extra?.map_case !== null && e.extra?.map_case !== false) {
    const named = panel(e, root, 'map_case'), c = named ?? CASE;
    const face = surface(parts, c, named ? 0.06 : 0.12);
    const filled = named || [[-0.45, -0.45], [0.45, 0.45], [0.45, -0.45], [-0.45, 0.45]].every(([i, j]) => depths(parts, c.x + i * c.w, c.y + j * c.h).some((z) => Math.abs(z - c.z) < 0.12));
    if (filled && (face !== null || named)) cards.push({ ...c, z: (face ?? c.z) - 0.006 });
  }
  const light = e.extra?.light as { on_intensity?: number } | undefined, glow: Tier['glow'] = [];
  for (const p of parts) {
    const m = p.material as THREE.MeshStandardMaterial;
    if (!m.emissive || !m.name.startsWith('emissive_')) continue;
    const own = m.clone();
    p.material = own;
    glow.push({ m: own, on: Math.min(6, light?.on_intensity ?? (m.emissiveIntensity || 4)) });
  }
  return { parts, cards, glow, free: () => { drop(); for (const g of glow) g.m.dispose(); } };
}

export function replacement(assets: Pick<Assets, 'get'> | undefined, id: string): AssetEntry | null {
  const e = assets?.get?.(id);
  return e && isHifi(e) ? e : null;
}

type Collider = NonNullable<AssetEntry['collider']> & { parts?: Collider[] };
function boxes(e: AssetEntry): Solid[] {
  const c = e.collider as Collider | undefined;
  return (c?.parts ?? (c ? [c] : [])).flatMap((b) => {
    const s = b.size ?? (b.radius && b.height ? [b.radius * 2, b.height, b.radius * 2] : null);
    return b.center && s && vec(b.center, 3) && vec(s, 3) ? [{ x: b.center[0], y: b.center[1], z: b.center[2], w: s[0], h: s[1], d: s[2] }] : [];
  });
}

export class Authored {
  readonly entry: AssetEntry;
  readonly pitch: number;
  readonly length: number;
  readonly solids: Solid[];
  readonly reach: number[];
  private have = new Map<number, Tier>();
  card: Card | null = null;
  private cardAt = Infinity;
  readonly tris: number;

  constructor(e: AssetEntry, assets: Pick<Assets, 'gltf'>, stream: Stream | null, q: Quality, at: { x: number; z: number }[], radius: number, changed: () => void) {
    this.entry = e;
    this.length = e.scale?.size_m?.[0] ?? 3.92;
    this.pitch = this.length + 0.4;
    const own = boxes(e); this.solids = own.length ? own : solids('hip', 1);
    let lods = [...(e.lods ?? [])].filter((l) => l.path).sort((a, b) => a.level - b.level);
    if (!lods.length) lods = [{ level: 0, path: e.path }];
    while (lods.length > 1 && (lods[0].triangles ?? 0) > (MOST[q] ?? MOST.high)) lods.shift();
    this.tris = lods[0].triangles ?? 10000;
    const k = SCALE[q] ?? 1;
    let prev = 0;
    this.reach = lods.map((l, i) => {
      if (i === lods.length - 1) return (prev = Math.max(radius, prev + 1));
      const r = Math.min(radius - 1, (l.max_distance_m ?? (i ? 100 : 35)) * k, q === 'low' ? 30 : Infinity);
      return (prev = Math.max(prev + 1, r));
    });
    const take = (now: ReadonlyMap<number, Tier>) => {
      this.have = new Map(now);
      for (const [i, t] of now) if (i < this.cardAt) { this.cardAt = i; this.card = t.cards[0] ?? null; }
      changed();
    };
    if (stream) {
      if (at.length) stream.add<Tier>({
        at, radius: 10, together: true, weight: 2,
        levels: lods.map((l, i) => ({
          reach: this.reach[i] + (i < lods.length - 1 ? 15 : 20), startup: i === lods.length - 1,
          resource: stream.content.derive(`transit:${e.id}:${l.level}`, e.id, l.level, (g: GLTF) => {
            const t = prepare(e, g.scene), tex = new Set<THREE.Texture>();
            let geometry = 0;
            for (const p of t.parts) { texturesOf(p.material, tex); geometry += geometryBytes(p.geometry); }
            return { value: t, cost: { geometry }, textures: tex, free: keepDrawn(g, tex, t.free) };
          }, drawnOnly()),
        })),
        show: take,
      });
    } else {
      const got = new Map<number, Tier>();
      lods.forEach((l, i) => void assets.gltf(e.id, l.level).then((g) => {
        if (!g) return;
        got.set(i, prepare(e, g.scene));
        take(got);
      }).catch((err) => console.warn(`asset ${e.id}`, err)));
    }
  }

  get ready() { return this.have.size > 0; }
  units(L: number) { return Math.max(1, Math.floor((L + 1) / this.pitch)); }
  offset(n: number, i: number) { return (i - (n - 1) / 2) * this.pitch; }

  level(d: number) { const i = this.reach.findIndex((r) => d < r); return i < 0 ? this.reach.length - 1 : i; }
  pick(want: number): number {
    for (let i = want; i < this.reach.length; i++) if (this.have.has(i)) return i;
    for (let i = want - 1; i >= 0; i--) if (this.have.has(i)) return i;
    return -1;
  }
  tier(i: number) { return this.have.get(i)!; }
  light(night: number) { for (const t of this.have.values()) for (const g of t.glow) g.m.emissiveIntensity = g.on * night; }

  draw(i: number, list: THREE.Matrix4[]): THREE.InstancedMesh[] {
    const { parts, glow } = this.tier(i);
    return parts.map((p) => {
      const im = new THREE.InstancedMesh(p.geometry, p.material, list.length);
      list.forEach((m, n) => im.setMatrixAt(n, m));
      im.name = `${this.entry.id}:${i}`;
      im.castShadow = !p.material.transparent && !glow.some((g) => g.m === p.material) && (i < this.reach.length - 1 || this.reach.length === 1);
      im.receiveShadow = true; im.matrixAutoUpdate = false;
      im.computeBoundingSphere();
      return im;
    });
  }
}

export function stance(x: number, y: number, z: number, c: number, s: number, gx = 0, gz = 0) {
  return new THREE.Matrix4().set(c, 0, -s, x, gx, 1, gz, y, s, 0, c, z, 0, 0, 0, 1);
}
