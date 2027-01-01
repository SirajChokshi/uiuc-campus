
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { imageSize, imageType, type AssetEntry } from '../../../core/assets.ts';
import type { Polygon, XZ } from '../../../core/data.ts';
import { resolveUri } from '../../../core/packs.ts';
import { together } from '../../../core/together.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../render/api.ts';
import { boostShell } from './peek-boost.ts';
import { beyond, within } from './peek-lower.ts';
import { ownPixels } from './peek-pixels.ts';
import { area, inRing, rPoly } from '../geom.ts';
import { daylight, lum, skyOf } from '../hero-daylight.ts';
import { Pace, atOnce, type Steps } from '../hero-pace.ts';
import type { HeroLightmap } from '../api.ts';
import type { P3, PeekBox, PeekLook, PeekRequest, PeekShell } from './peek-api.ts';
import { ahead, along, blocks, covers, facing, front, openingOf, pointOf, rise, spread as reachOut, upright, type Opening, withDecks, withFloors } from './peek-opening.ts';
import { empty } from '../memcap/empty.ts';
import { buildAway, lapses } from './peek-build-away.ts';
import { bind, blank, copyLight, decodeEdge, layout, measureUse, place, plan, rootOf, share, tameGlow, tileOf, unused, verticesOf, type Pixels, type Source, type Use } from './peek-large.ts';
import { thinAway } from './peek-large-away.ts';
import { MOST_ADDED, Near, REACH, addWear, census, damaged, mend, suspect, wear, type Wear } from './peek-mend.ts';
import { PICTURE, cropOf, cut, edgeFor, packPatches, patches, type Crop } from './peek-sharp.ts';
import { dimmed, duskOf } from '../int-interiors/after-dark.ts';
import { MODE_SCALE, NightMap, NightSamples, fixedMode, nightScale, nightShare, settle, spread, type Night } from './peek-night.ts';
import { thinnerReady } from './peek-thin.ts';
import { leafy, partOf } from './peek-thin-lean.ts';
import { DECODING, decodes, served } from './peek-build-room.ts';
import { vertexAdded, vertexAt, vertexBake, vertexNight, vertexRaw, vertexSky, type VertexBake, type VertexLight } from './peek-vertex.ts';

type N = any;
const T: N = TSL;

const S = 16;
const MAPPED = 0, FIXED = 1, GLOWS = 2, LATE = 3;
const BEHIND = 0.3;
const BACK = 0.2;
const TINY = 0.08;
const BATCH = 1500;
const HUNG = /neon|poster|decal|sticker|flyer|(^|_)(art|print|film|sign|signs|menu|menus|decor)(_|\d|$)/i;
const INSET = 0.05;

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

async function bytes(ctx: Ctx, path: string) {
  const r = await ctx.assets.fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.arrayBuffer();
}

async function decode(buf: ArrayBuffer, edge: number, square = false): Promise<Pixels> {
  const blob = new Blob([buf], { type: imageType(buf, 'image/png') }), known = imageSize(new Uint8Array(buf, 0, Math.min(buf.byteLength, 65536)));
  return decodes.run(known ? known[0] * known[1] * 4 : DECODING / 2, () => shrink(blob, known, edge, square));
}
async function shrink(blob: Blob, size: [number, number] | null, edge: number, square: boolean): Promise<Pixels> {
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let img: ImageBitmap | null = null;
  if (!size) { img = await createImageBitmap(blob, o); size = [img.width, img.height]; }
  const k = Math.min(1, edge / Math.max(size[0], size[1]));
  const w = square ? edge : Math.max(1, Math.round(size[0] * k)), h = square ? edge : Math.max(1, Math.round(size[1] * k));
  if (!img) img = await createImageBitmap(blob, { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  c.drawImage(img, 0, 0, w, h); img.close();
  return { w, h, px: c.getImageData(0, 0, w, h).data };
}

interface Model { g: GLTF; image(t: THREE.Texture): Promise<ArrayBuffer> | null;   file(t: THREE.Texture): string | null }

const readModel = (ctx: Ctx, path: string, json?: N) => together(path, (p) => bytes(ctx, p), (at, get) => readModelAt(ctx, at, get, at === path ? json : undefined));
async function readModelAt(ctx: Ctx, path: string, get: (p: string) => Promise<ArrayBuffer>, json?: N): Promise<Model> {
  const data = json ? null : await get(path), buffers = new Map<number, ArrayBuffer>();
  let input: ArrayBuffer | string = data!, uris: (string | undefined)[] = [];
  if (/\.gltf$/i.test(path)) {
    const j = json ?? JSON.parse(new TextDecoder().decode(data!));
    await Promise.all((j.buffers ?? []).map(async (b: { uri?: string }, i: number) => { if (b.uri && !b.uri.startsWith('data:')) buffers.set(i, await get(resolveUri(path, b.uri))); }));
    uris = (j.images ?? []).map((d: { uri?: string }) => d.uri);
    input = JSON.stringify(j);
  }
  const loader = new GLTFLoader();
  let parser: N;
  if (buffers.size) loader.register(served(buffers));
  loader.register((p) => {
    parser = p;
    parser.loadImageSource = async (i: number) => { const t = new THREE.Texture(); t.userData.image = i; return t; };
    return { name: 'peek_deferred' };
  });
  const g = await loader.parseAsync(input, '');
  return { g, file: (t) => { const u = uris[t.userData.image as number]; return u && !u.startsWith('data:') ? resolveUri(path, u) : null; }, image: (t) => {
    const i = t.userData.image as number | undefined, d = i === undefined ? null : parser.json.images[i];
    if (!d) return null;
    if (d.bufferView !== undefined) return parser.getDependency('bufferView', d.bufferView);
    const u = uris[i!] ?? d.uri;
    return u && !u.startsWith('data:') ? bytes(ctx, resolveUri(path, u)) : null;
  } };
}

const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const under = (o: THREE.Object3D | null, f: (o: THREE.Object3D) => boolean) => { for (; o; o = o.parent) if (f(o)) return true; return false; };
const coarsest = (e: AssetEntry) => (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level).at(-1);

interface Look { key: string | null; load: (() => Promise<ArrayBuffer> | null) | null; tint: P3; mode: number; rep: [number, number]; two: boolean; cut: boolean; layer: number; hung: boolean; soft: boolean; leafy?: number;   picture?: boolean;   late?: P3 }
interface Piece { g: THREE.BufferGeometry; M: THREE.Matrix4; look: Look; lm: string | null; tile?: number[]; ix?: Uint32Array; use?: Use; own?: number[]; once?: boolean; pos?: Float32Array;   mended?: number; crop?: Crop;   late?: number[]; vert?: VertexBake; vlit?: VertexLight }
interface Bake { l: HeroLightmap; chan: string; tile: number[]; use: Use }
const WHOLE = [0, 0, 1, 1];

class Out {
  v = new Float32Array(S * 16384); i = new Uint32Array(65536); nv = 0; ni = 0; both = 0;
  back = [0, 0];
  room(nv: number, ni: number) {
    if ((this.nv + nv) * S > this.v.length) { const v = new Float32Array(Math.max(this.v.length * 2, (this.nv + nv) * S)); v.set(this.v); this.v = v; }
    if (this.ni + ni > this.i.length) { const i = new Uint32Array(Math.max(this.i.length * 2, this.ni + ni)); i.set(this.i); this.i = i; }
  }
  quad(q: P3[], c: P3, sky = 0) {
    this.room(4, 6);
    const b = this.nv;
    for (const p of q) { this.v.set([p[0], p[1], p[2], 0, 0, 0, this.back[0], this.back[1], 1, 1, 1, FIXED, c[0], c[1], c[2], sky], this.nv++ * S); }
    this.i.set([b, b + 1, b + 2, b, b + 2, b + 3], this.ni); this.ni += 6;
  }
}

type Poly = Float32Array[];
function split(poly: Poly, k: number, at: number): [Poly, Poly] {
  const lo: Poly = [], hi: Poly = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = a[k] - at, db = b[k] - at;
    (da < 0 ? lo : hi).push(a);
    if ((da < 0) !== (db < 0)) { const t = da / (da - db), m = a.map((x, j) => x + (b[j] - x) * t); lo.push(m); hi.push(m); }
  }
  return [lo, hi];
}
function outside(poly: Poly, b: PeekBox): Poly[] {
  for (let k = 0; k < 3; k++) if (poly.every((v) => v[k] <= b.min[k]) || poly.every((v) => v[k] >= b.max[k])) return [poly];
  const out: Poly[] = [];
  let rest = poly;
  for (let k = 0; k < 3 && rest.length > 2; k++) {
    const [lo, up] = split(rest, k, b.min[k]);
    if (lo.length > 2) out.push(lo);
    if (up.length < 3) return out;
    const [mid, hi] = split(up, k, b.max[k]);
    if (hi.length > 2) out.push(hi);
    rest = mid;
  }
  return out;
}
function* carve(out: Out, boxes: PeekBox[]): Steps {
  const src = out.i.slice(0, out.ni), both = out.both;
  out.ni = 0;
  for (let t = 0; t < src.length; t += 3) {
    if (both && t === both) out.both = out.ni;
    if (t % (BATCH * 3) === 0) yield;
    const v = out.v, A = src[t] * S, B = src[t + 1] * S, C = src[t + 2] * S;
    const hit = boxes.some((b) => { for (let k = 0; k < 3; k++) if (Math.max(v[A + k], v[B + k], v[C + k]) <= b.min[k] || Math.min(v[A + k], v[B + k], v[C + k]) >= b.max[k]) return false; return true; });
    out.room(0, 3);
    if (!hit) { out.i[out.ni++] = src[t]; out.i[out.ni++] = src[t + 1]; out.i[out.ni++] = src[t + 2]; continue; }
    let polys: Poly[] = [[v.slice(A, A + S), v.slice(B, B + S), v.slice(C, C + S)]];
    for (const b of boxes) polys = polys.flatMap((q) => outside(q, b));
    for (const q of polys) {
      out.room(q.length, (q.length - 2) * 3);
      const base = out.nv;
      for (const x of q) out.v.set(x, out.nv++ * S);
      for (let j = 1; j + 1 < q.length; j++) { out.i[out.ni++] = base; out.i[out.ni++] = base + j; out.i[out.ni++] = base + j + 1; }
    }
  }
}

const openingAt = (O: Opening[], x: number, y: number, z: number) => O.find((o) => blocks([o], x, y, z));

interface Card { t: number; o: Opening; out: boolean; a0: number; a1: number; y0: number; y1: number; u0: number; u1: number }
function cards(g: THREE.BufferGeometry, O: Opening[], at: (i: number, k: number) => void, p: Float32Array, flip: boolean, kept?: Uint32Array) {
  const P = g.attributes.position, U = g.attributes.uv, ix = kept ?? g.index?.array, count = Math.floor((ix ? ix.length : P.count) / 3);
  const found = new Map<number, Card>(), turn = new Map<number, Card>();
  for (let t = 0; t < count; t++) {
    const i = [0, 1, 2].map((k) => (ix ? ix[t * 3 + k] : t * 3 + k));
    i.forEach((q, k) => at(q, k * 3));
    const o = openingAt(O, (p[0] + p[3] + p[6]) / 3, (p[1] + p[4] + p[7]) / 3, (p[2] + p[5] + p[8]) / 3);
    if (!o) continue;
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1, sloped = facing(o, nx, ny, nz) / l, level = (nx * o.n[0] + nz * o.n[1]) / l;
    const f = (Math.abs(sloped) < 0.7 && o.lean ? level : sloped) * (flip ? -1 : 1);
    if (Math.abs(f) < 0.7) continue;
    const A = [0, 3, 6].map((k) => along(o, p[k], p[k + 2])), Y = o.lean ? [0, 3, 6].map((k) => rise(o, p[k], p[k + 1], p[k + 2])) : [p[1], p[4], p[7]], S = i.map((q) => (U ? U.getX(q) : 0));
    found.set(t, { t, o, out: f > 0, a0: Math.min(...A), a1: Math.max(...A), y0: Math.min(...Y), y1: Math.max(...Y), u0: Math.min(...S), u1: Math.max(...S) });
  }
  const all = [...found.values()], meet = (a: Card, b: Card) => a.o === b.o && a.a0 < b.a1 - 0.01 && b.a0 < a.a1 - 0.01 && a.y0 < b.y1 - 0.01 && b.y0 < a.y1 - 0.01;
  const fronts = all.filter((c) => c.out);
  for (const c of all) {
    if (c.out || fronts.some((f) => meet(c, f))) continue;
    const whole = { ...c };
    for (const d of all) if (!d.out && meet(c, d)) { whole.u0 = Math.min(whole.u0, d.u0); whole.u1 = Math.max(whole.u1, d.u1); }
    turn.set(c.t, whole);
  }
  return turn;
}

function* gather(pieces: Piece[], O: Opening[], out: Out, field: Field | null, night: NightMap | null = null): Steps {
  const p = new Float32Array(9);
  let work = 0;
  for (const { g, M, look, lm, tile = WHOLE, ix: thinned, own: copy, once, pos, crop, late, vert, vlit } of pieces) {
    const P = g.attributes.position, U = g.attributes.uv, L = lm ? g.attributes[lm] : null, C = vert ? null : g.attributes.color, Nn = g.attributes.normal, ix = thinned ?? g.index?.array;
    const e = M.elements, count = Math.floor((ix ? ix.length : P.count) / 3), flip = M.determinant() < 0;
    const map = new Int32Array(P.count).fill(-1), usual = look.mode === MAPPED && !L ? FIXED : night && look.late ? LATE : look.mode;
    const two = look.two && !once;
    const at = (i: number, k: number) => { const x = pos ? pos[i * 3] : P.getX(i), y = pos ? pos[i * 3 + 1] : P.getY(i), z = pos ? pos[i * 3 + 2] : P.getZ(i); p[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; p[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; p[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; };
    out.room(Math.min(P.count, count * 3), count * (two ? 6 : 3));
    const turn = look.hung && !look.two ? cards(g, O, at, p, flip, thinned) : null;
    for (let t = 0; t < count; t++) {
      if (++work % BATCH === 0) yield;
      const a = ix ? ix[t * 3] : t * 3, b = ix ? ix[t * 3 + 1] : t * 3 + 1, c = ix ? ix[t * 3 + 2] : t * 3 + 2;
      at(a, 0); at(b, 3); at(c, 6);
      const cx = (p[0] + p[3] + p[6]) / 3, cy = (p[1] + p[4] + p[7]) / 3, cz = (p[2] + p[5] + p[8]) / 3, held = blocks(O, cx, cy, cz, look.hung ? undefined : p);
      if (!look.hung && (held || covers(O, p))) continue;
      const win = held ? openingAt(O, cx, cy, cz) : undefined, card = turn?.get(t);
      const mode = win && usual === MAPPED ? FIXED : usual, own = !!card || mode !== usual;
      if (own) out.room(3, 0);
      for (let k = 0; k < 3; k++) {
        const i = k === 0 ? a : k === 1 ? b : c;
        if (map[i] >= 0 && !own) continue;
        map[i] = out.nv;
        const back = win ? Math.max(0, front(win, p[k * 3], p[k * 3 + 1], p[k * 3 + 2]) + INSET) : 0;
        const o = out.nv++ * S, v = out.v, x = p[k * 3] - (win ? win.n[0] * back * (win.lean?.[0] ?? 1) : 0), y = p[k * 3 + 1] - (win?.lean ? win.lean[1] * back : 0), z = p[k * 3 + 2] - (win ? win.n[1] * back * (win.lean?.[0] ?? 1) : 0);
        v[o] = x; v[o + 1] = y; v[o + 2] = z; v[o + 3] = crop ? crop.layer : look.layer;
        v[o + 4] = U ? (card ? card.u0 + card.u1 - U.getX(i) : U.getX(i)) * look.rep[0] : 0; v[o + 5] = U ? U.getY(i) * look.rep[1] : 0;
        if (crop) { const c = crop.tile; v[o + 4] = c[0] + v[o + 4] * c[2]; v[o + 5] = c[1] + v[o + 5] * c[3]; }
        v[o + 6] = L ? tile[0] + L.getX(i) * tile[2] : 0; v[o + 7] = L ? tile[1] + L.getY(i) * tile[3] : 0;
        v[o + 8] = look.tint[0] * (C ? C.getX(i) : 1); v[o + 9] = look.tint[1] * (C ? C.getY(i) : 1); v[o + 10] = look.tint[2] * (C ? C.getZ(i) : 1); v[o + 11] = mode;
        if ((mode === FIXED || mode === LATE) && field) {
          let up = 0;
          if (Nn) { const nx = Nn.getX(i), ny = Nn.getY(i), nz = Nn.getZ(i), wy = e[1] * nx + e[5] * ny + e[9] * nz; up = wy / (Math.hypot(e[0] * nx + e[4] * ny + e[8] * nz, wy, e[2] * nx + e[6] * ny + e[10] * nz) || 1); }
          if (copy) { const k = 0.8 + 0.4 * (up * 0.5 + 0.5); for (let j = 0; j < 4; j++) v[o + 12 + j] = copy[j] * k; }
          else if (vlit) vertexAt(vlit, i, v, o + 12);
          else field.read(x, z, 0.62 + 0.68 * (up * 0.5 + 0.5), v, o + 12);
          if (night && mode === LATE) {
            for (let j = 0; j < 3; j++) v[o + 12 + j] *= look.late![j] / Math.max(look.tint[j], 0.02);
            v[o + 15] *= lum(look.late!) / Math.max(lum(look.tint), 0.02);
          }
          if (night) {
            const [s, t] = copy || (vert && !vert.night) ? night.none : night.at((x - field.x0) / 1.5, (z - field.z0) / 1.5);
            v[o + 6] = s; v[o + 7] = t;
            if (mode === FIXED && !copy) v[o + 11] = fixedMode(vert ? 1 : 0.62 + 0.68 * (up * 0.5 + 0.5));
          }
        } else if (night && late && L) { v[o + 12] = late[0] + L.getX(i) * late[2]; v[o + 13] = late[1] + L.getY(i) * late[3]; }
        if (win && mode === FIXED) v[o + 15] = Math.max(v[o + 15], POSTER);
      }
      const rev = flip !== !!card;
      out.i[out.ni++] = map[a]; out.i[out.ni++] = map[rev ? c : b]; out.i[out.ni++] = map[rev ? b : c];
      if (two) { out.i[out.ni++] = map[a]; out.i[out.ni++] = map[rev ? b : c]; out.i[out.ni++] = map[rev ? c : b]; }
      if (own) map[a] = map[b] = map[c] = -1;
    }
  }
}

const sample = (m: Pixels, u: number, v: number) => (Math.min(m.h - 1, Math.max(0, Math.floor(v * m.h))) * m.w + Math.min(m.w - 1, Math.max(0, Math.floor(u * m.w)))) * 4;

class Field {
  x0: number; z0: number; nx: number; nz: number; d: Float32Array; mean = [0, 0, 0, 0, 0];
  constructor(x0: number, z0: number, x1: number, z1: number) { this.x0 = x0; this.z0 = z0; this.nx = Math.max(1, Math.ceil((x1 - x0) / 1.5)); this.nz = Math.max(1, Math.ceil((z1 - z0) / 1.5)); this.d = new Float32Array(this.nx * this.nz * 5); }
  cell(x: number, z: number) { return (Math.min(this.nz - 1, Math.max(0, Math.floor((z - this.z0) / 1.5))) * this.nx + Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / 1.5)))) * 5; }
  read(x: number, z: number, k: number, v: Float32Array, o: number) {
    const c = this.cell(x, z), w = this.d[c + 4];
    for (let j = 0; j < 3; j++) v[o + j] = (w > 0 ? this.d[c + j] / w : this.mean[j]) * k;
    v[o + 3] = (w > 0 ? this.d[c + 3] / w : this.mean[3]) * k;
  }
}

function quantile(s: [number, number][], q: number) {
  const l = s.filter((e) => e[0] > 1e-4 && e[1] > 0).sort((a, b) => a[0] - b[0]), total = l.reduce((t, e) => t + e[1], 0);
  let acc = 0;
  for (const [v, w] of l) if ((acc += w) >= total * q) return v;
  return 0;
}

function* measure(pieces: Piece[], f: Field, lamps: Pixels, sky: Pixels | null, lut: Float32Array, kl: number, kd: number, floor: number, albedo: (l: Look) => number, night?: { map: NightMap; k: number; s: NightSamples }, vert?: { lamps: number; sky: number; lit: boolean; alone: boolean }): Steps<[number, number]> {
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), E = new THREE.Vector3(), F = new THREE.Vector3(), got: number[] = [], ql: [number, number][] = [], qd: [number, number][] = [];
  let work = 0;
  const all = pieces.reduce((s, p) => s + (p.lm || p.vert ? (p.ix?.length ?? (p.g.index ?? p.g.attributes.position).count) / 3 : 0), 0), every = Math.max(1, Math.floor(all / 5000)), raw = [0, 0, 0, 0];
  for (const { g, M, lm, look, tile = WHOLE, ix: thinned, late, vert: vb } of pieces) {
    if (!lm && !vb) continue;
    const P = g.attributes.position, L = lm ? g.attributes[lm] : null, ix = thinned ?? g.index?.array, count = Math.floor((ix ? ix.length : P.count) / 3), alb = albedo(look);
    for (let t = 0; t < count; t++) {
      if (++work % BATCH === 0) yield;
      const a = ix ? ix[t * 3] : t * 3, b = ix ? ix[t * 3 + 1] : t * 3 + 1, c = ix ? ix[t * 3 + 2] : t * 3 + 2;
      A.fromBufferAttribute(P, a).applyMatrix4(M); B.fromBufferAttribute(P, b).applyMatrix4(M); C.fromBufferAttribute(P, c).applyMatrix4(M);
      const size = E.subVectors(C, B).cross(F.subVectors(B, A)).length() / 2;
      if (size < 1e-5 || (work % every && size < 0.25)) continue;
      const w = size < 0.25 ? size * every : size, y = (A.y + B.y + C.y) / 3;
      if (y < floor - 0.3 || y > floor + 4) continue;
      const cell = f.cell((A.x + B.x + C.x) / 3, (A.z + B.z + C.z) / 3);
      if (!L) {
        if (!vb || !vert) continue;
        const sum = [0, 0, 0, 0], more = [0, 0, 0];
        for (const q of [a, b, c]) {
          vertexRaw(vb, q, raw);
          for (let j = 0; j < 4; j++) sum[j] += raw[j] / 3;
          if (night) vertexAdded(vb, q).forEach((x, j) => { more[j] += x / 3; });
        }
        const l = sum.slice(0, 3).map((x) => x * vert.lamps), d = sum[3] * vert.sky;
        if (vert.alone) { ql.push([lum(l) * alb, w]); qd.push([d * alb, w]); }
        got.push(cell, w, l[0], l[1], l[2], d);
        if (night) night.s.add(cell / 5, w, alb, l.map((x) => x / night.k), more.map((x) => (x * vert.lamps) / night.k));
        continue;
      }
      const u = tile[0] + ((L.getX(a) + L.getX(b) + L.getX(c)) / 3) * tile[2], v = tile[1] + ((L.getY(a) + L.getY(b) + L.getY(c)) / 3) * tile[3], i = sample(lamps, u, v);
      const l = [lut[lamps.px[i]] * kl, lut[lamps.px[i + 1]] * kl, lut[lamps.px[i + 2]] * kl];
      let d = 0;
      if (sky) { const q = sample(sky, u, v); d = (lut[sky.px[q]] * 0.21 + lut[sky.px[q + 1]] * 0.72 + lut[sky.px[q + 2]] * 0.07) * kd; }
      ql.push([lum(l) * alb, w]); qd.push([d * alb, w]);
      got.push(cell, w, l[0], l[1], l[2], d);
      if (night && late) night.s.add(cell / 5, w, alb, l.map((x) => x / night.k), night.map.read(late[0] + ((L.getX(a) + L.getX(b) + L.getX(c)) / 3) * late[2], late[1] + ((L.getY(a) + L.getY(b) + L.getY(c)) / 3) * late[3]));
    }
  }
  const fit = (v: number, target: number) => (v > 0 ? Math.min(4, Math.max(0.1, (target / v) ** 0.6)) : 1);
  yield;
  const gl = fit(quantile(ql, 0.6), LAMPS);
  yield;
  const gd = sky || vert?.lit ? fit(quantile(qd, 0.85), SKY) : 1;
  for (let i = 0; i < got.length; i += 6) {
    const k = got[i], w = got[i + 1];
    for (let j = 0; j < 4; j++) { const l = got[i + 2 + j] * (j < 3 ? gl : gd) * w; f.d[k + j] += l; f.mean[j] += l; }
    f.d[k + 4] += w; f.mean[4] += w;
  }
  for (let j = 0; j < 4; j++) f.mean[j] = f.mean[4] ? f.mean[j] / f.mean[4] : j < 3 ? 0.3 : 0;
  return [gl, gd];
}

function edged(ring: XZ[], off: number, around = false) {
  const r = (area(ring) > 0) !== around ? ring : [...ring].reverse(), n = r.length;
  const N = r.map((a, i): XZ => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
  const q = r.map((p, i): XZ => {
    const u = N[(i + n - 1) % n], v = N[i], k = off / Math.max(0.4, 1 + u[0] * v[0] + u[1] * v[1]);
    return [p[0] + (u[0] + v[0]) * k, p[1] + (u[1] + v[1]) * k];
  });
  return { N, q };
}

function lid(out: Out, p: Polygon, y: number, up: boolean, c: P3, free?: (x: number, z: number) => boolean) {
  const [pts, ...holes] = p.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z))), base = out.nv, tris = THREE.ShapeUtils.triangulateShape(pts, holes), all = [pts, ...holes].flat();
  out.room(all.length, 3 * tris.length);
  for (const { x, y: z } of all) out.v.set([x, y, z, 0, 0, 0, out.back[0], out.back[1], 1, 1, 1, FIXED, c[0], c[1], c[2], 0], out.nv++ * S);
  for (const [a, b, d] of tris) {
    if (free?.((all[a].x + all[b].x + all[d].x) / 3, (all[a].y + all[b].y + all[d].y) / 3)) continue;
    const faces = (all[b].y - all[a].y) * (all[d].x - all[a].x) - (all[b].x - all[a].x) * (all[d].y - all[a].y) > 0, [e, f] = faces === up ? [b, d] : [d, b];
    out.i.set([base + a, base + e, base + f], out.ni); out.ni += 3;
  }
}

interface Seam { floor: boolean; ceiling: boolean; open?: XZ[]; shared?: boolean }

function enclose(out: Out, ring: XZ[], y0: number, y1: number, O: Opening[], c: P3, room?: XZ[], fitted = false, seam?: Seam) {
  const around = !!room, { N, q } = edged(ring, around ? 0.01 : BEHIND, around), n = q.length;
  const xs = q.map((p) => p[0]), zs = q.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  if (seam) {
    if (seam.floor) lid(out, [q], y0, true, c);
    if (seam.ceiling) lid(out, [q], y1, false, c);
  } else if (fitted) {
    const pts = q.map(([x, z]) => new THREE.Vector2(x, z)), base = out.nv, tris = THREE.ShapeUtils.triangulateShape(pts, []), n = pts.length;
    out.room(2 * n, 6 * tris.length);
    for (const y of [y0, y1]) for (const { x, y: z } of pts) out.v.set([x, y, z, 0, 0, 0, out.back[0], out.back[1], 1, 1, 1, FIXED, c[0], c[1], c[2], 0], out.nv++ * S);
    for (const [a, b, d] of tris) {
      const up = (pts[b].y - pts[a].y) * (pts[d].x - pts[a].x) - (pts[b].x - pts[a].x) * (pts[d].y - pts[a].y) > 0, [e, f] = up ? [b, d] : [d, b];
      out.i.set([base + a, base + e, base + f, base + n + a, base + n + f, base + n + e], out.ni); out.ni += 6;
    }
  } else if (!around) {
    out.quad([[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]], c);
    out.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], c);
  }
  for (let e = 0; e < n; e++) {
    const a = q[e], b = q[(e + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    if (room && !inRing(room, (a[0] + b[0]) / 2 - N[e][0] * 0.2, (a[1] + b[1]) / 2 - N[e][1] * 0.2)) continue;
    const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    const P = (s: number, y: number): P3 => [a[0] + dx * s, y, a[1] + dz * s];
    const face = (s0: number, s1: number, b0: number, b1: number) => { if (s1 - s0 > 1e-3 && b1 - b0 > 1e-3) out.quad([P(s0, b0), P(s1, b0), P(s1, b1), P(s0, b1)], c); };
    const holes = O.filter((o) => o.n[0] * N[e][0] + o.n[1] * N[e][1] > 0.7 && Math.abs(ahead(o, a[0], a[1])) < 1.2 + reachOut(o)).map((o) => {
      const s = (o.c[0] - a[0]) * dx + (o.c[2] - a[1]) * dz, w = o.hw + 0.1;
      return [Math.max(0, s - w), Math.min(len, s + w), Math.max(y0, o.c[1] - upright(o) - 0.1), Math.min(y1, o.c[1] + upright(o) + 0.1 + (o.lean ? Math.max(0, o.lean[1]) * 1.2 : 0))];
    }).filter((h) => h[1] > h[0] && (!seam || h[3] > h[2]));
    if (seam?.open) for (const [s0, s1] of within(a, b, seam.open, !!seam.shared)) holes.push([s0, s1, y0, y1]);
    const cuts = [...new Set([0, len, ...holes.flatMap((h) => [h[0], h[1]])])].sort((u, v) => u - v);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1], mid = (s0 + s1) / 2;
      let y = y0;
      for (const h of holes.filter((k) => k[0] <= mid && k[1] >= mid).sort((u, v) => u[2] - v[2])) { face(s0, s1, y, h[2]); y = Math.max(y, h[3]); }
      face(s0, s1, y, y1);
    }
  }
}

function encloseOver(out: Out, ring: XZ[], lower: XZ[], y0: number, y: number, y1: number, O: Opening[], c: P3, ceiling = true) {
  const main = edged(ring, BEHIND).q, low = edged(lower, BEHIND).q, under = beyond(low, main), over = beyond(main, low);
  enclose(out, ring, y, y1, O, c, undefined, true, { floor: false, ceiling });
  enclose(out, ring, y0, y, O, c, undefined, true, { floor: true, ceiling: false, open: low });
  enclose(out, lower, y0, y, O, c, undefined, true, { floor: false, ceiling: false, open: main, shared: true });
  const glass = O.filter((o) => Math.abs(o.c[1] - y) < upright(o) + 0.1);
  const free = (x: number, z: number) => glass.some((o) => Math.abs(along(o, x, z)) < o.hw + 0.1 && Math.abs(ahead(o, x, z)) < 1.2 + reachOut(o));
  for (const p of under) { lid(out, p, y0, true, c); lid(out, p, y, false, c, free); }
  for (const p of over) lid(out, p, y, true, c, free);
}

function encloseUnder(out: Out, ring: XZ[], upper: XZ[], y: number, y1: number, O: Opening[], c: P3) {
  const main = edged(ring, BEHIND).q, up = edged(upper, BEHIND).q;
  enclose(out, ring, y, y1, O, c, undefined, true, { floor: false, ceiling: true, open: up });
  enclose(out, upper, y, y1, O, c, undefined, true, { floor: false, ceiling: false, open: main, shared: true });
  for (const p of beyond(up, main)) { lid(out, p, y, true, c); lid(out, p, y1, false, c); }
}

function dataTexture(m: Pixels, srgb: boolean) {
  const t = new THREE.DataTexture(new Uint8Array(m.px.buffer, m.px.byteOffset, m.px.byteLength), m.w, m.h, THREE.RGBAFormat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const day = T.uniform(new THREE.Vector3(1, 1, 1)).setGroup(T.renderGroup);
const gain = T.uniform(new THREE.Vector3(1, 1, 1)).setGroup(T.renderGroup);
const dusk = T.uniform(0).setGroup(T.renderGroup);
const after = T.uniform(0).setGroup(T.renderGroup);
const graphs: N[] = [];
const held = (c: N, top: number) => c.div(T.max(T.max(c.r, T.max(c.g, c.b)).div(top), 1));
const richer = (c: N, k: N) => T.max(T.mix(T.vec3(T.luminance(c)), c, k), 0);
function shellGraph(soft: boolean, night = false): N {
  const id = night ? 2 : +soft;
  if (graphs[id]) return graphs[id];
  const B = T.attribute('peekB', 'vec4'), C = T.attribute('peekC', 'vec4');
  const glowOf = (c: N) => richer(held(c, 2).mul(gain.y), look.z);
  if (soft) { const t = T.materialReference('peekSharp', 'texture').sample(B.xy); return (graphs[1] = T.vec4(glowOf(t.rgb.mul(C.rgb)), T.smoothstep(0.25, 0.8, t.a))); }
  const A = T.attribute('peekA', 'vec4'), D = T.attribute('peekD', 'vec4');
  const tex = T.materialReference('peekColor', 'texture').sample(B.xy).depth(T.int(A.w.add(0.5)));
  const base = tex.rgb.mul(C.rgb);
  const k = T.materialReference('peekGain', 'vec3');
  let lamps = T.materialReference('peekLamps', 'texture').sample(B.zw).level(0).rgb.mul(k.x), own = D.rgb;
  const sky = T.materialReference('peekSky', 'texture').sample(B.zw).level(0).rgb.mul(k.y);
  const fixed = T.step(0.5, C.w);
  let glows = T.step(1.5, C.w);
  if (night) {
    const keep = T.materialReference('peekKeep', 'vec4');
    const more = T.materialReference('peekNight', 'texture').sample(T.mix(D.xy, B.zw, fixed)).level(0).rgb.mul(T.materialReference('peekNightGain', 'float')).toVar();
    const shift = (c: N, add: N) => { const v = T.vec3(c).toVar(); return T.mix(v, T.mix(v, T.vec3(T.luminance(v)), keep.w).mul(keep.rgb).add(add), after); };
    lamps = shift(lamps, more); own = shift(D.rgb, more.mul(T.min(C.w, 1.4).sub(1).div(MODE_SCALE).add(1)));
    glows = glows.mul(T.mix(1, after, T.step(2.5, C.w)));
  }
  const light = T.mix(lamps.add(sky.mul(day)), own.add(day.mul(D.w)), fixed).add(k.z);
  const tone = T.materialReference('peekTone', 'vec4'), lift = T.materialReference('peekLift', 'vec2'), up = gain.x.mul(T.mix(lift.x, lift.y, dusk));
  const raw = richer(base.mul(light), look.y).mul(up).mul(T.mix(T.materialReference('peekDay', 'vec3'), tone.rgb, dusk));
  const seen = raw.mul(T.max(T.luminance(raw).div(up.mul(LAMPS)), 0.02).pow(look.x.mul(T.mix(1, tone.w, dusk)).sub(1)).clamp(0.2, 3));
  const top = T.max(seen.r, T.max(seen.g, seen.b));
  return (graphs[id] = T.vec4(T.mix(seen.div(top.div(gain.z).add(1)), glowOf(base), glows), tex.a));
}
const look = T.uniform(new THREE.Vector3(1, 1, 1)).setGroup(T.renderGroup);

class Shell extends THREE.MeshBasicNodeMaterial {
  peekColor: THREE.Texture; peekLamps: THREE.Texture; peekSky: THREE.Texture; peekGain: THREE.Vector3; peekTone: THREE.Vector4; peekLift: THREE.Vector2; peekDay: THREE.Vector3; peekSharp: THREE.Texture | null = null;
  constructor(color: THREE.Texture, lamps: THREE.Texture, sky: THREE.Texture, k: THREE.Vector3, cut: boolean, grade: PeekLook = {}, sharp: THREE.Texture | null = null) {
    super({ name: 'peek_shell' });
    this.peekColor = color; this.peekLamps = lamps; this.peekSky = sky; this.peekGain = k;
    this.peekTone = new THREE.Vector4(...(grade.tint ?? [1, 1, 1]), grade.contrast ?? 1); this.peekLift = new THREE.Vector2(grade.day ?? 1, grade.night ?? 1); this.peekDay = new THREE.Vector3(...(grade.dayTint ?? [1, 1, 1]));
    this.peekSharp = sharp;
    this.colorNode = shellGraph(!!sharp);
    if (sharp) { this.transparent = true; this.depthWrite = false; this.fog = false; } else if (cut) this.alphaTest = 0.4;
    this.userData.ownLight = true; this.userData.weather = false;
  }
}

function follow(ctx: Ctx) {
  const env = ctx.services.env;
  if (!env) return;
  const d = daylight(env.sunDirection?.y ?? 0.6, skyOf(env.weather), env.daylight?.color).day;
  day.value.set(d[0], d[1], d[2]);
  const n = env.night ?? 0, mix = ([a, b]: number[]) => a + (b - a) * n;
  gain.value.set(mix(ROOM), mix(GLOW), mix(KNEE)); dusk.value = n; after.value = duskOf(env);
  look.value.set(mix(CONTRAST), mix(COLOUR), mix(GLOW_COLOUR));
}
const LAMPS = 0.1, SKY = 0.06, POSTER = 0.12;
const ROOM = [0.25, 1.4], GLOW = [0.6, 1], KNEE = [0.16, 2];
const CONTRAST = [1.3, 1.2], COLOUR = [1.3, 1.2], GLOW_COLOUR = [1.5, 1.25];
const WARM: P3 = [1.22, 0.97, 0.68];

export function warmth(c: ArrayLike<number>): P3 {
  const span = Math.log(WARM[0] / WARM[2]), e = Math.min(1.5, Math.max(0, Math.log((WARM[0] / WARM[2]) * (Math.max(c[2], 1e-4) / Math.max(c[0], 1e-4))) / span)) * 0.8;
  const m = WARM.map((w) => w ** e), k = lum(m);
  return [m[0] / k, m[1] / k, m[2] / k];
}

export interface Faces { v: Float32Array; i: Uint32Array;   both?: number }
export interface Built {
  faces: Faces;
  colors: { data: Uint8Array; side: number; layers: number };
  lamps: Pixels; sky: Pixels | null; srgb: boolean;
  gain: P3;
  cut: boolean;
  warm: P3;
  signs: { faces: Faces; img: Pixels }[];
  night?: Night;
}
const facesOf = (o: Out): Faces => ({ v: o.v.slice(0, o.nv * S), i: o.i.slice(0, o.ni), ...(o.both ? { both: o.both } : {}) });

export async function buildPeekShell(ctx: Ctx, req: PeekRequest): Promise<PeekShell | null> {
  const built = await preparePeekShell(ctx, req);
  return built && assemblePeekShell(ctx, req, built);
}

export async function preparePeekShell(ctx: Ctx, req: PeekRequest): Promise<Built | null> {
  const { entry: e, spec, signal, budget } = req, level = spec.levels.find((l) => l.level === req.level);
  if (!level) return null;
  const { files, sources, levels, split, finer } = plan(e, spec, level, req.large);
  if (!sources.some((q) => q.lightmaps.length)) return null;
  if (!ctx.config.capture) { const away = await buildAway(ctx, req); if (away !== undefined) return away; }
  const pace = ctx.config.capture ? null : new Pace();
  const run = async <R>(s: Steps<R>) => { const r = pace ? await pace.run(s) : atOnce(s); signal.throwIfAborted(); return r; };
  const fine = budget.mb >= 20, edge = fine ? 1024 : 512;

  const models = await Promise.all(sources.map((q) => readModel(ctx, q.path)));
  signal.throwIfAborted();

  const base: P3 = [spec.origin[0] + req.shift[0], spec.origin[1] + req.shift[1], spec.origin[2] + req.shift[2]];
  const O = withFloors(req.windows.map((w) => openingOf({ ...w, at: [w.at[0] - base[0], w.at[1] - base[1], w.at[2] - base[2]] })), spec.levels.map((l) => l.y - spec.origin[1]));
  if (req.large?.deck) withDecks(O);
  const others = new Set<THREE.Object3D>(), bakes = new Map<string, Bake>();
  const verts = new Map<string, Bake>();
  const bakeFor = (l: HeroLightmap) => {
    if (l.vertex) {
      const key = JSON.stringify([l.content, l.scale, l.daylight, l.night]);
      let v = verts.get(key);
      if (!v) verts.set(key, (v = { l, chan: '', tile: WHOLE, use: unused() }));
      return v;
    }
    const key = `${l.map}|${l.scale}|${l.daylight?.map}|${l.daylight?.scale}|${l.texcoord}|${l.colorSpace}${l.night ? `|${l.night.map}|${l.night.scale}` : ''}`;
    let b = bakes.get(key);
    if (!b) bakes.set(key, (b = { l, chan: (l.texcoord ?? 1) ? `uv${l.texcoord ?? 1}` : 'uv', tile: WHOLE, use: unused() }));
    return b;
  };
  const roots = sources.map((q, i) => {
    const root = rootOf(q, models[i].g.scene, spec);
    root.updateMatrixWorld(true);
    for (const l of spec.levels) { const n = levels.has(l.level) ? undefined : find(root, l.node); if (n) others.add(n); }
    return { root, model: models[i], id: q.id ? `${e.id}/${q.id}` : e.id, bake: bind(root, q.lightmaps.map((l) => ({ l, b: bakeFor(l) }))) };
  });
  const live = [...bakes.values(), ...verts.values()].some((b) => b.l.content === 'lamps'), copied = live ? copyLight(e) : null;

  const looks = new Map<string, Look | null>(), pieces: Piece[] = [];
  const lookOf = (m: THREE.MeshStandardMaterial, src: Model, id: string, own: boolean): Look | null => {
    const key = `${id}|${m.uuid}`;
    if (looks.has(key)) return looks.get(key)!;
    let look: Look | null = null;
    const clear = m.transparent || (m as THREE.MeshPhysicalMaterial).transmission > 0;
    const glows = m.name.startsWith('emissive_') || (!m.isMeshStandardMaterial && !!(m as THREE.Material as THREE.MeshBasicMaterial).isMeshBasicMaterial);
    const hung = own && (HUNG.test(m.name) || (/vinyl/i.test(m.name) && m.alphaTest > 0));
    const soft = own && clear && glows && m.opacity > 0.5 && !!(m.emissive ? m.emissiveMap : m.map);
    if (soft || (!clear && m.color && !/^glass(?!.*ware)/i.test(m.name))) {
      const use = own ? spec.materials.get(m.name) : undefined, lib = use && ctx.assets.get(use.asset);
      const libFile = lib && ((lib.lods ?? []).filter((l) => l.maps?.basecolor).sort((a, b) => (a.resolution ?? 0) - (b.resolution ?? 0)).find((l) => (l.resolution ?? 0) >= 256)?.maps ?? lib.maps)?.basecolor;
      const common = { two: m.side === THREE.DoubleSide, cut: m.alphaTest > 0 || soft, hung, soft: soft || (hung && glows && m.alphaTest > 0 && !!(m.emissive ? m.emissiveMap : m.map)), layer: 0, rep: [1, 1] as [number, number] };
      const from = (t: THREE.Texture | null) => (t && t.userData.image !== undefined ? { key: `${id}#${t.userData.image}`, load: () => src.image(t) } : { key: null, load: null });
      if (glows) {
        const c = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity) : m.color;
        look = { ...common, ...from(m.emissive ? m.emissiveMap : m.map), tint: [c.r, c.g, c.b], mode: GLOWS };
      } else if (lib && libFile) {
        const c = new THREE.Color(use!.color ?? '#ffffff'), [w, h] = use!.tile ?? lib.scale?.tile_size_m ?? [1, 1];
        look = { ...common, key: libFile, load: () => bytes(ctx, libFile), tint: [c.r, c.g, c.b], mode: MAPPED, rep: [1 / w, 1 / h] };
      } else {
        const k = m.metalnessMap ? 0.95 : 1 - 0.5 * (m.metalness ?? 0), r = m.map?.repeat;
        look = { ...common, ...from(m.map), tint: [m.color.r * k, m.color.g * k, m.color.b * k], mode: MAPPED, rep: r ? [r.x, r.y] : [1, 1] };
      }
    }
    if (look?.key && own && !look.soft && look.key.startsWith(`${id}#`) && look.rep[0] === 1 && look.rep[1] === 1 && (hung || PICTURE.test(m.name))) look.picture = true;
    if (look && own && look.mode === GLOWS && m.emissive && spec.afterDark?.glow.has(m.name)) look.late = [m.color.r, m.color.g, m.color.b];
    if (look?.cut && req.large?.lean === true) look.leafy = leafy(m.name);
    looks.set(key, look);
    return look;
  };
  const levelAt = new Map<THREE.Object3D, number>(), groups = sources.map(() => new Map<string, Piece[]>()), named = sources.map(() => new Map<string, Look>());
  const levelOf = (o: THREE.Object3D | null) => { for (; o; o = o.parent) { const l = levelAt.get(o); if (l !== undefined) return l; } return -1; };
  const bakeIds = new Map<Use, number>();
  const groupOf = (o: THREE.Object3D, name: string, bake: Bake | undefined) => {
    if (bake && !bakeIds.has(bake.use)) bakeIds.set(bake.use, bakeIds.size);
    return `${levelOf(o)}|${bake ? bakeIds.get(bake.use) : ''}|${name}`;
  };
  const add = (src: Model, id: string, own: boolean, place: THREE.Matrix4[], root: THREE.Object3D = src.g.scene, bakeOf?: (o: THREE.Object3D) => Bake | undefined, sort?: { of: Map<string, Piece[]>; named?: Map<string, Look>; swap?: (m: THREE.MeshStandardMaterial) => Look | null | undefined }) => {
    const I = new THREE.Matrix4();
    root.traverse((o) => {
      const m = o as THREE.InstancedMesh, g = m.geometry;
      if (!m.isMesh || !g?.attributes.position || Array.isArray(m.material)) return;
      if (under(m, (q) => others.has(q) || /^shadow_proxy/i.test(q.name))) return;
      const mat = m.material as THREE.MeshStandardMaterial, look = sort?.swap ? sort.swap(mat) : lookOf(mat, src, id, own);
      if (!look) return;
      if (sort?.named && !m.isInstancedMesh && !sort.named.has(mat.name)) sort.named.set(mat.name, look);
      if (!g.boundingSphere) g.computeBoundingSphere();
      const takes = own && look.mode === MAPPED, each = takes && copied?.(m, 0) ? copied : null, found = takes && !each ? bakeOf?.(m) : undefined;
      const vert = found?.l.vertex ? vertexBake(found.l, g) : null, bake = !vert && found && !found.l.vertex && g.attributes[found.chan] ? found : undefined, lit = bake?.chan ?? null;
      for (const W of place) for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
        const M = W.clone().multiply(m.matrixWorld);
        if (m.isInstancedMesh) { m.getMatrixAt(i, I); M.multiply(I); }
        if (g.boundingSphere!.radius * 2 * M.getMaxScaleOnAxis() < TINY) continue;
        const p: Piece = { g, M, look, lm: lit, tile: bake?.tile, use: bake?.use, own: each?.(m, i), ...(vert && { vert }) };
        if (!sort?.swap) pieces.push(p);
        if (sort && !m.isInstancedMesh && mat.name && !look.soft && (!look.cut || look.hung)) {
          const k = groupOf(m, mat.name, bake), l = sort.of.get(k);
          if (l) l.push(p); else sort.of.set(k, [p]);
        }
      }
    });
  };
  const mark = (root: THREE.Object3D) => { for (const l of spec.levels) { const n = find(root, l.node); if (n) levelAt.set(n, l.level); } };
  roots.forEach((q, i) => {
    const mends = !!finer?.[sources[i].id] && /\.gltf$/i.test(finer[sources[i].id].path);
    if (mends) mark(q.root);
    add(q.model, q.id, true, [new THREE.Matrix4()], q.root, q.bake, mends ? { of: groups[i], named: named[i] } : undefined);
  });

  const by = new Map<string, THREE.Matrix4[]>();
  for (const f of spec.furniture) {
    const a = f.level === req.level ? ctx.assets.get(f.asset) : undefined, s = a?.scale?.size_m;
    if (!a || (s && Math.max(...s) * f.scale < 0.5)) continue;
    const M = new THREE.Matrix4().makeRotationY(f.yaw).scale(new THREE.Vector3(f.scale, f.scale, f.scale)).setPosition(f.at[0] - spec.origin[0], f.y - spec.origin[1], f.at[1] - spec.origin[2]);
    by.set(a.id, [...(by.get(a.id) ?? []), M]);
  }
  const got = await Promise.all([...by].map(async ([id, at]) => {
    const a = ctx.assets.get(id)!;
    try { const f = await readModel(ctx, coarsest(a)?.path ?? a.path); f.g.scene.updateMatrixWorld(true); return { f, id, at }; } catch { return null;   }
  }));
  for (const q of got) if (q) add(q.f, q.id, false, q.at);
  signal.throwIfAborted();

  const both = budget.draws - 2 > new Set(pieces.filter((p) => p.look.soft).map((p) => p.look.key)).size, lean = req.large?.lean === true ? { lean: true, both } : {};
  const tris = (p: Piece) => ((p.ix?.length ?? (p.g.index ?? p.g.attributes.position).count) / 3) * (p.look.two && !p.once ? 2 : 1);
  const total = pieces.reduce((s, p) => s + tris(p), 0), used = new Set(pieces.map((p) => p.use).filter(Boolean));
  const large = split || used.size > 1 || !!req.large || total > budget.triangles;
  const floor = level.y - spec.origin[1];
  const mendFrom = async (finer: Record<string, Source>) => {
    const names = new Map(spec.levels.map((l) => [l.node, l.level])), none = (): Wear => ({ n: 0, bent: 0, torn: 0, broken: 0 });
    const wearOf = (l: Piece[]) => l.reduce((w, p) => (p.look.cut ? w : wear(p.g, w)), none());
    let near: Near | null = null;
    const most = Math.min(REACH, req.large?.far ?? REACH);
    for (let i = 0; i < sources.length; i++) {
      const top = finer[sources[i].id], mine = groups[i];
      if (!top || !mine.size) continue;
      const worn = new Map<string, Wear>();
      let all = none();
      for (const [k, l] of mine) { const w = wearOf(l); worn.set(k, w); all = addWear(all, w); }
      if (!suspect(all)) continue;
      const json = JSON.parse(new TextDecoder().decode(await bytes(ctx, top.path)));
      const was = census(roots[i].model.g.parser.json, names, levels), is = census(json, names, levels);
      const fewer = (l: number, m: string) => { const k = `${l}|${m}`, a = is.get(k) ?? 0, b = was.get(k) ?? 0; return a > b && named[i].has(m); };
      if (![...is.keys()].some((k) => { const at = k.indexOf('|'); return fewer(Number(k.slice(0, at)), k.slice(at + 1)); })) continue;
      census(json, names, levels, fewer);
      const model = await readModel(ctx, top.path, json);
      signal.throwIfAborted();
      const root = rootOf(top, model.g.scene, spec);
      root.updateMatrixWorld(true); mark(root);
      for (const l of spec.levels) { const n = levels.has(l.level) ? undefined : find(root, l.node); if (n) others.add(n); }
      const mixed = new Set<string>(), foreign: Bake = { l: { nodes: [] }, chan: '', tile: WHOLE, use: unused() };
      const bake = bind(root, top.lightmaps.map((l) => ({ l, b: l.map || l.vertex ? bakeFor(l) : foreign })));
      const swap = (m: THREE.MeshStandardMaterial) => {
        const look = named[i].get(m.name);
        if (!look) return null;
        if (look.key?.startsWith(`${roots[i].id}#`)) {
          const t = look.mode === GLOWS && m.emissive ? m.emissiveMap : m.map, c = Number(look.key.slice(look.key.lastIndexOf('#') + 1)), probe = new THREE.Texture();
          probe.userData.image = c;
          const a = t && model.file(t);
          if (!a || a !== roots[i].model.file(probe)) return null;
        }
        return look;
      };
      const theirs = new Map<string, Piece[]>();
      add(model, roots[i].id, true, [new THREE.Matrix4()], root, (o) => {
        const b = bake(o);
        if (b !== foreign) return b;
        mixed.add(`${levelOf(o)}|${((o as THREE.Mesh).material as THREE.Material).name}`);
        return undefined;
      }, { of: theirs, swap });
      const kind = (k: string) => k.replace(/\|[^|]*\|/, '|'), size = (k: string) => (mine.get(k) ?? []).reduce((n, p) => n + tris(p), 0), full = (l: Piece[]) => l.reduce((n, p) => n + tris(p), 0);
      const read = new Set([...theirs.keys()].map(kind));
      for (const k of new Set([...theirs.keys(), ...mine.keys()])) if (read.has(kind(k)) && full(theirs.get(k) ?? []) < size(k)) mixed.add(kind(k));
      const pairs = [...theirs].filter(([k, l]) => mine.has(k) && !mixed.has(kind(k)) && full(l) > size(k));
      if (!damaged(pairs.map(([k, l]): [Wear, Wear] => [worn.get(k)!, wearOf(l)]))) continue;
      await thinnerReady();
      near ??= new Near(O, most);
      const changes: (() => void)[] = [];
      let added = 0;
      for (const [k, l] of pairs.sort((a, b) => full(a[1]) - size(a[0]) - (full(b[1]) - size(b[0])))) {
        if (added > MOST_ADDED) break;
        const old = mine.get(k)!, r = await run(mend(old, l, near, most, old[0].look.hung));
        if (!r) continue;
        added += r.added;
        changes.push(() => {
          old.forEach((p, j) => { p.ix = r.coarse[j]; });
          l.forEach((p, j) => { if (r.fine[j].length) pieces.push({ ...p, ix: r.fine[j], mended: r.ratio }); });
        });
      }
      for (const c of changes) c();
    }
  };
  let mended = false;
  if (large) {
    const geo = ctx.geo, ground = O.map((o) => { const h = geo ? geo.height(o.c[0] + o.n[0] * 3 + base[0], o.c[2] + o.n[1] * 3 + base[2]) - base[1] : Math.min(floor, 0); return Number.isFinite(h) ? Math.min(h, floor + 1) : floor; });
    const spare = Math.min(3000, 600 + 12 * O.length + 4 * (level.floor.outline?.[0].length ?? 4));
    if (finer && O.length) {
      try { await mendFrom(finer); } catch (err) { if (signal.aborted) throw err; lapses.n++; console.warn(`[interiors] ${e.id}: kept the coarse model`, err); }
      signal.throwIfAborted();
      let n = 0;
      for (const p of pieces) if (!p.ix || p.ix.length) pieces[n++] = p;
      pieces.length = n;
      mended = pieces.some((p) => p.mended);
    }
    if (!(await thinAway(pieces, O, budget.triangles - spare, { ground, clear: true, far: req.large?.far, ...lean, ...(mended ? { both } : {}) }, run, signal))) return null;
    const sharp = [...new Set(pieces.filter((p) => p.look.soft).map((p) => p.look.key))].slice(0, Math.max(0, budget.draws - 2));
    for (const l of looks.values()) {
      if (!l) continue;
      if (l.soft && !sharp.includes(l.key)) l.soft = false;
      if (l.mode === GLOWS && !l.soft) l.tint = l.hung || l.key ? l.tint.map((v) => v * (req.large?.glow ?? 1)) as P3 : tameGlow(l.tint, req.large?.glow ?? 1);
    }
    pieces.splice(0, pieces.length, ...pieces.filter((p) => p.ix?.length));
  }
  const shown = [...bakes.values()].filter((b) => pieces.some((p) => p.use === b.use));
  const vlit = pieces.flatMap((p) => (p.vert ? [p.vert] : []));
  if (!shown.length && !vlit.length) return null;
  let room = large ? share(budget.mb - new Set(pieces.filter((p) => p.look.soft).map((p) => p.look.key)).size * (fine ? 1.4 : 0.35), verticesOf(pieces), pieces.reduce((s, p) => s + tris(p), 0), new Set(pieces.filter((p) => !p.look.soft).map((p) => p.look.key).filter(Boolean)).size, fine ? 256 : 128) : null;
  const side = room?.side ?? (fine ? 256 : 128);

  const framed = room && mended ? pieces.filter((p) => p.look.picture && !p.look.soft && p.ix?.length) : [];
  const found = framed.length ? patches(framed.map((p) => ({ p, key: p.look.key! })), O).slice(0, 160) : [];
  const originals = new Map<string, { b: ArrayBuffer; size: [number, number]; cut: boolean }>();
  if (found.length) {
    const keys = [...new Set(found.map((s) => s.key))].slice(0, 12);
    await Promise.all(keys.map(async (k) => {
      const of = framed.filter((p) => p.look.key === k);
      try { const b = await of[0].look.load!(), size = b && imageSize(new Uint8Array(b, 0, Math.min(b.byteLength, 65536))); if (b && size) originals.set(k, { b, size, cut: of.some((p) => p.look.cut) }); } catch {   }
    }));
    signal.throwIfAborted();
  }
  const perLayer = (side * side * 16) / 3 / 1048576, packed = room && originals.size ? packPatches(found, side, Math.min(12, Math.floor((budget.mb * 0.05) / perLayer)), (k) => originals.get(k)?.size) : { done: [], layers: 0 };
  if (room && packed.layers) room = { ...room, texels: Math.max(0, room.texels - (packed.layers * perLayer * 1048576) / 5.5) };

  const weight = new Map<string, { w: number; load: () => Promise<ArrayBuffer> | null; layer: number; cut: boolean }>();
  for (const p of pieces) if (p.look.key && !p.look.soft) {
    const w = weight.get(p.look.key) ?? { w: 0, load: p.look.load!, layer: 0, cut: false };
    w.cut ||= p.look.cut;
    w.w += tris(p) + p.g.boundingSphere!.radius * 200 + (p.look.hung ? 1e6 : 0); weight.set(p.look.key, w);
  }
  for (const [k, o] of originals) { const w = weight.get(k); if (w) w.load = async () => o.b; }
  const chosen = [...weight.values()].sort((a, b) => b.w - a.w);
  const per = side * side * 4, layers = Math.min(chosen.length, room?.layers ?? 64) + 1;
  const data = new Uint8Array(per * (layers + packed.layers)).fill(255, 0, per);
  const means = new Float32Array(layers).fill(1);
  const ready = new Set<string>(), cutting = (async () => {
    const keys = [...new Set(packed.done.map((s) => s.key))];
    let at = 0;
    await Promise.all([0, 1, 2].map(async () => {
      while (at < keys.length && !signal.aborted) {
        const k = keys[at++], src = originals.get(k)!, mine = packed.done.filter((s) => s.key === k);
        try {
          const img = await decode(src.b, edgeFor(mine));
          for (const s of mine) cut(data, (layers + s.layer) * per, side, s, img, src.cut);
          ready.add(k);
        } catch {   }
      }
    }));
  })();
  let next = 0;
  await Promise.all(Array.from({ length: pace ? 3 : 16 }, async () => {
    while (next < layers - 1 && !signal.aborted) {
      const i = ++next, c = chosen[i - 1];
      try {
        const b = await c.load();
        if (!b) continue;
        const img = await decode(b, side, true);
        let sum = 0;
        for (let j = 0; j < per; j += 4) {
          if (!c.cut) img.px[j + 3] = 255;
          if (j % 64 === 0) sum += LIN[img.px[j]] * 0.2126 + LIN[img.px[j + 1]] * 0.7152 + LIN[img.px[j + 2]] * 0.0722;
        }
        means[i] = sum / (per / 64);
        data.set(img.px, i * per); c.layer = i;
      } catch {   }
    }
  }));
  signal.throwIfAborted();
  for (const l of looks.values()) if (l?.key) l.layer = weight.get(l.key)?.layer ?? 0;
  if (packed.layers) {
    const crops = new Map<Piece, Map<number, Crop>>();
    await cutting;
    signal.throwIfAborted();
    for (const s of packed.done) {
      if (!ready.has(s.key)) continue;
      const c = cropOf(s, side, layers);
      for (const f of s.faces) { const p = framed[f.p]; let m = crops.get(p); if (!m) crops.set(p, (m = new Map())); m.set(f.t, c); }
    }
    for (const p of framed) {
      const m = crops.get(p);
      if (!m) continue;
      const by = new Map<Crop | null, number[]>(), ix = p.ix!;
      for (let t = 0; t < ix.length / 3; t++) { const c = m.get(t) ?? null; let l = by.get(c); if (!l) by.set(c, (l = [])); l.push(ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]); }
      for (const [c, l] of by) if (c) pieces.push({ ...p, ix: Uint32Array.from(l), crop: c });
      p.ix = Uint32Array.from(by.get(null) ?? []);
    }
  }

  if (large) {
    const rest = chosen.slice(layers - 1, layers + 95), avg = new Map<object, P3>();
    let at = 0;
    await Promise.all(Array.from({ length: pace ? 3 : 16 }, async () => {
      while (at < rest.length && !signal.aborted) {
        const c = rest[at++];
        try {
          const b = await c.load();
          if (!b) continue;
          const { px } = await decode(b, 8, true), m: P3 = [0, 0, 0];
          for (let j = 0; j < px.length; j += 4) for (let q = 0; q < 3; q++) m[q] += LIN[px[j + q]] / (px.length / 4);
          avg.set(c, m);
        } catch {   }
      }
    }));
    signal.throwIfAborted();
    for (const l of looks.values()) { const m = l?.key && !l.layer ? avg.get(weight.get(l.key)!) : undefined; if (m) l!.tint = [l!.tint[0] * m[0], l!.tint[1] * m[1], l!.tint[2] * m[2]]; }
  }

  const RAW = Float32Array.from({ length: 256 }, (_, i) => i / 255), luts = shown.map((b) => (b.l.colorSpace === 'linear' ? RAW : LIN)), lm = shown[0]?.l ?? vlit[0].l;
  const ks = shown.map((b) => b.l.scale ?? 1), ds = shown.map((b) => (b.l.daylight?.map && files[b.l.daylight.map] ? b.l.daylight.scale ?? b.l.scale ?? 1 : 0));
  const read = (k: string | undefined, size: number) => (k && files[k] ? bytes(ctx, files[k]).then((b) => decode(b, size)) : Promise.resolve(null));
  const top = shown.length ? Math.max(...ks) || 1 : 1, topD = shown.length ? Math.max(...ds) || top : top, kl = top * spec.exposure * spec.layers.lamps, kd = (shown.length ? Math.max(...ds) || top : top) * spec.exposure * spec.layers.day, fill = Math.min(0.01, (spec.environment ?? 0.35) * 0.08);
  const srgb = large || lm.colorSpace !== 'linear', lut = srgb ? LIN : RAW;
  let lamps: Pixels, sky: Pixels | null;
  const b = level.box;
  const field = new Field(b.x0 - spec.origin[0], b.z0 - spec.origin[2], b.x1 - spec.origin[0], b.z1 - spec.origin[2]);
  const ns = shown.map((q) => nightScale(q.l, files)), vn = vlit.reduce((m, v) => Math.max(m, vertexNight(v)), 0), dark = spec.afterDark && (ns.some(Boolean) || vn > 0) && spec.exposure * spec.layers.lamps > 0 ? spec.afterDark : null;
  const topN = Math.max(vn, ...ns) || 1, order = shown.map((_, i) => i).filter((i) => dark && ns[i] > 0);
  let night = null as NightMap | null;
  const lay = (uses: Use[], texels: number) => {
    const M = new NightMap(uses, texels, field.nx, field.nz), none = [...M.none, 0, 0], at = new Map(order.map((i, j) => [shown[i].use, M.tile(j)]));
    for (const p of pieces) if (p.use) p.late = at.get(p.use) ?? none;
    return M;
  };
  const slotOf = (M: NightMap | null, i: number) => (M && ns[i] ? M.slots[order.indexOf(i)] : null);
  const readNight = (M: NightMap | null, i: number) => { const s = slotOf(M, i); return s ? read(shown[i].l.night!.map, decodeEdge(s)).catch(() => null) : null; };
  const putNight = async (M: NightMap | null, i: number, n: Pixels | null) => { const s = slotOf(M, i); if (M && s && n) { await run(place(M.map, s, n, luts[i], ns[i] / topN)); night = M; } };
  if (!shown.length) {
    lamps = blank(1, 1); sky = null;
    if (dark) night = lay([], 1);
  } else if (room) {
    await run(measureUse(pieces));
    let texels = room.texels, M: NightMap | null = null;
    if (dark) {
      const area = (l: number[]) => l.reduce((s, i) => s + Math.max(1, shown[i].use.area), 0), part = nightShare(area(order) / area(shown.map((_, i) => i)));
      M = lay(order.map((i) => shown[i].use), texels * part * 1.25);
      texels *= 1 - part;
    }
    const { W, H, slots } = layout(shown.map((q) => q.use), texels);
    const L = (lamps = blank(W, H)), D = (sky = ds.some(Boolean) ? blank(W / 2, H / 2) : null);
    shown.forEach((b, i) => { b.tile = tileOf(slots[i], W, H); });
    const tiles = new Map(shown.map((b) => [b.use, b.tile]));
    for (const p of pieces) if (p.use) p.tile = tiles.get(p.use);
    let at = 0;
    await Promise.all([0, 1, 2].map(async () => {
      while (at < shown.length && !signal.aborted) {
        const i = at++, { l } = shown[i], px = decodeEdge(slots[i]);
        const [a, d, n] = await Promise.all([read(l.map, px), D && ds[i] ? read(l.daylight?.map, Math.ceil(px / 2)) : null, readNight(M, i)]);
        await run(place(L, slots[i], a!, luts[i], ks[i] / top));
        if (D && d) await run(place(D, slots[i], d, luts[i], ds[i] / topD, 0.5));
        await putNight(M, i, n);
      }
    }));
    if (dark && vn > 0) night ??= M;
    signal.throwIfAborted();
  } else {
    const M = dark ? lay([{ u0: 0, v0: 0, u1: 1, v1: 1, area: 1 }], (edge / 2) ** 2) : null;
    const [a, d, n] = await Promise.all([read(lm.map, edge), read(lm.daylight?.map, edge / 2), readNight(M, 0)]);
    signal.throwIfAborted();
    lamps = a!; sky = d;
    await putNight(M, 0, n);
  }
  const eve = night, kn = topN * spec.exposure * spec.layers.lamps, samples = new NightSamples();
  const [gl, gd] = await run(measure(pieces, field, lamps, sky, lut, kl, kd, floor, (l) => Math.max(0.04, means[l.layer] * lum(l.tint)), eve ? { map: eve, k: kn, s: samples } : undefined, vlit.length ? { lamps: spec.exposure * spec.layers.lamps, sky: spec.exposure * spec.layers.day, lit: vlit.some((v) => vertexSky(v) > 0), alone: !shown.length } : undefined));
  const lit = !!sky || vlit.some((v) => vertexSky(v) > 0);
  for (const p of pieces) {
    if (p.own) p.own = p.own.map((v, j) => v * (j < 3 ? gl * spec.exposure * spec.layers.lamps : lit ? gd * spec.exposure * spec.layers.day : 0));
    if (p.vert) p.vlit = { bake: p.vert, lamps: gl * spec.exposure * spec.layers.lamps, sky: gd * spec.exposure * spec.layers.day };
  }
  const out = new Out();
  let afterDark: Night | undefined, warm = warmth(field.mean);
  if (dark && eve) {
    const k = settle(samples, dark), { d, mean } = await run(spread(samples, field.nx * field.nz));
    eve.fill(d, mean.map((v) => v * 0.2)); out.back = eve.back;
    warm = warmth(dimmed(dark, field.mean, 1).map((v, j) => v + mean[j] * kn * gl));
    afterDark = { map: eve.map, gain: kn * gl * k, keep: [dark.keep[0] * k, dark.keep[1] * k, dark.keep[2] * k], tinted: dark.tinted };
  }
  const solid = pieces.filter((p) => !p.look.soft);
  if (solid.some((p) => p.once)) {
    await run(gather(solid.filter((p) => p.once), O, out, field, eve));
    out.both = out.ni;
    await run(gather(solid.filter((p) => !p.once), O, out, field, eve));
  } else await run(gather(solid, O, out, field, eve));
  if (!out.ni) return null;

  let lo = floor, hi = floor + level.h;
  for (let i = 1; i < out.nv * S; i += S) { lo = Math.min(lo, out.v[i]); hi = Math.max(hi, out.v[i]); }
  const ring = (level.floor.outline ?? rPoly(b))[0].map(([x, z]): XZ => [x - spec.origin[0], z - spec.origin[2]]);
  const back = (j: number) => field.mean[j] * BACK;
  const below = req.large?.below, lower = below === undefined ? undefined : spec.levels.filter((l) => levels.has(l.level) && l.y < level.y).sort((p, q) => q.y - p.y)[0];
  const lowerRing = lower && (lower.floor.outline ?? rPoly(lower.box))[0].map(([x, z]): XZ => [x - spec.origin[0], z - spec.origin[2]]);
  const seam = below !== undefined && lowerRing && below > lo && below < hi ? below : null;
  const above = req.large?.above, upper = above && above.y > (seam ?? lo) && above.y < hi ? above.y : null, walls: P3 = [back(0), back(1), back(2)];
  if (seam !== null) encloseOver(out, ring, lowerRing!, lo - 0.1, seam, upper ?? hi + 0.1, O, walls, upper === null);
  else if (upper !== null) enclose(out, ring, lo - 0.1, upper, O, walls, undefined, true, { floor: true, ceiling: false });
  else enclose(out, ring, lo - 0.1, hi + 0.1, O, walls, undefined, large);
  if (upper !== null) encloseUnder(out, ring, above!.outline, upper, hi + 0.1, O, walls);
  const farDay = lum(field.mean) * ((req.large?.farDay ?? BACK) - BACK);
  if (large) for (const o of O) {
    if (O.some((q) => q !== o && q.n[0] * o.n[0] + q.n[1] * o.n[1] > 0.7 && front(o, q.c[0], q.c[1], q.c[2]) < -0.05 && front(o, q.c[0], q.c[1], q.c[2]) > -3 && Math.abs(along(o, q.c[0], q.c[2])) < o.hw + q.hw && Math.abs(rise(o, q.c[0], q.c[1], q.c[2])) < o.hh + q.hh)) continue;
    const at = (u: number, v: number): P3 => pointOf(o, u, v), w = o.hw + 0.15, h = o.hh + 0.15;
    out.quad([at(-w, -h), at(w, -h), at(w, h), at(-w, h)], [back(0), back(1), back(2)], farDay);
  }
  const keep = (req.keepOut ?? []).map((q) => ({ min: q.min.map((x, k) => x - base[k]) as P3, max: q.max.map((x, k) => x - base[k]) as P3, open: q.open === true }));
  if (keep.length) {
    await run(carve(out, keep));
    const wall = (r: XZ[], y0: number, y1: number) => {
      const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
      for (const q of keep) {
        const x0 = Math.max(q.min[0], Math.min(...xs)), x1 = Math.min(q.max[0], Math.max(...xs)), z0 = Math.max(q.min[2], Math.min(...zs)), z1 = Math.min(q.max[2], Math.max(...zs));
        if (!q.open && x1 > x0 && z1 > z0) enclose(out, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y0, y1, O, [back(0), back(1), back(2)], r);
      }
    };
    wall(ring, lo - 0.1, hi + 0.1);
    if (seam !== null) for (const p of beyond(lowerRing!, ring)) wall(p[0], lo - 0.1, seam);
  }

  const signs: Built['signs'] = [];
  for (const key of [...new Set(pieces.filter((p) => p.look.soft).map((p) => p.look.key!))].slice(0, Math.max(0, budget.draws - 1))) {
    const of = pieces.filter((p) => p.look.soft && p.look.key === key), o = new Out();
    await run(gather(of, O, o, field));
    if (keep.length && o.ni) await run(carve(o, keep));
    if (!o.ni) continue;
    try { const b = await of[0].look.load!(); if (b) signs.push({ faces: facesOf(o), img: await decode(b, large ? edge / 2 : edge) }); } catch {   }
    signal.throwIfAborted();
  }

  return { faces: facesOf(out), colors: { data, side, layers: layers + packed.layers }, lamps, sky, srgb, gain: [kl * gl, sky ? kd * gd : 0, fill], cut: pieces.some((p) => p.look.cut && !p.look.soft), warm, signs, ...(afterDark ? { night: afterDark } : {}) };
}

export function assemblePeekShell(ctx: Ctx, req: PeekRequest, built: Built): PeekShell {
  const { entry: e, spec } = req, { faces, lamps, sky, srgb, signs } = built, { data, side, layers } = built.colors;
  const colors = new THREE.DataArrayTexture(data, side, side, layers);
  colors.colorSpace = THREE.SRGBColorSpace; colors.wrapS = colors.wrapT = THREE.RepeatWrapping;
  colors.magFilter = THREE.LinearFilter; colors.minFilter = THREE.LinearMipmapLinearFilter; colors.generateMipmaps = true; colors.anisotropy = 4; colors.needsUpdate = true;
  const tl = dataTexture(lamps, srgb), ts = dataTexture(sky ?? { w: 1, h: 1, px: new Uint8ClampedArray(4) }, srgb), k = new THREE.Vector3(...built.gain);
  const group = new THREE.Group(), made: { dispose(): void }[] = [colors, tl, ts];
  group.name = `peek:${e.id}`; group.position.set(spec.origin[0] + req.shift[0], spec.origin[1] + req.shift[1], spec.origin[2] + req.shift[2]); group.updateMatrix(); group.matrixAutoUpdate = false;
  let size = (data.byteLength * 4) / 3 + lamps.px.byteLength + (sky?.px.byteLength ?? 0);
  const mesh = (o: Faces, mat: Shell) => {
    const geo = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(o.v, S);
    geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
    ['peekA', 'peekB', 'peekC', 'peekD'].forEach((n, j) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, j * 4)));
    geo.setIndex(new THREE.BufferAttribute(o.v.length / S < 65536 ? Uint16Array.from(o.i) : o.i, 1));
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.name = group.name; m.matrixAutoUpdate = false; m.raycast = () => {};
    group.add(m); made.push(geo, mat);
    size += ib.array.byteLength + geo.index!.array.byteLength;
    return m;
  };
  const eve = built.night, tn = eve && dataTexture(eve.map, true);
  if (eve && tn) { made.push(tn); size += eve.map.px.byteLength; }
  const shell = () => {
    const m = new Shell(colors, tl, ts, k, built.cut, { ...req.look, tint: req.look?.tint ?? built.warm });
    if (eve && tn) { Object.assign(m, { peekNight: tn, peekNightGain: eve.gain, peekKeep: new THREE.Vector4(...eve.keep, eve.tinted ? 1 : 0) }); m.colorNode = shellGraph(false, true); }
    return m;
  };
  if (faces.both) {
    mesh(partOf(faces.v, faces.i, faces.both, faces.i.length, S), shell());
    const back = shell();
    back.side = THREE.DoubleSide;
    mesh(partOf(faces.v, faces.i, 0, faces.both, S), back);
  } else mesh(faces, shell());
  let tris3 = faces.i.length;
  for (const s of signs) {
    const t = dataTexture(s.img, true);
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
    made.push(t); size += (s.img.px.byteLength * 4) / 3; tris3 += s.faces.i.length;
    mesh(s.faces, new Shell(colors, tl, ts, k, false, req.look, t)).renderOrder = -1;
  }
  made.push(ownPixels(ctx.renderer, group));
  boostShell(group, req.windows, dusk);
  follow(ctx);
  return {
    object: group, triangles: tris3 / 3, draws: group.children.length, mb: size / 1048576,
    update: () => follow(ctx),
    dispose: () => { group.removeFromParent(); for (const m of made) { m.dispose(); empty(m); } },
  };
}
