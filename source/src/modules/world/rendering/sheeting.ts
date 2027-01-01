import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Piece, Shape } from '../bake.ts';

type N = any;
const T: N = TSL;

export interface Sheeting { both: boolean; floor: number }

const ROADSIDE = /^(stop_sign|yield_sign|oneway_sign|one_way_sign|pedestrian_sign|crossing_sign)$/;
const FLAT = 0.95, DEPTH = 0.003, LEAST = 0.06, NARROW = 0.2;
const TAG = 0.25;
const ROOM = 4;
const ATLAS = /^(name|blade|stop|yield|speed|oneway|ped|arrow|bike|noentry|nopark|access|share|push|tracks|crossbuck)(:|$)/;

export function sheetingOf(e: Pick<AssetEntry, 'subcategory' | 'extra'>): Sheeting | null {
  const x = e.extra ?? {}, sub = e.subcategory ?? '';
  const both = sub === 'street_sign' || Array.isArray(x.sign_codes);
  if (!both && !x.mutcd && !ROADSIDE.test(sub)) return null;
  return { both, floor: (typeof x.mount_height_m === 'number' ? x.mount_height_m : 1.2) - 0.05 };
}

interface Tri { part: number; at: number; z: number; area: number; x0: number; x1: number }

export function sheetedFaces(s: Sheeting, parts: readonly Shape[]): (Uint8Array | null)[] {
  const sides: Tri[][] = [[], []];
  parts.forEach(({ pos: P, nor: R, idx: I }, part) => {
    for (let at = 0; at < I.length; at += 3) {
      const a = I[at] * 3, b = I[at + 1] * 3, c = I[at + 2] * 3;
      if (Math.min(P[a + 1], P[b + 1], P[c + 1]) < s.floor) continue;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-10 || Math.abs(nz) < FLAT * l) continue;
      const facing = nx * R[a] + ny * R[a + 1] + nz * R[a + 2] < 0 ? -nz : nz;
      if (facing > 0 && !s.both) continue;
      sides[facing < 0 ? 0 : 1].push({ part, at, z: (P[a + 2] + P[b + 2] + P[c + 2]) / 3, area: l / 2, x0: Math.min(P[a], P[b], P[c]), x1: Math.max(P[a], P[b], P[c]) });
    }
  });
  const out: (Uint8Array | null)[] = parts.map(() => null);
  sides.forEach((list, k) => {
    list.sort((p, q) => (k ? q.z - p.z : p.z - q.z));
    let best: Tri[] = [], most = LEAST;
    for (let i = 0; i < list.length;) {
      let j = i, area = 0, x0 = Infinity, x1 = -Infinity;
      for (; j < list.length && Math.abs(list[j].z - list[i].z) <= DEPTH; j++) { area += list[j].area; x0 = Math.min(x0, list[j].x0); x1 = Math.max(x1, list[j].x1); }
      if (area > most * 1.02 && x1 - x0 >= NARROW) { most = area; best = list.slice(i, j); }
      i = j;
    }
    const held = parts.map(() => 0);
    for (const t of best) held[t.part] += t.area;
    const own = held.indexOf(Math.max(...held));
    for (const t of best) if (t.part === own) (out[own] ??= new Uint8Array(parts[own].idx.length / 3))[t.at / 3] = 1;
  });
  return out;
}

const mark = (m: THREE.Material, mask: N) => { (m as N).sheeting = mask; };
let near: N, far: N, atlas: N;

function only(p: Shape, flags: Uint8Array, want: number): Shape {
  const map = new Int32Array(p.pos.length / 3).fill(-1), idx: number[] = [], used: number[] = [];
  for (let t = 0; t < flags.length; t++) if (flags[t] === want) for (let k = 0; k < 3; k++) {
    const v = p.idx[t * 3 + k];
    if (map[v] < 0) { map[v] = used.length; used.push(v); }
    idx.push(map[v]);
  }
  const pick = (a: Float32Array, n: number) => { const o = new Float32Array(used.length * n); used.forEach((v, i) => o.set(a.subarray(v * n, v * n + n), i * n)); return o; };
  return { pos: pick(p.pos, 3), nor: pick(p.nor, 3), uv: pick(p.uv, 2), idx: Uint32Array.from(idx) };
}

export function sheetLevel(e: AssetEntry, level: { meshes: readonly THREE.Mesh[]; far?: Piece[] }) {
  const s = sheetingOf(e);
  if (!s) return;
  if (level.far) {
    const flags = sheetedFaces(s, level.far);
    level.far = level.far.flatMap((p, i) => {
      const f = flags[i];
      if (!f || p.aux[3] !== 0) return [p];
      const face: Piece = { ...only(p, f, 1), aux: [p.aux[0], p.aux[1], p.aux[2], TAG] };
      return f.includes(0) ? [{ ...only(p, f, 0), aux: p.aux }, face] : [face];
    });
    return;
  }
  const geos = level.meshes.map((m) => m.geometry);
  if (geos.some((g) => !g.index || Object.keys(g.attributes).length > ROOM)) return;
  const flags = sheetedFaces(s, geos.map((g) => ({ pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv.array, idx: g.index!.array }) as Shape));
  level.meshes.forEach((m, i) => {
    const g = geos[i], I = g.index!.array, mask = new Float32Array(g.attributes.position.count), f = flags[i];
    if (f) for (let t = 0; t < f.length; t++) if (f[t]) mask[I[t * 3]] = mask[I[t * 3 + 1]] = mask[I[t * 3 + 2]] = 1;
    g.setAttribute('sheeting', new THREE.BufferAttribute(mask, 1));
    mark(m.material as THREE.Material, (near ??= T.step(0.99, T.attribute('sheeting', 'float'))));
  });
}

export function sheetMerged(m: THREE.Material) { mark(m, (far ??= T.step(TAG, T.fract(T.attribute('aux', 'vec4').w.add(TAG / 2))))); }

export function sheetAtlas(m: THREE.Material) { mark(m, (atlas ??= T.attribute('wcol', 'vec4').x)); }

export function sheetQuads(g: THREE.BufferGeometry, keys: readonly string[]) {
  const col = new Uint8Array(keys.length * 16);
  keys.forEach((k, i) => { if (ATLAS.test(k)) for (let v = 0; v < 4; v++) col[(i * 4 + v) * 4] = 255; });
  g.setAttribute('wcol', new THREE.BufferAttribute(col, 4, true));
}
