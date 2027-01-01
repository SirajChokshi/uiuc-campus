




import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GAIN, lit } from '../hero-light.ts';

type N = any;
const T: N = TSL;

export type Region = [number, number, number, number];
export interface TvMark { material: string; regions?: Region[];   exact?: boolean }

const TV = /(^|[^a-z])(tvs?|televisions?|video)([^a-z]|$)/i;
const STILL = /menu|monitor|sign|board|poster|exit|bezel|frame|stand|mount|body|case|casing|back|bracket|off/i;

const KNOWN: Record<string, TvMark> = {
  int_black_dog: { material: 'emissive_screen', regions: [[0.502, 0.0026, 0.998, 0.3724], [0.002, 0.3776, 0.498, 0.7474], [0.002, 0.0026, 0.498, 0.3724]] },
  int_dean: { material: 'emissive_sign', regions: [[0.793, 0.5635, 0.999, 0.6787], [0.793, 0.6807, 0.999, 0.7959]] },
  int_here: { material: 'emissive_screen', regions: [[0.002, 0.0025, 0.5189, 0.4087], [0.6686, 0.4137, 0.998, 0.6455]] },
  int_ihotel: { material: 'emissive_screen', regions: [[0.0029, 0.3545, 0.6221, 0.7002]] },
  int_ike_dining: { material: 'emissive_west_sign', regions: [[0.5635, 0.335, 0.8115, 0.499]] },
  int_illini_union: { material: 'emissive_rc_img', regions: [[0.2251, 0.6128, 0.3364, 0.6958]] },
  int_joes: { material: 'emissive_screen', regions: [[0.0029, 0.0029, 0.4971, 0.2783], [0.5029, 0.0029, 0.9971, 0.2783]] },
  int_jupiters: { material: 'emissive_glow', regions: [[0.0044, 0.2153, 0.3159, 0.3901], [0.3247, 0.2153, 0.6362, 0.3901]] },
  int_kams: { material: 'emissive_screens', regions: [[0.002, 0.2773, 0.3301, 0.4609], [0.335, 0.2773, 0.6631, 0.4609], [0.668, 0.4658, 0.9961, 0.6494]] },
  int_lincoln_hall: { material: 'emissive_hub_glow', regions: [[0.0029, 0.3373, 0.3096, 0.5638]] },
  int_red_lion: { material: 'emissive_screen', regions: [[0.5029, 0.0032, 0.9971, 0.2969], [0.0029, 0.0032, 0.4971, 0.2969], [0.0029, 0.5281, 0.3096, 0.7094]] },
  int_spurlock: { material: 'emissive_screens', regions: [[0.0049, 0.5049, 0.9795, 0.9951]] },
  int_watsons: { material: 'emissive_glow', regions: [[0.0039, 0.0039, 0.4727, 0.2676], [0.4805, 0.0039, 0.9492, 0.2676]] },
};

export const namedTv = (name: string) => TV.test(name) && !STILL.test(name);

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function region(v: unknown): Region | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every(fin)) return null;
  const [a, b, c, d] = v as number[], r: Region = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
  return r[2] > r[0] && r[3] > r[1] ? r : null;
}

export function readTvs(raw: unknown): TvMark[] | null {
  const list = (raw as { tvs?: unknown } | null | undefined)?.tvs;
  if (!Array.isArray(list)) return null;
  const out: TvMark[] = [];
  for (const x of list) {
    if (typeof x === 'string') { if (x) out.push({ material: x }); continue; }
    const { material, regions } = (x ?? {}) as { material?: unknown; regions?: unknown };
    if (typeof material !== 'string' || !material) continue;
    if (regions === undefined) { out.push({ material }); continue; }
    const rs = (Array.isArray(regions) ? regions : []).map(region).filter((r): r is Region => !!r);
    if (rs.length) out.push({ material, regions: rs });
  }
  return out;
}

export function tvMark(id: string, given: TvMark[] | null, name: string, glows: boolean): TvMark | null {
  if (given) {
    const mine = given.filter((m) => m.material === name);
    if (!mine.length) return null;
    return mine.some((m) => !m.regions) ? { material: name } : { material: name, regions: mine.flatMap((m) => m.regions!) };
  }
  if (!glows) return null;
  if (namedTv(name)) return { material: name };
  const k = Object.hasOwn(KNOWN, id) ? KNOWN[id] : null;
  return k?.material === name ? { ...k, exact: true } : null;
}


export const RATE = 5;
export const SHOT = 2.8;

const SHOTS: [number, number, number, number, number, number][] = [
  [0.92, 0.1, 0.5, 0.9, 0.4, 1],
  [0.62, 1, 0.2, 0.8, 0.35, 1.1],
  [0.64, 0, 0.7, 0.2, 0.55, 0.9],
  [0.76, 0.35, 0, 0.65, 0.15, 1.06],
  [0.9, 0.9, 0.3, 0.1, 0.6, 0.94],
  [0.64, 0.8, 0.75, 1, 0.6, 1.08],
  [0.6, 0.2, 0.15, 0, 0.3, 0.92],
  [0.76, 0.65, 1, 0.35, 0.85, 1.04],
];
const INSET = 0.01;

export interface Frame { x: number; y: number; size: number; gain: number }

export function frameAt(t: number, channel = 0, out: Frame = { x: 0, y: 0, size: 1, gain: 1 }): Frame {
  const s = Math.floor(Math.max(0, t) * RATE) / RATE + channel * (SHOT * 5 + 1.4);
  const n = Math.floor(s / SHOT), k = s / SHOT - n, [size, x0, y0, x1, y1, gain] = SHOTS[n % SHOTS.length];
  const room = 1 - size - 2 * INSET;
  out.x = INSET + room * (x0 + (x1 - x0) * k); out.y = INSET + room * (y0 + (y1 - y0) * k); out.size = size; out.gain = gain;
  return out;
}


type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export const TV_ATTR = 'tvrect';
const NEAR = 0.01;

const fits = (r: Region, q: Region, exact?: boolean) => exact
  ? r.every((v, i) => Math.abs(v - q[i]) <= NEAR)
  : r[0] >= q[0] - NEAR && r[1] >= q[1] - NEAR && r[2] <= q[2] + NEAR && r[3] <= q[3] + NEAR;

export function tvSurfaces(g: THREE.BufferGeometry, tex: THREE.Texture, mark: TvMark, channels = new Map<string, number>()): Float32Array | null {
  const U = g.attributes[tex.channel ? `uv${tex.channel}` : 'uv'] as Attr | undefined, P = g.attributes.position as Attr | undefined;
  if (!U || !P) return null;
  const n = U.count, ix = g.index, count = ix ? ix.count : n, at = (i: number) => (ix ? ix.getX(i) : i);
  const up = new Int32Array(n).map((_, i) => i);
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a: number, b: number) => { up[root(a)] = root(b); };
  if (!g.boundingSphere) g.computeBoundingSphere();
  const q = 1e4 / Math.max(g.boundingSphere!.radius, 1e-6), seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(P.getX(i) * q)},${Math.round(P.getY(i) * q)},${Math.round(P.getZ(i) * q)},${Math.round(U.getX(i) * 8192)},${Math.round(U.getY(i) * 8192)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i); else join(i, j);
  }
  for (let i = 0; i + 2 < count; i += 3) { join(at(i + 1), at(i)); join(at(i + 2), at(i)); }

  const box = new Map<number, Region>();
  for (let i = 0; i < count; i++) {
    const v = at(i), r = root(v), u = U.getX(v), w = U.getY(v), b = box.get(r);
    if (!b) box.set(r, [u, w, u, w]);
    else { b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], w); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], w); }
  }
  if (tex.matrixAutoUpdate) tex.updateMatrix();
  const p = new THREE.Vector2(), o = new THREE.Vector2(), plays = new Map<number, number[]>();
  for (const [r, b] of box) {
    const w = b[2] - b[0], h = b[3] - b[1];
    if (w < 1e-3 || h < 1e-3) continue;
    p.set(b[0], b[1]).applyMatrix3(tex.matrix); o.set(b[2], b[3]).applyMatrix3(tex.matrix);
    const img = region([p.x, p.y, o.x, o.y]);
    if (!img || (mark.regions && !mark.regions.some((m) => fits(img, m, mark.exact)))) continue;
    const key = img.map((v) => Math.round(v * 50)).join();
    let c = channels.get(key);
    if (c === undefined) channels.set(key, (c = channels.size % 2));
    plays.set(r, [b[0], b[1], c ? -w : w, h]);
  }
  if (!plays.size) return null;
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const v = plays.get(root(i)); if (v) out.set(v, i * 4); }
  return out;
}


const now: Frame = { x: 0, y: 0, size: 1, gain: 1 };
let tick = -1, clock: { time: number } = { time: 0 };
const channels: N[] = [0, 1].map((c) => { const f = frameAt(0, c); return T.uniform(new THREE.Vector4(f.x, f.y, f.size, f.gain)).setGroup(T.renderGroup); });
function advance() {
  const k = Math.floor(clock.time * RATE);
  if (k === tick) return;
  tick = k;
  channels.forEach((u, c) => { const f = frameAt(k / RATE + 1e-6, c, now); u.value.set(f.x, f.y, f.size, f.gain); });
}
for (const u of channels) u.onRenderUpdate(advance);

const graphs = new Map<number, { glow: N; color: N }>();
function graph(ch: number) {
  let G = graphs.get(ch);
  if (G) return G;
  const r = T.attribute(TV_ATTR, 'vec4'), uv = T.uv(ch), size = T.abs(r.zw);
  const f = T.select(r.z.lessThan(0), channels[1], channels[0]);
  const on = r.w.greaterThan(0);
  const moved = r.xy.add(f.xy.mul(size)).add(uv.sub(r.xy).mul(f.z));
  const at = T.varying(T.vec3(T.select(on, moved, uv), T.select(on, f.w, 1)), 'tvAt');
  const glow = T.vec3(T.replaceDefaultUV(at.xy, T.materialEmissive)).mul(at.z);
  const base = T.vec4(T.replaceDefaultUV(at.xy, T.materialColor));
  graphs.set(ch, (G = { glow, color: T.vec4(base.rgb.mul(at.z), base.a) }));
  return G;
}

function own(src: THREE.BufferGeometry, rects: Float32Array) {
  const g = new THREE.BufferGeometry();
  g.name = src.name; g.setIndex(src.index); g.groups = src.groups.slice(); g.userData = { ...src.userData };
  g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
  g.setAttribute(TV_ATTR, new THREE.BufferAttribute(rects, 4));
  return g;
}

export function playTvs(id: string, raw: unknown, meshes: THREE.Mesh[], made: { dispose(): void }[], time?: { time: number }): number {
  if (time) clock = time;
  const given = readTvs(raw), byMat = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>(), picks = new Map<string, number>();
  for (const m of meshes) {
    const mat = m.material as THREE.MeshStandardMaterial;
    if (!mat?.isMeshStandardMaterial || (m as THREE.SkinnedMesh).isSkinnedMesh) continue;
    const l = byMat.get(mat);
    if (l) l.push(m); else byMat.set(mat, [m]);
  }
  let played = 0;
  for (const [mat, ms] of byMat) {
    const mark = tvMark(id, given, mat.name, !!mat.emissiveMap), tex = mat.emissiveMap ?? mat.map;
    if (!mark || !tex) continue;
    const found = new Map<THREE.BufferGeometry, THREE.BufferGeometry | null>();
    for (const m of ms) {
      if (found.has(m.geometry)) continue;
      const rects = tvSurfaces(m.geometry, tex, mark, picks);
      found.set(m.geometry, rects && own(m.geometry, rects));
    }
    if (![...found.values()].some(Boolean)) continue;
    let out = mat as unknown as THREE.MeshStandardNodeMaterial;
    if (!out.isNodeMaterial) {
      out = lit(mat, { fill: 1 / GAIN, shade: false, vertex: false });
      made.push(out);
    }
    const G = graph(tex.channel);
    if (mat.emissiveMap) out.emissiveNode = G.glow;
    if (mat.map && mat.map.channel === tex.channel) out.colorNode = G.color;
    out.userData.tv = true;
    out.needsUpdate = true;
    for (const m of ms) {
      let g = found.get(m.geometry);
      if (g) played++;
      else found.set(m.geometry, (g = own(m.geometry, new Float32Array(m.geometry.attributes.position.count * 4))));
      m.geometry = g; m.material = out;
    }
    for (const g of found.values()) made.push(g!);
  }
  return played;
}
