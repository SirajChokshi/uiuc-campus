
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { readable, type Attr } from './walkin-leaf-cut.ts';
import type { Edge, Family } from './walkin-dh-look-shape.ts';
import { Depths, INNER, OUTER, Soup, gather, has, median, placed, plain, reaches, worldBox, type Frame, type Region, type Src } from './walkin-sill-probe.ts';

type Any = any;
export type Mat = THREE.MeshStandardMaterial & { look?: { fill: number; shade: boolean; vertex: boolean; layers?: Any }; heroFill?: number; heroGain?: THREE.Vector2; heroSky?: THREE.Texture | null; heroTint?: THREE.Vector2 };

const ODD = /emissive|sign|poster|(^|_)art($|_|s)|artwork|wallart|print|picture|letter|decal|screen|menu|neon|logo|mirror|notice|plant|leaf|leaves|foliage|flower|ivy|lamp|glow|glass|glaz|window|mural|chalk|whiteboard|book|gfx|graphic|water|weather|grime|shadow|caster|backing|grass|lawn|mulch|soil|dirt|hedge|shrub|bark/i;
const LOOSE = /(^|_)(door|ent|entry|r|floor|walk)?mats?($|_|\d)|(^|_)mat_(in|entry|door|walk)|doormat|rug|runner|coir|fabric|cloth|linen|velvet|curtain|leather|goods|food|meal|uphol|cushion/i;
const MIXED = /props|atlas|surfaces|palette|swatch|kit\d*($|_)|misc|furn|detail|clutter|fixture|sheet|goods|stock|trim|frame|door|shelf|shelv|counter|table|chair|seat|locker|cabinet|(^|_)cab($|_)/i;
const METAL = /metal|steel|alu|chrome|inox|brass|bronze|iron|copper|zinc|gold|nickel|galv|(^|_)ss($|_)|rail/i;
const FLOORISH = /floor|flr|tile|terr|conc|stone|plank|parq|mosaic|pav|granite|marb|slate|carp|vct|lvt|lino|tread|stair|step|walk/i;
const WALLISH = /wall|plaster|paint|brick|stone|conc|drywall|stucco|panel|block|cmu|wains|dado|ashlar|lime|masonry|render/i;
const ROOFISH = /ceil|soffit|acoustic|roof/i;

const FAMILIES: [Family, RegExp][] = [
  ['carpet', /carp|broadloom|shag|berber|felt|moquette/],
  ['brick', /brick|clinker|flemish/],
  ['wood', /wood|oak|walnut|maple|birch|cherry|chestnut|mahogany|teak|pine|cedar|timber|plank|parq|laminate|lvt|bamboo|hickory|beech|shiplap|(^|_)ash($|_)/],
  ['stone', /terr|marb|granite|stone|lime|travert|slate|quartz|ashlar|sandst|flagst|bluestone|soapst|onyx/],
  ['tile', /tile|mosaic|ceramic|porcel|check|vct|quarry|hex|octag|metro|terracotta|lino|vinyl|paver/],
  ['concrete', /conc|cement|epoxy|screed|precast|cmu|block|sidewalk|pav|walk|rubber|stucco/],
];

export function familyOf(name: string): Family | null {
  const n = name.toLowerCase().replace(/^mat_/, '');
  for (const [f, re] of FAMILIES) if (re.test(n)) return f;
  return null;
}

export function familyByLook(c: THREE.Color | null, rough: number, home: boolean): Family {
  if (!c) return home ? 'wood' : 'stone';
  const hsl = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  if (hsl.h > 0.03 && hsl.h < 0.13 && hsl.s > 0.25 && hsl.l > 0.15 && hsl.l < 0.7) return 'wood';
  if (rough > 0.85 && hsl.s > 0.2) return 'carpet';
  return rough > 0.7 ? 'concrete' : 'stone';
}


const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

export function blockMean(d: ArrayLike<number>, o: number, out: number[]) {
  const bits = (at: number, n: number) => { let v = 0; for (let i = 0; i < n; i++) v |= ((d[o + ((at + i) >> 3)] >> ((at + i) & 7)) & 1) << i; return v; };
  const wide = (v: number, n: number) => ((v << (8 - n)) | (v >> (2 * n - 8))) & 255;
  const b = d[o];
  let mode = 0;
  while (mode < 8 && !((b >> mode) & 1)) mode++;
  if (mode === 6) { for (let c = 0; c < 3; c++) out[c] = (wide(bits(7 + c * 14, 7), 7) + wide(bits(14 + c * 14, 7), 7)) / 2; return true; }
  if (mode !== 4 && mode !== 5) return false;
  const rot = bits(mode + 1, 2), cb = mode === 4 ? 5 : 7, ab = mode === 4 ? 6 : 8;
  let at = 8;
  for (let c = 0; c < 3; c++, at += cb * 2) out[c] = (wide(bits(at, cb), cb) + wide(bits(at + cb, cb), cb)) / 2;
  if (rot) out[rot - 1] = (wide(bits(at, ab), ab) + wide(bits(at + ab, ab), ab)) / 2;
  return true;
}

const means = new WeakMap<object, THREE.Color | null>();

export function meanOf(t: THREE.Texture | null | undefined): THREE.Color | null {
  if (!t) return null;
  const key = t.source ?? t;
  if (means.has(key)) return means.get(key)!;
  let got: THREE.Color | null = null;
  try {
    const sum = [0, 0, 0], srgb = t.colorSpace === THREE.SRGBColorSpace, T = t as Any;
    let n = 0;
    const add = (r: number, g: number, b: number) => {
      if (srgb) { sum[0] += LIN[r | 0]; sum[1] += LIN[g | 0]; sum[2] += LIN[b | 0]; } else { sum[0] += r / 255; sum[1] += g / 255; sum[2] += b / 255; }
      n++;
    };
    const img = t.image as Any;
    if (T.isCompressedTexture) {
      const levels = ((t.mipmaps ?? []) as Any[]).filter((l) => l?.data?.length >= 16);
      const l = levels.find((q) => q.width <= 32) ?? levels[levels.length - 1];
      if (l && t.format === THREE.RGBA_BPTC_Format) {
        const d = l.data as Uint8Array, m = [0, 0, 0], step = Math.max(1, Math.floor(d.length / 16 / 256));
        for (let o = 0; o + 16 <= d.length; o += 16 * step) if (blockMean(d, o, m)) add(m[0], m[1], m[2]);
      }
    } else if (img?.data && img.width && (img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray)) {
      const d = img.data as Uint8Array, px = img.width * img.height, k = Math.floor(d.length / px), step = Math.max(1, Math.floor(px / 512));
      if (k >= 3) for (let i = 0; i < px; i += step) add(d[i * k], d[i * k + 1], d[i * k + 2]);
    } else if (img?.width && typeof OffscreenCanvas !== 'undefined' && (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap)) {
      const g = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true });
      if (g) { g.drawImage(img, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; for (let i = 0; i < d.length; i += 4) add(d[i], d[i + 1], d[i + 2]); }
    }
    if (n) got = new THREE.Color().setRGB(sum[0] / n, sum[1] / n, sum[2] / n);
  } catch { got = null; }
  means.set(key, got);
  return got;
}

const real = (t: THREE.Texture | null | undefined) => (t && t.name !== 'neutral' ? t : null);
export const mapOf = (m: Mat) => real(m.map) ?? real(m.normalMap);
export const tinted = (m: Mat) => !!m.vertexColors || !!m.look?.layers?.even;


export interface Donor {
  S: Soup; t: number; mesh: THREE.Mesh; g: THREE.BufferGeometry; mat: Mat; M: THREE.Matrix4;
  name: string; asset: string;
  family: Family | null;
  color: THREE.Color | null;
  tiled: boolean;
  mapped: boolean;
  near: number[];
  ax: number;
}

export interface Known { asset?: string; color?: THREE.Color | null; key?: string }

export const cornersOf = (g: THREE.BufferGeometry, at: number) => { const ix = g.index?.array; return ix ? [ix[at], ix[at + 1], ix[at + 2]] : [at, at + 1, at + 2]; };
const leafName = (n: string) => n.slice(n.lastIndexOf('/') + 1).replace(/\.\w+$/, '');

export function lends(m: THREE.Mesh): boolean {
  const mat = m.material as Mat & Any, u = m.userData;
  if (!mat.isMeshStandardMaterial || mat.transparent || mat.alphaTest > 0 || mat.transmission > 0 || mat.alphaHash) return false;
  if (u.glazing || u.walkinSill || u.walkinSteps || u.walkinLeaf || u.walkinRest || m.name === 'casters' || m.name === 'contact') return false;
  if (ODD.test(mat.name || m.name) || mat.look?.layers?.glass) return false;
  if (mat.emissive && mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.05 && mat.emissiveIntensity > 0 && !(mat.look?.layers?.even && !real(mat.emissiveMap))) return false;
  const g = m.geometry;
  return readable(g) && !!g.attributes.normal && g.attributes.position.array instanceof Float32Array && g.groups.length <= 1;
}

function repeats(g: THREE.BufferGeometry, map: THREE.Texture, known: boolean) {
  const U = g.attributes.uv as Attr | undefined;
  if (!U || map.channel || map.wrapS === THREE.ClampToEdgeWrapping || map.wrapT === THREE.ClampToEdgeWrapping) return false;
  if (known) return true;
  const step = Math.max(1, Math.floor(U.count / 400));
  for (let i = 0; i < U.count; i += step) { const u = U.getX(i), v = U.getY(i); if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) return true; }
  return false;
}

function tri(S: Soup, t: number) {
  const T = S.t, o = t * 9, e = [T[o + 3] - T[o], T[o + 4] - T[o + 1], T[o + 5] - T[o + 2]], f = [T[o + 6] - T[o], T[o + 7] - T[o + 1], T[o + 8] - T[o + 2]];
  const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(n[0], n[1], n[2]);
  return { n: l ? [n[0] / l, n[1] / l, n[2] / l] : [0, 0, 0], area: l / 2 };
}

function donorOf(S: Soup, t: number, ax: number, know: (m: Mat) => Known): Donor {
  const { mesh, M } = S.srcs[S.src[t]], g = mesh.geometry, mat = mesh.material as Mat, K = know(mat), map = mapOf(mat);
  const name = `${mat.name || mesh.name} ${map ? leafName(map.name) : ''}`.trim(), asset = K.asset ?? '';
  const v = cornersOf(g, S.at[t]);
  let color: THREE.Color | null = null;
  const base = real(mat.map);
  const tex = base ? K.color ?? meanOf(base) : new THREE.Color(1, 1, 1);
  if (tex) {
    color = tex.clone().multiply(mat.color ?? new THREE.Color(1, 1, 1));
    const C = g.attributes.color as Attr | undefined;
    if (C && tinted(mat)) color.multiply(new THREE.Color(C.getX(v[0]), C.getY(v[0]), C.getZ(v[0])));
  }
  const near: number[] = [];
  const same = S.srcs.map((s) => s.mesh.material === mat);
  for (let i = 0; i < S.n && near.length < 4000; i++) if (same[S.src[i]]) { const q = tri(S, i); if (Math.abs(q.n[ax]) > 0.8) near.push(i); }
  if (!near.includes(t)) near.push(t);
  const family = familyOf(asset) ?? familyOf(mat.name || '') ?? familyOf(map ? leafName(map.name) : '') ?? familyOf(K.key ?? '');
  return { S, t, mesh, g, mat, M, name, asset, family, color, tiled: !!map && repeats(g, map, !!asset), mapped: !!map, near, ax };
}

function pick(S: Soup, D: Depths, like: RegExp, know: (m: Mat) => Known, weight: (c: number) => number = () => 1, floor = false): number {
  const by = new Map<THREE.Material, number>(), each = new Map<number, number>(), worth = new Map<THREE.Material, number>();
  const matOf = (t: number) => S.srcs[S.src[t]].mesh.material as Mat;
  for (let c = 0; c < D.tri.length; c++) {
    const t = D.tri[c];
    if (t < 0) continue;
    const m = matOf(t);
    let w = worth.get(m);
    if (w === undefined) {
      const map = mapOf(m), K = know(m), n = `${m.name} ${map ? leafName(map.name) : ''}`, all = `${n} ${K.asset ?? ''}`;
      w = LOOSE.test(m.name) || LOOSE.test(map ? leafName(map.name) : '') ? 0.01 : METAL.test(all) || (m.metalness > 0.5 && !real(m.metalnessMap)) ? 0.03 : MIXED.test(n) ? 0.08 : ROOFISH.test(all) ? 0.1 : like.test(all) ? (floor ? 1.5 : 3) : 1;
      if (!floor && /fabric|leather/.test(K.asset ?? '')) w = 0.02;
      if (map && !repeats(S.srcs[S.src[t]].mesh.geometry, map, !!K.asset)) w *= 0.15;
      by.set(m, 0); worth.set(m, w);
    }
    const k = w * weight(c);
    by.set(m, by.get(m)! + k); each.set(t, (each.get(t) ?? 0) + k);
  }
  let best: THREE.Material | null = null, bw = 0;
  for (const [m, w] of by) if (w > bw) { bw = w; best = m; }
  if (!best || worth.get(best)! < 0.05) return -1;
  let out = -1; bw = 0;
  for (const [t, w] of each) if (matOf(t) === best) { const k = w * Math.min(4, 0.5 + tri(S, t).area); if (k > bw) { bw = k; out = t; } }
  return out;
}


export interface Ask {
  f: Frame; hw: number;
  a0: number; a1: number; lo: number; hi: number;
  floor: number; r0: number; r1: number;
  probes?: [number, number][];
}

export interface Around {
  floor: Donor | null; wall: Donor | null;
  metal: { color: THREE.Color; warm: boolean } | null;
  edges: [Edge, Edge];
  found: number;
  there: boolean;
}

const SOLID = 8;

function* soupOf(list: Src[], f: Frame, R: Region, keep?: (s: Src) => ((v: Float64Array, i: number) => boolean) | undefined) {
  const S = new Soup();
  yield* gather(S, list, f, R, keep);
  return S;
}

function edgesOf(S: Soup, A: Ask, solid: (k: number) => boolean, least = 0.5): [Edge, Edge] {
  let a0 = A.a0, a1 = A.a1;
  if (a1 > -0.3 && a0 < -0.7) a1 = -0.3; else if (a0 < 0.3 && a1 > 0.7) a0 = 0.3;
  if (a1 - a0 < 0.4) { const m = (a0 + a1) / 2; a0 = m - 0.2; a1 = m + 0.2; }
  const y0 = A.lo + Math.min(0.3, (A.hi - A.lo) * 0.5) + 0.05, y1 = Math.max(y0 + 0.5, A.hi + 0.7);
  return [-1, 1].map((side): Edge => {
    const D = new Depths(0, 2, 1, a0, a1, y0, y1, 0.1, 0.15);
    if (side < 0) D.paint(S, 1, -A.hw - 1.5, -A.hw + 0.12, solid, 0.6); else D.paint(S, -1, A.hw - 0.12, A.hw + 1.5, solid, 0.6);
    const gaps: number[] = [];
    let hit = 0;
    for (let i = 0; i < D.w; i++) {
      const col: number[] = [];
      for (let j = 0; j < D.h; j++) { const d = D.d[j * D.w + i]; if (has(d)) col.push(side * d - A.hw); }
      if (col.length >= Math.max(1, D.h * 0.4)) { hit++; gaps.push(median(col)); } else gaps.push(Infinity);
    }
    const near = gaps.filter((g) => g < Infinity);
    const wall = hit >= D.w * least ? median(near) : Infinity;
    const free = near.length ? Math.max(0, median(near, 0.2)) : Infinity;
    return { wall: Number.isFinite(wall) ? Math.max(0, wall) : Infinity, free };
  }) as [Edge, Edge];
}

function already(S: Soup, A: Ask) {
  const P = A.probes;
  if (!P || P.length < 2) return false;
  let hit = 0;
  for (const [a, y] of P) {
    const D = new Depths(1, 0, 2, -A.hw * 0.5, A.hw * 0.5, a - 0.05, a + 0.05, A.hw / 2, 0.1).paint(S, 1, A.lo - 0.3, A.hi + 0.4, undefined, 0.7);
    const m = median(Array.from(D.d));
    if (has(m) && Math.abs(m - y) < 0.07 && m > A.lo + 0.05) hit++;
  }
  return hit >= Math.max(1, P.length * 0.6);
}

function metalNear(S: Soup, know: (m: Mat) => Known): Around['metal'] {
  let best: Around['metal'] = null, most = 0;
  const count = new Map<number, number>();
  for (let t = 0; t < S.n; t++) if (S.k[t] !== SOLID) count.set(S.src[t], (count.get(S.src[t]) ?? 0) + 1);
  for (const [i, n] of count) {
    const m = S.srcs[i].mesh, mat = m.material as Mat, name = `${mat.name} ${know(mat).asset ?? ''}`;
    if (n <= most || !METAL.test(name) || /panel|roof|clad|louver|grate|mesh|corrug/i.test(name)) continue;
    const warm = /brass|bronze|gold|copper/i.test(name), map = real(mat.map);
    const c = map ? (know(mat).color ?? meanOf(map))?.clone().multiply(mat.color) ?? null : mat.color.clone();
    if (!c) continue;
    most = n; best = { color: c, warm };
  }
  return best;
}

const isGlass = (m: THREE.Mesh) => { const t = m.material as Any; return !!t.transparent || t.transmission > 0 || /glass|glaz/i.test(t.name); };

export function* indoors(meshes: readonly THREE.Mesh[], A: Ask, know: (m: Mat) => Known, keep?: (s: Src) => ((v: Float64Array, i: number) => boolean) | undefined): Steps<Around> {
  const { f, hw } = A, a0 = Math.min(A.a0, A.r0) - 0.5, a1 = Math.max(A.a1, A.r1) + 0.3;
  const R: Region = [-hw - 3.5, A.lo - 0.6, a0, hw + 3.5, A.hi + 2.4, a1], box = worldBox(f, R), list: Src[] = [];
  for (const m of meshes) {
    if (!plain(m) || m.userData.walkinSill || m.userData.walkinSteps || m.userData.walkinLeaf || m.name === 'contact' || m.name === 'casters') continue;
    const M = placed(m);
    if (!reaches(m, M, box)) continue;
    if (lends(m)) list.push({ mesh: m, kind: INNER, M });
    else if (isGlass(m) || (m.material as Mat).isMeshStandardMaterial) list.push({ mesh: m, kind: SOLID, M });
  }
  const S = yield* soupOf(list, f, R, keep);
  yield;
  const gives = (k: number) => k === INNER;
  const fl = new Depths(1, 0, 2, -hw - 1, hw + 1, A.r0, A.r1, 0.15).paint(S, 1, A.floor - 0.2, A.floor + 0.12, gives, 0.85);
  const off = (c: number) => A.r1 - fl.vAt(Math.floor(c / fl.w)), across = (c: number) => Math.abs(fl.uAt(c % fl.w));
  let ft = pick(S, fl, FLOORISH, know, (c) => (off(c) < 1.3 ? (across(c) <= hw + 0.3 ? 4 : 1) : 0), true);
  if (ft < 0) ft = pick(S, fl, FLOORISH, know, (c) => (across(c) <= hw ? 3 : 1) / (1 + off(c)), true);
  let found = median(Array.from(fl.d));
  if (ft < 0) {
    const wide = new Depths(1, 0, 2, -hw - 3, hw + 3, a0, a1, 0.25).paint(S, 1, A.floor - 0.5, A.floor + 0.3, gives, 0.85);
    ft = pick(S, wide, FLOORISH, know, undefined, true);
    if (!has(found)) found = median(Array.from(wide.d));
  }
  yield;
  const y0 = A.floor + 0.5, y1 = A.floor + 2;
  const L = new Depths(0, 2, 1, a0, a1, y0, y1, 0.2).paint(S, 1, -hw - 3.5, -hw + 0.15, gives, 0.8);
  const Rt = new Depths(0, 2, 1, a0, a1, y0, y1, 0.2).paint(S, -1, hw - 0.15, hw + 3.5, gives, 0.8);
  const both = new Depths(0, 2, 1, 0, L.tri.length * 2, 0, 1, 1);
  both.tri.set(L.tri); both.tri.set(Rt.tri, L.tri.length);
  let wt = pick(S, both, WALLISH, know), ax = 0;
  if (wt < 0) { wt = pick(S, new Depths(2, 0, 1, -hw - 3.5, hw + 3.5, y0, y1, 0.2).paint(S, 1, a0, a1, gives, 0.8), WALLISH, know); ax = 2; }
  yield;
  const floor = ft >= 0 ? donorOf(S, ft, 1, know) : null;
  yield;
  return { floor, wall: wt >= 0 ? donorOf(S, wt, ax, know) : null, metal: metalNear(S, know), edges: edgesOf(S, A, () => true), found, there: already(S, A) };
}

export interface Told { family: Family | null; color: THREE.Color | null; masonry: boolean }
export interface Outside extends Around { ground: Told | null; front: Told | null; plinth: Told | null }

const CODED: Record<number, Family | 'soft' | 'metal' | 'none'> = { 0: 'concrete', 1: 'brick', 2: 'stone', 3: 'stone', 4: 'concrete', 5: 'stone', 6: 'tile', 7: 'metal', 8: 'none', 9: 'wood', 10: 'soft', 11: 'soft', 12: 'brick', 13: 'none', 14: 'none', 15: 'none', 16: 'metal', 17: 'soft', 18: 'none' };
const coded = (g: THREE.BufferGeometry) => { const s = g.attributes.srf as Attr | undefined; return s?.itemSize === 4 && g.attributes.color ? s : null; };
const codeAt = (s: Attr, v: number) => Math.round(s.normalized ? s.getX(v) * (32767 / 1024) : s.getX(v));

function toldOf(S: Soup, D: Depths): Told | null {
  const by = new Map<string, { w: number; c: number[]; f: Family }>();
  for (const t of D.tri) {
    if (t < 0) continue;
    const g = S.srcs[S.src[t]].mesh.geometry, s = coded(g);
    if (!s) continue;
    const v = cornersOf(g, S.at[t])[0], f = CODED[codeAt(s, v)];
    if (!f || f === 'soft' || f === 'metal' || f === 'none') continue;
    const C = g.attributes.color as Attr, c = [C.getX(v), C.getY(v), C.getZ(v)], k = `${f}${c.map((q) => Math.round(q * 8)).join()}`;
    const e = by.get(k) ?? { w: 0, c, f };
    e.w++; by.set(k, e);
  }
  let best: { w: number; c: number[]; f: Family } | null = null;
  for (const e of by.values()) if (!best || e.w > best.w) best = e;
  return best && best.w >= 3 ? { family: best.f, color: new THREE.Color(best.c[0], best.c[1], best.c[2]), masonry: best.f !== 'wood' } : null;
}

export function* outdoors(list: Src[], A: Ask, know: (m: Mat) => Known): Steps<Outside> {
  const { f, hw } = A, a0 = Math.min(A.a0, 0) - 1, a1 = Math.max(A.a1, A.r1) + 0.5;
  const R: Region = [-hw - 4, A.lo - 0.8, a0, hw + 4, A.hi + 3, a1], box = worldBox(f, R);
  const mine = list.filter((s) => reaches(s.mesh, s.M, box)).map((s) => ({ ...s, kind: lends(s.mesh) ? OUTER : coded(s.mesh.geometry) ? SOLID + 1 : SOLID }));
  const S = yield* soupOf(mine, f, R);
  yield;
  const gives = (k: number) => k === OUTER, tells = (k: number) => k === SOLID + 1;
  const fl = (take: (k: number) => boolean) => new Depths(1, 0, 2, -hw - 1.5, hw + 1.5, A.r0, A.r1, 0.2).paint(S, 1, A.floor - 0.35, A.floor + 0.25, take, 0.85);
  const front = (take: (k: number) => boolean, y0: number, y1: number) => new Depths(2, 0, 1, -hw - 4, hw + 4, y0, y1, 0.2).paint(S, 1, a0, Math.max(A.a0, 0) + 1.2, take, 0.8);
  const beside = (D: Depths) => (c: number) => (Math.abs(D.uAt(c % D.w)) > hw + 0.1 ? 1 : 0.05);
  const F = fl(gives), ft = pick(S, F, FLOORISH, know, undefined, true);
  yield;
  const floor = ft >= 0 ? donorOf(S, ft, 1, know) : null;
  yield;
  const W = front(gives, A.hi + 0.3, A.hi + 2.8), wt = pick(S, W, WALLISH, know, beside(W));
  const wall = wt >= 0 ? donorOf(S, wt, 2, know) : null;
  yield;
  const P = front(gives, A.lo - 0.1, A.lo + 0.6), pt = pick(S, P, WALLISH, know, beside(P));
  const low = pt >= 0 ? donorOf(S, pt, 2, know) : null;
  yield;
  const told = (d: Donor | null): Told | null => (d ? { family: d.family, color: d.color, masonry: !!d.family && d.family !== 'wood' && d.family !== 'carpet' } : null);
  const G = fl(tells);
  let found = median(Array.from(F.d));
  if (!has(found)) found = median(Array.from(G.d));
  return {
    floor, wall, metal: metalNear(S, know), edges: edgesOf(S, A, () => true, 0.6), found, there: already(S, A),
    ground: told(floor) ?? toldOf(S, G), front: told(wall) ?? toldOf(S, front(tells, A.hi + 0.3, A.hi + 2.8)), plinth: told(low) ?? toldOf(S, front(tells, A.lo - 0.1, A.lo + 0.6)),
  };
}

export function lender(S: Soup, D: Depths, like: RegExp, ax: number, know: (m: Mat) => Known = () => ({}), floor = false): Donor | null {
  const t = pick(S, D, like, know, undefined, floor);
  return t >= 0 ? donorOf(S, t, ax, know) : null;
}
export const lenderAt = (S: Soup, t: number, ax: number, know: (m: Mat) => Known = () => ({})) => donorOf(S, t, ax, know);
