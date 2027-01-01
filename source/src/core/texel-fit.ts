
import * as THREE from 'three/webgpu';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry } from './assets.ts';
import type { Polygon, XZ } from './data.ts';
import { inPolygon } from './geo.ts';
import { noteKinds } from './seamless/burst-stages.ts';
import { earlyCaps, type EarlyPlan } from './seamless/tripload-caps.ts';
import { notedSize } from './slim/texpath-files.ts';
import { measureAway } from './texel-away.ts';
import type { Quality } from './types.ts';


type Obj = Record<string, any>;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Fit = (w: number, h: number, cap: number) => [number, number];
type Size = [number, number] | null;

export type Kind = 'colour' | 'normal' | 'data';
const RANK: Record<Kind, number> = { data: 0, normal: 1, colour: 2 };

export const DENSITY: Record<Kind, number> = { colour: 1250, normal: 1000, data: 600 };
export const TIER: Record<Quality, { scale: number; ceiling: number }> = {
  low: { scale: 0.4, ceiling: 16e6 }, medium: { scale: 0.6, ceiling: 40e6 }, high: { scale: 0.85, ceiling: 90e6 }, ultra: { scale: 1, ceiling: 120e6 },
};
const COVER = 0.6;
const GIVE = 0.3;
const FLOOR = 256;

const ONE = new Float32Array(1), BITS = new Int32Array(ONE.buffer), BASE = (127 + 3) << 4, BINS = 14 * 16;
function binOf(edge: number) {
  ONE[0] = edge;
  const b = (BITS[0] >> 19) - BASE;
  return b < 0 ? 0 : b >= BINS ? BINS - 1 : b;
}
function edgeOf(bin: number) { BITS[0] = (bin + BASE + 1) << 19; return ONE[0]; }

export interface Demand {
  kind: Kind;
  keep: boolean;
  edge: number;
  weight: number;
}

const KINDS: Record<string, Kind> = {
  baseColorTexture: 'colour', emissiveTexture: 'colour', diffuseTexture: 'colour', sheenColorTexture: 'colour', specularColorTexture: 'colour',
  diffuseTransmissionColorTexture: 'colour',
  normalTexture: 'normal', clearcoatNormalTexture: 'normal',
  metallicRoughnessTexture: 'data', occlusionTexture: 'data', specularGlossinessTexture: 'data', transmissionTexture: 'data', thicknessTexture: 'data',
  clearcoatTexture: 'data', clearcoatRoughnessTexture: 'data', sheenRoughnessTexture: 'data', specularTexture: 'data', diffuseRoughnessTexture: 'data',
  iridescenceTexture: 'data', iridescenceThicknessTexture: 'data', anisotropyTexture: 'data', diffuseTransmissionTexture: 'data',
};
const BAKED = /light_?map|light_?bake|baked_?light|(^|[^a-z0-9])lm_/i;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function fitsTexels(e: AssetEntry, path: string) {
  if (e?.category !== 'homes') return false;
  let first: { level: number; path?: string } | undefined;
  for (const l of e.lods ?? []) if (l.path && (!first || l.level < first.level)) first = l;
  return path === (first?.path ?? e.path);
}

interface Slot { image: number; kind: Kind | null; uv: number; tile: number }

const imageOf = (g: Obj, i: number) => { const t = g.textures?.[i]; return t?.extensions?.EXT_texture_webp?.source ?? t?.extensions?.EXT_texture_avif?.source ?? t?.source; };

function slotsOf(g: Obj, m: Obj): Slot[] {
  const out: Slot[] = [];
  const walk = (o: Obj) => {
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (!v || typeof v !== 'object' || Array.isArray(v) || k === 'extras') continue;
      if (typeof v.index !== 'number' || !/texture$/i.test(k)) { walk(v); continue; }
      const image: unknown = imageOf(g, v.index);
      if (typeof image !== 'number') continue;
      const T = v.extensions?.KHR_texture_transform, [su, sv] = T?.scale ?? [1, 1], tile = Math.abs(su * sv), uv = T?.texCoord ?? v.texCoord ?? 0;
      const kind = BAKED.test(k) || !has(KINDS, k) ? null : KINDS[k];
      const same = out.find((s) => s.image === image && s.uv === uv && s.tile === tile && s.kind && kind);
      if (!same) out.push({ image, kind, uv, tile });
      else if (RANK[kind!] > RANK[same.kind!]) same.kind = kind;
    }
  };
  if (m && typeof m === 'object') walk(m);
  return out;
}


const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((o) => o && typeof o === 'object') : []);
const nums = (v: unknown): number[] => (Array.isArray(v) ? v : []);
const vec = (v: unknown): number[] | null => (Array.isArray(v) && v.length >= 3 && Number.isFinite(v[0] + v[1] + v[2]) ? v : null);

type Away = (x: number, y: number, z: number) => number;

function awayFrom(e: AssetEntry): Away | null {
  const x: Obj = e.extra ?? {}, pl: Obj = x.placement ?? {}, col: Obj = x.collision ?? {}, o = vec(pl.position);
  const floors = arr(x.floors), rooms = arr(x.rooms).filter((r) => Array.isArray(r.polygon?.[0]) && r.polygon[0].length > 2);
  if (!o || !floors.length || !rooms.length) return null;
  const ground = num(pl.gradeY, o[1]) - o[1], levelY = new Map(floors.map((f) => [num(f.level), num(f.y)]));
  const areas: { b: number[]; y: number; on?: (px: number, pz: number) => boolean }[] = [];
  const box = (xs: number[], zs: number[]) => [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  for (const r of rooms) {
    const ring = r.polygon[0] as XZ[], y = levelY.get(num(r.level)) ?? 0;
    if (y > ground) areas.push({ b: box(ring.map((p) => p[0]), ring.map((p) => p[1])), y, on: (px, pz) => inPolygon(r.polygon as Polygon, px, pz) });
  }
  const outside: Obj = col.outside ?? {};
  for (const g of [outside, ...arr(col.floors)]) {
    const v = nums(g.walkable?.vertices), ix = nums(g.walkable?.indices);
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, y = Math.max(v[a + 1], v[b + 1], v[c + 1]);
      if (!(y > ground)) continue;
      const ax = v[a], az = v[a + 2], ux = v[b] - ax, uz = v[b + 2] - az, wx = v[c] - ax, wz = v[c + 2] - az, det = ux * wz - uz * wx;
      if (Math.abs(det) < 1e-6) continue;
      areas.push({
        b: box([ax, v[b], v[c]], [az, v[b + 2], v[c + 2]]), y,
        on: (px, pz) => { const s = ((px - ax) * wz - (pz - az) * wx) / det, q = (ux * (pz - az) - uz * (px - ax)) / det; return s >= 0 && q >= 0 && s + q <= 1; },
      });
    }
    for (const q of arr(g.boxes)) {
      const c = vec(q.center), s = vec(q.size);
      if (q.kind === 'floor' && c && s && c[1] + s[1] / 2 > ground) areas.push({ b: [c[0] - s[0] / 2, c[2] - s[2] / 2, c[0] + s[0] / 2, c[2] + s[2] / 2], y: c[1] + s[1] / 2 });
    }
  }
  let top = (_x: number, _z: number) => ground;
  const good = areas.filter((a) => a.b.every(Number.isFinite));
  if (good.length) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const { b } of good) { x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); }
    x0 = Math.floor(x0) - 1; z0 = Math.floor(z0) - 1;
    const W = Math.floor(x1) - x0 + 2, H = Math.floor(z1) - z0 + 2;
    if (W > 400 || H > 400) return null;
    const grid = new Float32Array(W * H).fill(ground), spread = new Float32Array(W * H).fill(ground);
    for (const { b, y, on } of good) for (let j = Math.floor(b[1]); j <= Math.floor(b[3]); j++) for (let i = Math.floor(b[0]); i <= Math.floor(b[2]); i++) {
      const k = (j - z0) * W + i - x0;
      if (grid[k] >= y) continue;
      const hit = (fx: number, fz: number) => !on || on(Math.min(b[2] - 1e-3, Math.max(b[0] + 1e-3, i + fx)), Math.min(b[3] - 1e-3, Math.max(b[1] + 1e-3, j + fz)));
      if (hit(0.5, 0.5) || (b[2] - b[0] < 1 && b[3] - b[1] < 1) || hit(0.1, 0.1) || hit(0.9, 0.9) || hit(0.1, 0.9) || hit(0.9, 0.1)) grid[k] = y;
    }
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const y = grid[j * W + i];
      if (y > ground) for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const k = (j + q) * W + i + p; if (y > spread[k]) spread[k] = y; }
    }
    top = (px, pz) => { const i = Math.floor(px) - x0, j = Math.floor(pz) - z0; return i < 0 || j < 0 || i >= W || j >= H ? ground : spread[j * W + i]; };
  }
  return (px, py, pz) => Math.max(0, py - top(px, pz) - 2.5);
}

export function shareOf(size: number, away: number, outdoor: boolean) {
  const small = 0.65 + 0.35 * Math.min(1, Math.max(0, (size - 0.4) / 1.1));
  const far = Math.max(0.45, 1 / (1 + Math.max(0, away - 0.5) / 2.5));
  return small * far * (outdoor ? 0.85 : 1);
}


function flats(a: Attr) {
  const ib = a as THREE.InterleavedBufferAttribute, n = a.itemSize;
  if (ib.isInterleavedBufferAttribute) {
    const { array, stride } = ib.data;
    if (array instanceof Float32Array) {
      const out = new Float32Array(a.count * n);
      for (let i = 0, o = 0, s = ib.offset; i < a.count; i++, s += stride) for (let k = 0; k < n; k++) out[o++] = array[s + k];
      return out;
    }
  } else if (a.array instanceof Float32Array) return a.array;
  const out = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.getComponent(i, k);
  return out;
}

interface Tally { kind: Kind; keep: boolean; sum: number; worth: number; bins: Float64Array }
interface Use { prim: Obj; M: THREE.Matrix4; outdoor: boolean; copies: number }
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

export async function measureTexels(parser: GLTFParser, e: AssetEntry, files: string[] = [], paced = true): Promise<(Demand | null)[]> {
  const g = parser.json as Obj, images: Obj[] = g.images ?? [], nodes: Obj[] = g.nodes ?? [];
  const baked = new Set<string>([e.maps, ...(e.lods ?? []).map((l) => l.maps)].flatMap((m) => Object.values(m ?? {})));
  const slots: Slot[][] = (g.materials ?? []).map((m: Obj) => slotsOf(g, m));
  const get = (i: number) => parser.getDependency('accessor', i) as Promise<Attr>;
  const split = nodes.some((n) => n.name === 'interior'), hifi = e.extra?.hifi === true;

  const uses: Use[] = [], pending: Promise<unknown>[] = [];
  const v3 = (v: number[] | undefined, d: number) => (v ? new THREE.Vector3(v[0], v[1], v[2]) : new THREE.Vector3(d, d, d));
  const quat = (v: number[] | undefined) => (v ? new THREE.Quaternion(v[0], v[1], v[2], v[3]) : new THREE.Quaternion());
  const walk = (i: number, up: THREE.Matrix4, indoor: boolean, depth: number) => {
    const n = nodes[i], name: string = n?.name ?? '';
    if (!n || depth > 64 || (hifi && name.startsWith('shadow_proxy'))) return;
    const L = n.matrix ? new THREE.Matrix4().fromArray(n.matrix) : new THREE.Matrix4().compose(v3(n.translation, 0), quat(n.rotation), v3(n.scale, 1));
    const M = new THREE.Matrix4().multiplyMatrices(up, L), inside = indoor || name === 'interior';
    const prims = (n.mesh === undefined ? [] : g.meshes?.[n.mesh]?.primitives ?? []).filter((p: Obj) => slots[p.material]?.length) as Obj[];
    const add = (W: THREE.Matrix4, copies: number) => { for (const prim of prims) uses.push({ prim, M: W, outdoor: split && !inside, copies }); };
    const I: Record<string, number> | undefined = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
    if (prims.length && !I) add(M, 1);
    else if (prims.length && I) {
      const read = (k: string) => (I[k] === undefined ? null : get(I[k]));
      pending.push(Promise.all([read('TRANSLATION'), read('ROTATION'), read('SCALE')]).then(([T, R, S]) => {
        let c = 0, most = -1;
        if (S) for (let k = 0; k < S.count; k++) { const s = Math.abs(S.getX(k) * S.getY(k) * S.getZ(k)); if (s > most) { most = s; c = k; } }
        const one = new THREE.Matrix4().compose(v3(T ? [T.getX(c), T.getY(c), T.getZ(c)] : undefined, 0), quat(R ? [R.getX(c), R.getY(c), R.getZ(c), R.getW(c)] : undefined), v3(S ? [S.getX(c), S.getY(c), S.getZ(c)] : undefined, 1));
        add(one.premultiply(M), Math.max(1, (T ?? R ?? S)?.count ?? 1));
      }));
    }
    for (const c of n.children ?? []) walk(c, M, inside, depth + 1);
  };
  for (const s of g.scenes ?? []) for (const r of s.nodes ?? []) walk(r, new THREE.Matrix4(), false, 0);
  await Promise.all(pending);
  const loaded = await Promise.all(uses.map(async ({ prim }) => {
    const A = prim.attributes ?? {};
    if ((prim.mode ?? 4) !== 4 || A.POSITION === undefined || prim.extensions?.KHR_draco_mesh_compression) return null;
    const uvs = new Map<number, Attr>();
    const [P, I] = await Promise.all([get(A.POSITION), prim.indices === undefined ? null : get(prim.indices),
      ...[...new Set(slots[prim.material].map((s) => s.uv))].map(async (c) => { if (A[`TEXCOORD_${c}`] !== undefined) uvs.set(c, await get(A[`TEXCOORD_${c}`])); })]);
    return { P: P as Attr, I: I as Attr | null, uvs };
  }));

  const tally: (Tally | null)[] = images.map(() => null), away = uses.some((u) => u.outdoor) ? awayFrom(e) : null;
  let since = performance.now();
  for (let u = 0; u < uses.length; u++) {
    const use = uses[u], L = loaded[u], mine = slots[use.prim.material];
    for (const s of mine) {
      const t = (tally[s.image] ??= { kind: 'data', keep: BAKED.test(`${images[s.image]?.name ?? ''} ${files[s.image] ?? ''}`) || (!!files[s.image] && baked.has(files[s.image])), sum: 0, worth: 0, bins: new Float64Array(BINS) });
      if (!s.kind || !L) t.keep = true;
      else if (RANK[s.kind] > RANK[t.kind]) t.kind = s.kind;
    }
    const open = mine.filter((s) => !tally[s.image]!.keep && L?.uvs.has(s.uv));
    if (!L || !open.length) continue;
    if (paced && performance.now() - since > 5) { await pause(); since = performance.now(); }
    measure(L.P, L.I, L.uvs, open, tally, use, use.outdoor ? away : null, g.materials[use.prim.material].alphaMode === 'MASK');
  }

  const merged = new Map<string, Tally>();
  images.forEach((_, i) => {
    const t = tally[i], f = files[i];
    if (!t || !f) return;
    const o = merged.get(f);
    if (!o) { merged.set(f, t); return; }
    if (RANK[t.kind] > RANK[o.kind]) o.kind = t.kind;
    o.keep ||= t.keep; o.sum += t.sum; o.worth += t.worth;
    for (let b = 0; b < BINS; b++) o.bins[b] += t.bins[b];
    tally[i] = o;
  });
  return tally.map((t) => {
    if (!t) return null;
    let b = 0, acc = 0;
    while (b < BINS - 1 && (acc += t.bins[b]) < t.sum * COVER) b++;
    const known = t.sum > 0;
    return { kind: t.kind, keep: t.keep || !known, edge: known ? edgeOf(b) : 0, weight: known ? (RANK[t.kind] * 0.25 + 0.5) * (t.worth / t.sum) : 1 };
  });
}

function measure(P: Attr, I: Attr | null, uvs: Map<number, Attr>, slots: Slot[], tally: (Tally | null)[], { M, outdoor, copies }: Use, away: Away | null, leafy: boolean) {
  const nv = P.count, src = flats(P), m = M.elements;
  let pos = src;
  if (!M.equals(IDENT)) {
    pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv * 3; i += 3) {
      const x = src[i], y = src[i + 1], z = src[i + 2];
      pos[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
      pos[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      pos[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
  }
  const root = new Int32Array(nv);
  let idx: ArrayLike<number>;
  if (I) { idx = Uint32Array.from((I as THREE.BufferAttribute).array); for (let i = 0; i < nv; i++) root[i] = i; }
  else { const seq = new Uint32Array(nv); for (let i = 0; i < nv; i++) seq[i] = i; idx = seq; }
  const nt = (idx.length / 3) | 0;
  for (let k = 0; I && k < nt * 3; k += 3) {
    let ra = idx[k];
    while (root[ra] !== ra) ra = root[ra];
    for (let j = 1; j < 3; j++) {
      let r = idx[k + j];
      while (root[r] !== r) { const n = root[r]; root[r] = ra; r = n; }
      if (r !== ra) { if (r < ra) { root[ra] = r; ra = r; } else root[r] = ra; }
    }
  }
  const id = new Int32Array(nv);
  let np = 0;
  for (let i = 0; i < nv; i++) {
    const r = root[i];
    if (r === i) id[i] = np++; else { root[i] = root[r]; id[i] = id[r]; }
  }
  const ext = new Float32Array(np * 6);
  for (let o = 0; o < np * 6; o += 6) { ext[o] = ext[o + 1] = ext[o + 2] = Infinity; ext[o + 3] = ext[o + 4] = ext[o + 5] = -Infinity; }
  for (let k = 0; k < nt * 3; k++) {
    const i = idx[k], v = i * 3, o = id[i] * 6, x = pos[v], y = pos[v + 1], z = pos[v + 2];
    if (x < ext[o]) ext[o] = x; if (x > ext[o + 3]) ext[o + 3] = x;
    if (y < ext[o + 1]) ext[o + 1] = y; if (y > ext[o + 4]) ext[o + 4] = y;
    if (z < ext[o + 2]) ext[o + 2] = z; if (z > ext[o + 5]) ext[o + 5] = z;
  }
  for (let p = 0, o = 0; p < np; p++, o += 6) {
    const dx = ext[o + 3] - ext[o], dy = ext[o + 4] - ext[o + 1], dz = ext[o + 5] - ext[o + 2];
    ext[o] = leafy ? Infinity : Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  const whole = new Float32Array(nt);
  let total = 0;
  for (let t = 0; t < nt; t++) {
    const A = idx[t * 3] * 3, B = idx[t * 3 + 1] * 3, C = idx[t * 3 + 2] * 3;
    const ux = pos[B] - pos[A], uy = pos[B + 1] - pos[A + 1], uz = pos[B + 2] - pos[A + 2];
    const vx = pos[C] - pos[A], vy = pos[C + 1] - pos[A + 1], vz = pos[C + 2] - pos[A + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, s = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (s > 1e-9 && s < Infinity) { whole[t] = s; total += s; }
  }
  const gap = nt > 2 * SAMPLE ? total / SAMPLE : 0, cap = gap ? SAMPLE + 1 : nt;
  const at = new Int32Array(cap), area = new Float32Array(cap), mass = new Float32Array(cap), share = new Float32Array(cap), per = new Float32Array(cap);
  let ns = 0, mark = gap / 2;
  for (let t = 0; t < nt; t++) {
    const s = whole[t];
    if (!s) continue;
    let w = s;
    if (gap) {
      if (mark >= s) { mark -= s; continue; }
      const hits = Math.ceil((s - mark) / gap);
      mark += hits * gap - s; w = hits * gap;
      if (ns >= cap) break;
    }
    const k = (at[ns] = t * 3), a = idx[k], A = a * 3, B = idx[k + 1] * 3, C = idx[k + 2] * 3;
    area[ns] = s; mass[ns] = w * copies;
    let up = 0;
    if (away) { const U = pos[A + 1] <= pos[B + 1] ? A : B, lo = pos[U + 1] <= pos[C + 1] ? U : C; up = away(pos[lo], pos[lo + 1], pos[lo + 2]); }
    share[ns++] = shareOf(ext[id[a] * 6], up, outdoor);
  }
  for (const [c, set] of uvs) {
    const list = slots.filter((s) => s.uv === c && s.tile > 0);
    if (!list.length) continue;
    const uv = flats(set);
    for (let n = 0; n < ns; n++) {
      const k = at[n], a = idx[k] * 2, b = idx[k + 1] * 2, d = idx[k + 2] * 2;
      const q = 0.5 * Math.abs((uv[b] - uv[a]) * (uv[d + 1] - uv[a + 1]) - (uv[d] - uv[a]) * (uv[b + 1] - uv[a + 1]));
      per[n] = q > 1e-10 && q < Infinity ? share[n] * Math.sqrt(area[n] / q) : 0;
    }
    for (const s of list) {
      const T = tally[s.image]!, f = DENSITY[s.kind!] / Math.sqrt(s.tile);
      for (let n = 0; n < ns; n++) {
        if (!per[n]) continue;
        const w = mass[n];
        T.bins[binOf(per[n] * f)] += w; T.sum += w; T.worth += w * share[n];
      }
    }
  }
}
const IDENT = new THREE.Matrix4(), SAMPLE = 6000;


const ladder = (edge: number) => Math.round(FLOOR * 2 ** (Math.max(0, Math.ceil(Math.log2(edge / FLOOR) * 8 - 1e-6)) / 8));

export function chooseCaps(demand: (Demand | null)[], sizes: Size[], cap: number, quality: Quality, fit: Fit, force?: number): number[] {
  const { scale, ceiling } = TIER[quality] ?? TIER.high;
  const capFor = (i: number, k: number) => {
    const d = demand[i], s = sizes[i];
    if (!d || d.keep || !s || s[0] * s[1] <= FLOOR * FLOOR) return cap;
    const long = Math.max(1, Math.sqrt(Math.max(s[0] / s[1], s[1] / s[0])) / 2), want = d.edge * scale * k;
    if (want * long >= cap) return cap;
    const c = ladder(want * long), [w, h] = fit(s[0], s[1], c), [W, H] = fit(s[0], s[1], cap);
    return c >= cap || w * h >= W * H ? cap : c;
  };
  const held = (caps: number[]) => caps.reduce((sum, c, i) => { const s = sizes[i]; if (!s) return sum; const [w, h] = fit(s[0], s[1], c); return sum + w * h; }, 0);
  const caps = sizes.map((_, i) => capFor(i, 1));
  if (force === undefined ? held(caps) <= ceiling : force <= 0) return caps;
  const squeeze = (p: number) => sizes.map((_, i) => {
    const rank = Math.min(1, Math.max(0, ((demand[i]?.weight ?? 1) - 0.3) / 0.7));
    return capFor(i, 1 - GIVE * (1 - 0.67 * rank) * Math.min(1, Math.max(0, p - rank)));
  });
  if (force !== undefined) return squeeze(force);
  let lo = 0, hi = 2;
  for (let n = 0; n < 8; n++) { const mid = (lo + hi) / 2; if (held(squeeze(mid)) > ceiling) lo = mid; else hi = mid; }
  return squeeze(hi);
}

export interface Tools {
  fit: Fit;
  size(head: Uint8Array): Size;
  file(uri: string): string;
  read(uri: string): Promise<Blob>;
  early?: EarlyPlan;
}
const HEAD = 65536;

export interface Encoded { blob: Blob; kind: Kind; width: number; height: number }
const encoded = new WeakMap<object, Encoded>();
const WORTH = 512 * 512;
export const encodedOf = (t: THREE.Texture): Encoded | undefined => encoded.get(t.source);

export function texelPlan(entry: AssetEntry, quality: Quality) {
  return (parser: GLTFParser, cap: number, tools: Tools) => {
    const g = parser.json as Obj, images: Obj[] = g.images ?? [], caps: number[] = [], blobs: (Blob | null)[] = [];
    let demand: (Demand | null)[] = [];
    const linked = (d: Obj) => d.bufferView === undefined && typeof d.uri === 'string' && d.uri !== '' && !d.uri.startsWith('data:');
    const head = async (d: Obj, i: number): Promise<Size> => {
      if (d.bufferView !== undefined) {
        const b = (await parser.getDependency('bufferView', d.bufferView)) as ArrayBuffer, size = tools.size(new Uint8Array(b, 0, Math.min(b.byteLength, HEAD)));
        if (size && size[0] * size[1] >= WORTH) blobs[i] = new Blob([b], { type: d.mimeType ?? '' });
        return size;
      }
      if (!linked(d)) return null;
      const blob = await tools.read(d.uri);
      blobs[i] = blob;
      const known = notedSize(blob);
      return known !== undefined ? known : tools.size(new Uint8Array(await blob.slice(0, HEAD).arrayBuffer()));
    };
    const early = tools.early && images.length && images.every(linked) ? earlyCaps(tools.early, entry, images.map((d) => tools.file(d.uri)), {
      choose: (d, s, force) => chooseCaps(d, s, cap, quality, tools.fit, force),
      worth: (s) => !!s && s[0] * s[1] > FLOOR * FLOOR,
      read: (i) => head(images[i], i),
      measure: async (files) => (await measureAway(parser, entry, files)) ?? await measureTexels(parser, entry, files),
      settle: (d, c) => { demand = d; c.forEach((v, i) => { caps[i] = v; }); },
      fix: (i, c) => { caps[i] = c; },
      kinds: (d) => noteKinds(g, (i) => { const q = d[i]; return q && !q.keep ? q.kind : null; }),
    }) : undefined;
    const plan = async () => {
      try {
        const files = images.map((d) => (linked(d) ? tools.file(d.uri) : ''));
        const early = measureAway(parser, entry, files);
        const reads: Promise<Size>[] = [];
        let since = performance.now();
        for (let i = 0; i < images.length; i++) {
          if (performance.now() - since > 3) { await pause(); since = performance.now(); }
          reads.push(head(images[i], i).catch(() => null));
        }
        const sizes = await Promise.all(reads);
        if (!sizes.some((s) => s && s[0] * s[1] > FLOOR * FLOOR)) return;
        demand = (await early) ?? await measureTexels(parser, entry, files);
        caps.push(...chooseCaps(demand, sizes, cap, quality, tools.fit));
        noteKinds(g, (i) => { const d = demand[i]; return d && !d.keep ? d.kind : null; });
      } catch (err) { console.warn(`textures of ${entry.id}`, err); }
    };
    const done = async () => {
      try {
        const cache: (Promise<THREE.Texture> | undefined)[] = (parser as unknown as { sourceCache: [] }).sourceCache;
        await Promise.all(demand.map(async (d, i) => {
          const blob = blobs[i], t = d && !d.keep && blob ? await cache[i]?.catch(() => null) : null;
          const size = t?.image as { width: number; height: number } | undefined;
          if (t && d && blob && size && size.width * size.height >= WORTH) encoded.set(t.source, { blob, kind: d.kind, width: size.width, height: size.height });
        }));
      } catch {   }
      blobs.length = 0;
    };
    if (early) { tools.early!.caps = early; return { caps, start: () => null, done: async () => { await early.all; await done(); } }; }
    return { caps, start: () => (images.length ? plan() : null), done: () => (images.length ? done() : null) };
  };
}
export type TexelPlan = ReturnType<typeof texelPlan>;
