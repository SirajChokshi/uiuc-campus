import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { Atlas } from '../atlas.ts';
import { building, type BuildOpts } from '../build.ts';
import type { Weave } from '../character.ts';
import { CUSTOM, type Item } from '../furnish.ts';
import { fixKey, fixture } from '../gen/brands-fixtures.ts';
import { Grid, type Rect } from '../geom.ts';
import type { Steps } from '../hero-pace.ts';
import { isVehicle } from '../indoor-cars.ts';
import type { Library } from '../library.ts';
import { LIGHT_RANGE } from '../lightmap.ts';
import { Mesher, type Buf, type Mat, type UV } from '../mesher.ts';
import { model } from '../models.ts';
import { lightTexture, pattern, Surfaces } from '../surfaces.ts';
import { dyeBuilt, dyeKey } from '../fix/eateries-dye.ts';
import { plainly } from '../v2/finishfix-wood.ts';
import { GLASS_MAT, GLOW_MAT } from '../v2/stock-atlas.ts';
import { goodsSheet, isGoods } from '../v2/stock-material.ts';
import { drawHeld, finerIn } from '../v2/tpl-shops-held.ts';
import { EDGE, pixelsOf, readPicture } from '../ewperf/instack-models.ts';
import { expectGoods, goodsAhead, sheetOf, shrunk } from '../ewperf/instack-goods.ts';
import { portalGraph } from './portal.ts';
import { alongOf, beside, blocks, depthOf, keeps, builtRooms, lifter, linings, plugs, pointOf, reach, seenRooms, type Fitted } from './fit.ts';

type N = any;
const T: N = TSL;
type C3 = [number, number, number];

const LAYERS = 64;
const MOST_FURNITURE = 24000, MOST_PIECE = 6000, MOST_MADE = 16000;
const worth = (F: Fitted[], it: Item) => reach(F, it.x, it.z) / (0.5 + Math.max(it.w, it.h, it.d));
const SHARED: Partial<Record<Mat, string>> = {
  wood: 'wood', floor_wood: 'floor_wood', floor_tile: 'floor_tile', floor_carpet: 'floor_carpet', floor_terrazzo: 'floor_terrazzo',
  wall_paint: 'wall_paint', ceiling_tile: 'ceiling_tile', concrete: 'concrete', brick: 'brick_red', stone: 'limestone', paint: 'paint', fabric: 'fabric',
};
const WEAVE: Record<Weave, number> = { checker: 1.1, diamond: 0.9, medallion: 1.6, damask: 1 };
const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const enc = (v: number) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const LUT = Float32Array.from({ length: 256 }, (_, i) => lin(i));

class Catcher extends Surfaces {
  caught: { k: Mat; b: Buf; shell: boolean }[] = [];
  light2: { t: THREE.DataTexture; x0: number; z0: number; w: number; h: number } | null = null;
  private first: THREE.Object3D | null = null;
  override meshes(M: Mesher, into: THREE.Object3D) {
    this.first ??= into;
    for (const [k, b] of M.bufs) if (b.idx.length) this.caught.push({ k, b, shell: into === this.first });
  }
  override setLight(t: THREE.Texture, _ox: number, _oz: number, _c: number, _s: number, x0: number, z0: number, w: number, h: number) {
    this.light2 = { t: t as THREE.DataTexture, x0, z0, w, h };
  }
  override setSign() {}
}

type Pen = CanvasRenderingContext2D;
class Decals extends Atlas {
  private pen: Pen; private cx = 0; private cy = 0; private row = 0; private placed = new Map<string, UV>();
  constructor() {
    super(1024);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 1024;
    this.pen = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.pen.fillStyle = '#ccc'; this.pen.fillRect(0, 0, 1024, 1024);
  }
  override add(key: string, w: number, h: number, draw: (g: Pen, w: number, h: number) => void): UV {
    const hit = this.placed.get(key), S = 1024, g = this.pen;
    if (hit) return hit;
    if (this.cx + w + 4 > S) { this.cx = 0; this.cy += this.row + 4; this.row = 0; }
    if (this.cy + h > S) return this.placed.values().next().value ?? [0, 0, 0.01, 0.01];
    const x = this.cx, y = this.cy;
    g.save(); g.translate(x + 2, y + 2); g.beginPath(); g.rect(-2, -2, w + 4, h + 4); g.clip();
    draw(g, w, h); g.restore();
    this.cx += w + 4; this.row = Math.max(this.row, h);
    const uv: UV = [(x + 3) / S, 1 - (y + h + 1) / S, (x + w + 1) / S, 1 - (y + 3) / S];
    this.placed.set(key, uv);
    return uv;
  }
}

interface Tone { s: Skin; c: C3; area: number }
interface Skin { layer: number; su: number; sv: number; tint: C3; glow: number; mean: number }

class Layers {
  px: Uint8Array[] = [new Uint8Array(EDGE * EDGE * 4).fill(255)];
  get full() { return this.px.length >= LAYERS; }
  add(p: Uint8Array) { this.px.push(p); return this.px.length - 1; }
  read = readPicture;
  texture() {
    const n = EDGE * EDGE * 4, all = new Uint8Array(n * Math.max(2, this.px.length)).fill(255);
    this.px.forEach((p, i) => all.set(p, i * n));
    const t = new THREE.DataArrayTexture(all, EDGE, EDGE, all.length / n);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  }
}

function meanOf(p: Uint8Array): C3 {
  const m: C3 = [0, 0, 0];
  for (let i = 0; i < p.length; i += 16) for (let c = 0; c < 3; c++) m[c] += LUT[p[i + c]];
  return m.map((v) => v / (p.length / 16)) as C3;
}
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const NEUTRAL = 0.5;
function neutral(p: Uint8Array) {
  const m = Math.max(0.02, lum(meanOf(p)));
  for (let i = 0; i < p.length; i += 4) {
    const v = enc((1 + 0.75 * (Math.min(1.8, (0.2126 * LUT[p[i]] + 0.7152 * LUT[p[i + 1]] + 0.0722 * LUT[p[i + 2]]) / m) - 1)) * NEUTRAL);
    p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255;
  }
  return p;
}
const plain = (tint: C3 = [1, 1, 1], glow = 0): Skin => ({ layer: 0, su: 1, sv: 1, tint, glow, mean: 1 });

type Sample = Omit<Skin, 'layer'> & { px?: Uint8Array };
const samples = new Map<Mat, Promise<Sample>>();
const bare = (tint: C3 = [1, 1, 1], glow = 0): Sample => ({ su: 1, sv: 1, tint, glow, mean: 1 });

async function skinOf(k: Mat, mats: Partial<MaterialsService> | undefined, L: Layers): Promise<Skin> {
  let p = samples.get(k);
  if (!p) {
    if (samples.size > 200) samples.clear();
    samples.set(k, (p = sampleOf(k, mats).catch(() => { samples.delete(k); return bare(); })));
  }
  const { px, ...s } = await p;
  if (!px) return { ...s, layer: 0 };
  if (!L.full) return { ...s, layer: L.add(px) };
  const m = meanOf(px);
  return { ...s, layer: 0, tint: s.tint.map((v, i) => v * m[i]) as C3 };
}

const GOODS = 256;
const sheets = new Map<Mat, Uint8Array>();
const shrink = (img: HTMLCanvasElement) => shrunk(img, GOODS);
export const prepareGoods = () => expectGoods(GOODS, sheets);
function goodsAt(k: Mat, u: number, v: number): C3 | null {
  const of = sheetOf(k);
  let goods = sheets.get(of);
  if (!goods) sheets.set(of, (goods = shrink(goodsSheet(of))));
  return colourAt(goods, u, v);
}
function colourAt(goods: Uint8Array, u: number, v: number): C3 | null {
  const x = Math.min(GOODS - 1, Math.max(0, Math.floor(u * GOODS))), y = Math.min(GOODS - 1, Math.max(0, Math.floor((1 - v) * GOODS))), o = (y * GOODS + x) * 4;
  return goods[o + 3] < 90 ? null : [LUT[goods[o]], LUT[goods[o + 1]], LUT[goods[o + 2]]];
}

async function sampleOf(k: Mat, mats: Partial<MaterialsService> | undefined): Promise<Sample> {
  if (isGoods(k)) return bare([1, 1, 1], k === GLOW_MAT ? 0.7 : 0);
  if (k === 'glow') return bare([1, 1, 1], 1);
  if (k === 'sky') return bare([0.8, 0.85, 0.9], 0.6);
  if (k === 'metal') return bare([0.75, 0.75, 0.75]);
  if (k.startsWith('weave:')) {
    const [, kind, a, b] = k.split(':') as [string, Weave, string, string], A = parseInt(a, 16), B = parseInt(b, 16), p = new Uint8Array(EDGE * EDGE * 4);
    for (let j = 0; j < EDGE; j++) for (let i = 0; i < EDGE; i++) {
      const f = pattern(kind, (i + 0.5) / EDGE, (j + 0.5) / EDGE), o = (j * EDGE + i) * 4;
      for (let c = 0; c < 3; c++) { const s = 16 - c * 8; p[o + c] = ((A >> s) & 255) * (1 - f) + ((B >> s) & 255) * f; }
      p[o + 3] = 255;
    }
    return { px: p, su: 1 / WEAVE[kind], sv: 1 / WEAVE[kind], tint: [1, 1, 1], glow: 0, mean: lum(meanOf(p)) };
  }
  let key = SHARED[k], tinted = true;
  if (k.startsWith('lib:')) { tinted = k.endsWith(':tint'); key = k.slice(4).replace(/:tint$/, '').replace(/^(var|own):/, ''); }
  if (!key || !mats?.surfacePixels) return bare();
  const s = await mats.surfacePixels(key, { resolution: EDGE, exact: true, raw: false });
  if (s.size !== EDGE) return bare();
  const p = s.albedo.slice(), [w, h] = s.info.tileSize;
  for (let i = 3; i < p.length; i += 4) p[i] = 255;
  if (tinted) neutral(p);
  const g = tinted ? 1 / NEUTRAL : 1;
  return { px: p, su: 1 / w, sv: 1 / h, tint: [g, g, g], glow: 0, mean: tinted ? 1 : lum(meanOf(p)) };
}

const STRIDE = 13;
class Out {
  v = new Float32Array(STRIDE * 8192); ix: number[] = []; albedo = 0.4; n = 0;
  next() {
    if ((this.n + 1) * STRIDE > this.v.length) { const more = new Float32Array(this.v.length * 2); more.set(this.v); this.v = more; }
    return this.n++ * STRIDE;
  }
}

export interface Baked { mesh: THREE.Mesh; triangles: number; mb: number;   lamps(k: number): void;   through(slot: number): void; dispose(): void }

export interface BakeOpts extends Omit<BuildOpts, 'surf' | 'atlas' | 'trim' | 'part'> { fronts: Fitted[]; run<T>(s: Steps<T>): Promise<T> }

export function furnitureFor(plan: BuildOpts['plan'], F: Fitted[]) {
  const rooms = seenRooms(plan, F);
  return plan.items.filter((it) => !isVehicle(it) && keeps(it, F, rooms));
}

export async function bake(o: BakeOpts): Promise<Baked> {
  const { ctx, plan, fronts: F, lib } = o, mats: Partial<MaterialsService> | undefined = ctx.services.materials;
  const items = furnitureFor(plan, F), all = plan.items, rooms = builtRooms(plan, F), bounds = boundsOf(plan, F);
  const quiet = Object.create(ctx) as Ctx;
  Object.defineProperties(quiet, {
    physics: { value: { addStatic: () => null, addTrimesh: () => null, remove: () => {} } },
    services: { value: { ...ctx.services, vehicles: undefined, env: { night: 1 } } },
  });
  const surf = new Catcher(ctx.services.materials, ctx.assets), atlas = new Decals();
  plan.items = items;
  let built;
  try {
    built = await o.run(apart(building({ ...o, ctx: quiet, surf, atlas, part: { rooms, bounds } })));
    await o.run(apart(furnish(plan, items, F, lib, atlas, surf)));
    const L = new Layers(), skins = new Map<Mat, Skin>();
    const keys = [...new Set(surf.caught.map((c) => c.k))].filter((k) => k !== 'glass' && k !== 'sign');
    await Promise.all([...keys.map(async (k) => skins.set(k, await skinOf(k, mats, L))), ...keys.filter((k) => isGoods(k) && k !== GLASS_MAT).map((k) => goodsAhead(k, GOODS, sheets))]);
    const light = await o.run(lightFor(surf.light2!, plan, F, bounds));
    const out = await o.run(gather(surf.caught, skins, L, atlas, items, lib, F, light.G, plan, rooms));
    return finish(out, L, light, o);
  } finally { plan.items = all; built?.dispose(); atlas.dispose(); surf.light2?.t.dispose(); }
}

function* apart<T>(g: Steps<T>): Steps<T> { for (;;) { const n = plainly(() => g.next()); if (n.done) return n.value; yield; } }

function* furnish(plan: BuildOpts['plan'], items: Item[], fronts: Fitted[], lib: Library, atlas: Atlas, surf: Catcher): Steps {
  const made = new Map<string, Mesher>(), F = new Mesher();
  let tris = 0;
  for (const it of items.slice().sort((a, b) => worth(fronts, a) - worth(fronts, b))) {
    if (tris > MOST_MADE) break;
    if ((it.model && !lib.broken.has(it.model)) || it.kind === CUSTOM) continue;
    const tint = Math.abs(it.tint) % 12, key = `${it.kind}|${it.w.toFixed(2)}|${it.h.toFixed(2)}|${it.d.toFixed(2)}|${tint}|${fixKey(it)}${dyeKey(it)}${finerIn(it.room) ? '|fine' : ''}`;
    let m = made.get(key);
    if (!m) {
      m = new Mesher();
      const detail = tris < MOST_MADE / 3;
      drawHeld(plan);
      if (!fixture(m, { ...it, tint }, atlas, detail, 0.5)) model(m, { ...it, tint }, atlas.decal, detail);
      dyeBuilt(m, it);
      made.set(key, m);
      yield;
    }
    F.place(it.x, it.y, it.z, it.yaw).add(m);
    for (const b of m.bufs.values()) tris += b.idx.length / 3;
  }
  for (const [k, b] of F.bufs) if (b.idx.length) surf.caught.push({ k, b, shell: false });
}

const DEEP_SIDE = 10;
interface Light { G: Grid; lamps: Uint8Array; more: Uint8Array }

function boundsOf(plan: BuildOpts['plan'], F: Fitted[]): Rect {
  const r: Rect = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const f of F) for (const a of [f.a0 - DEEP_SIDE, f.a1 + DEEP_SIDE]) for (const d of [-f.out - 1, 26]) {
    const [x, z] = pointOf(f, a, d);
    r.x0 = Math.min(r.x0, x); r.x1 = Math.max(r.x1, x); r.z0 = Math.min(r.z0, z); r.z1 = Math.max(r.z1, z);
  }
  const b = plan.bounds;
  r.x0 = Math.max(r.x0, b.x0 - 1.5); r.x1 = Math.min(r.x1, b.x1 + 1.5); r.z0 = Math.max(r.z0, b.z0 - 1.5); r.z1 = Math.min(r.z1, b.z1 + 1.5);
  return r;
}

function* lightFor(src: NonNullable<Catcher['light2']>, plan: BuildOpts['plan'], F: Fitted[], r: Rect): Steps<Light> {
  const G = new Grid(r, Math.max(0.3, Math.max(r.x1 - r.x0, r.z1 - r.z0) / 160), 1);
  const img = src.t.image as { data: Uint8Array; width: number; height: number }, lamps = new Uint8Array(G.n * 4), more = new Uint8Array(G.n * 4);
  const room = new Int32Array(G.n).fill(-1);
  for (const q of plan.rooms.slice().sort((p, s) => s.area - p.area)) G.fill(q.poly, (k) => (room[k] = q.i));
  for (let k = 0; k < G.n; k++) {
    if (k % 2000 === 1999) yield;
    const x = G.cx(k), z = G.cz(k);
    let sx = x, sz = z, day = 0, near = Infinity;
    for (const f of F) {
      const a = alongOf(f, x, z), d = depthOf(f, x, z) - f.wall, side = Math.max(f.a0 - a, a - f.a1, 0);
      if (room[k] < 0 && d < 0.5 && d > -3 && side < 1) [sx, sz] = pointOf(f, Math.min(f.a1 - 0.3, Math.max(f.a0 + 0.3, a)), f.wall + 0.6);
      const dist = Math.hypot(Math.max(d, 0), side * 1.5), inside = room[k] < 0 || f.rooms.includes(room[k]) ? 1 : 0.35;
      day = Math.max(day, inside * (0.12 + 0.88 * Math.exp(-dist / 4.5)));
      near = Math.min(near, dist);
    }
    const i = Math.min(img.width - 1, Math.max(0, Math.floor(((sx - src.x0) / src.w) * img.width))), j = Math.min(img.height - 1, Math.max(0, Math.floor(((sz - src.z0) / src.h) * img.height)));
    const s = (j * img.width + i) * 4;
    lamps[k * 4] = img.data[s]; lamps[k * 4 + 1] = img.data[s + 1]; lamps[k * 4 + 2] = img.data[s + 2]; lamps[k * 4 + 3] = 255;
    more[k * 4] = day * 255; more[k * 4 + 1] = room[k] < 0 ? 255 : img.data[s + 3];
    more[k * 4 + 2] = 255 * (1 - 0.35 * Math.min(1, Math.max(0, near - 4) / 14)); more[k * 4 + 3] = 255;
  }
  return { G, lamps, more };
}

function* gather(caught: Catcher['caught'], skins: Map<Mat, Skin>, L: Layers, atlas: Atlas, items: Item[], lib: Library, F: Fitted[], G: Grid, plan: BuildOpts['plan'], built: Set<number>): Steps<Out> {
  const out = new Out(), lift = lifter(F), iw = 1 / (G.w * G.cell), ih = 1 / (G.h * G.cell);
  let weight = 0, sum = 0;
  let rank = 0;
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, r: number, g: number, b: number, glow: number, layer: number) => {
    const hemi = glow >= 1 ? 1 : 0.9 + ny * 0.22 + nx * 0.08 - nz * 0.04;
    const i = out.next(), V = out.v;
    V[i] = x; V[i + 1] = y; V[i + 2] = z; V[i + 3] = u; V[i + 4] = v; V[i + 5] = (x + nx * 0.35 - G.x0) * iw; V[i + 6] = (z + nz * 0.35 - G.z0) * ih;
    V[i + 7] = r * hemi; V[i + 8] = g * hemi; V[i + 9] = b * hemi; V[i + 10] = glow; V[i + 11] = layer; V[i + 12] = (y < 0.2 && ny > 0.5 ? 1 : 0) + 2 * (glow > 0.9 ? 2 : rank);
    return i / STRIDE;
  };
  const decals = new Map<string, number>();
  const S = atlas.canvas.width;
  let painted: Uint8Array | undefined;
  const tones = plan.rooms.map(() => ({}) as Partial<Record<'floor' | 'ceil' | 'wall', Tone>>);

  for (const { k, b, shell } of caught) {
    if (k === 'glass' || k === GLASS_MAT) continue;
    const { pos: P, nor: Nn, uv: U, col: C, idx: I } = b, map = new Int32Array(b.n).fill(-1);
    if (isGoods(k)) {
      const glow = skins.get(k)!.glow; rank = 1;
      for (let i = 0; i + 2 < I.length; i += 3) {
        if (i % 1500 === 1497) yield;
        const t = [I[i], I[i + 1], I[i + 2]], c = goodsAt(k, (U[t[0] * 2] + U[t[1] * 2] + U[t[2] * 2]) / 3, (U[t[0] * 2 + 1] + U[t[1] * 2 + 1] + U[t[2] * 2 + 1]) / 3);
        if (!c) continue;
        const n0 = out.n;
        for (const v of t) put(P[v * 3], lift(P[v * 3 + 1]), P[v * 3 + 2], Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2], 0, 0, C[v * 3] * c[0], C[v * 3 + 1] * c[1], C[v * 3 + 2] * c[2], glow, 0);
        out.ix.push(n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 1);
      }
      yield;
      continue;
    }
    if (k === 'sign') {
      for (let i = 0; i + 2 < I.length; i += 6) {
        const a = I[i];
        if (!(i + 5 < I.length && I[i + 1] === a + 1 && I[i + 2] === a + 2 && I[i + 3] === a && I[i + 4] === a + 2 && I[i + 5] === a + 3)) {
          const t = [a, I[i + 1], I[i + 2]];
          i -= 3;
          if ((shell && blocks(F, P, t[0], t[1], t[2])) || reach(F, P[a * 3], P[a * 3 + 2]) > 14) continue;
          painted ??= shrink(atlas.canvas);
          const c = colourAt(painted, (U[t[0] * 2] + U[t[1] * 2] + U[t[2] * 2]) / 3, (U[t[0] * 2 + 1] + U[t[1] * 2 + 1] + U[t[2] * 2 + 1]) / 3);
          if (!c) continue;
          const n0 = out.n; rank = 2;
          for (const v of t) put(P[v * 3], lift(P[v * 3 + 1]), P[v * 3 + 2], Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2], 0, 0, C[v * 3] * c[0], C[v * 3 + 1] * c[1], C[v * 3 + 2] * c[2], 0, 0);
          out.ix.push(n0, n0 + 1, n0 + 2);
          continue;
        }
        const q = [I[i], I[i + 1], I[i + 2], I[i + 5]];
        if (shell && blocks(F, P, q[0], q[1], q[2])) continue;
        if (reach(F, P[q[0] * 3], P[q[0] * 3 + 2]) > 20) continue;
        const us = q.map((v) => U[v * 2]), vs = q.map((v) => U[v * 2 + 1]), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
        if (u1 - u0 < 1e-4 || v1 - v0 < 1e-4) continue;
        const key = `${u0},${v0},${u1},${v1}`;
        let layer = decals.get(key);
        if (layer === undefined) { if (decals.size >= 16 || L.full) continue; decals.set(key, (layer = L.add(L.read(atlas.canvas, u0 * S, (1 - v1) * S, (u1 - u0) * S, (v1 - v0) * S)))); yield; }
        const n = out.n; rank = 2;
        for (const v of q) put(P[v * 3], lift(P[v * 3 + 1]), P[v * 3 + 2], Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2], 0.01 + (0.98 * (U[v * 2] - u0)) / (u1 - u0), 0.01 + (0.98 * (v1 - U[v * 2 + 1])) / (v1 - v0), C[v * 3], C[v * 3 + 1], C[v * 3 + 2], 0, layer);
        out.ix.push(n, n + 1, n + 2, n, n + 2, n + 3);
      }
      yield;
      continue;
    }
    const s = skins.get(k)!; rank = shell ? 0 : 1;
    for (let i = 0; i < I.length; i += 3) {
      if (i % 1500 === 1497) yield;
      const a = I[i], c = I[i + 1], d = I[i + 2], cut = shell ? blocks(F, P, a, c, d) : undefined;
      if (cut) {
        const tri = [a, c, d];
        for (const poly of beside(cut, tri.map((v) => alongOf(cut, P[v * 3], P[v * 3 + 2])))) {
          const n0 = out.n;
          for (const w of poly) {
            const mix = (A: number[], n: number, j: number) => w[0] * A[a * n + j] + w[1] * A[c * n + j] + w[2] * A[d * n + j];
            put(mix(P, 3, 0), lift(mix(P, 3, 1)), mix(P, 3, 2), Nn[a * 3], Nn[a * 3 + 1], Nn[a * 3 + 2], mix(U, 2, 0) * s.su, mix(U, 2, 1) * s.sv, mix(C, 3, 0) * s.tint[0], mix(C, 3, 1) * s.tint[1], mix(C, 3, 2) * s.tint[2], s.glow, s.layer);
          }
          for (let j = 1; j + 1 < poly.length; j++) out.ix.push(n0, n0 + j, n0 + j + 1);
        }
        continue;
      }
      const mx = (P[a * 3] + P[c * 3] + P[d * 3]) / 3, my = (P[a * 3 + 1] + P[c * 3 + 1] + P[d * 3 + 1]) / 3, mz = (P[a * 3 + 2] + P[c * 3 + 2] + P[d * 3 + 2]) / 3;
      const far = Math.min(reach(F, P[a * 3], P[a * 3 + 2]), reach(F, P[c * 3], P[c * 3 + 2]), reach(F, P[d * 3], P[d * 3 + 2]));
      const ex = P[c * 3] - P[a * 3], ey = P[c * 3 + 1] - P[a * 3 + 1], ez = P[c * 3 + 2] - P[a * 3 + 2], fx = P[d * 3] - P[a * 3], fy = P[d * 3 + 1] - P[a * 3 + 1], fz = P[d * 3 + 2] - P[a * 3 + 2];
      const area = Math.hypot(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx) / 2;
      if (shell && ((far > 26 && area < 1) || (far > 14 && area < 0.05))) continue;
      if (shell && (!s.glow || k === 'sky')) {
        const col: C3 = [C[a * 3] * s.tint[0], C[a * 3 + 1] * s.tint[1], C[a * 3 + 2] * s.tint[2]], ny = Nn[a * 3 + 1];
        if (far < 12 && !s.glow) { weight += area; sum += area * lum(col) * s.mean; }
        if (area > 0.5) {
          const r = plan.roomAt(mx + Nn[a * 3] * 0.2, mz + Nn[a * 3 + 2] * 0.2);
          const part = r < 0 ? null : ny > 0.9 && Math.abs(my) < 0.01 ? 'floor' : ny < -0.9 && Math.abs(my - plan.rooms[r].h) < 0.02 ? 'ceil' : Math.abs(ny) < 0.1 && my > 0.6 ? 'wall' : null;
          if (part && area > (tones[r][part]?.area ?? 0)) tones[r][part] = { s, c: col, area };
        }
      }
      for (const v of [a, c, d]) {
        if (map[v] < 0) map[v] = put(P[v * 3], lift(P[v * 3 + 1]), P[v * 3 + 2], Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2], U[v * 2] * s.su, U[v * 2 + 1] * s.sv, C[v * 3] * s.tint[0], C[v * 3 + 1] * s.tint[1], C[v * 3 + 2] * s.tint[2], s.glow, s.layer);
        out.ix.push(map[v]);
      }
    }
    yield;
  }

  rank = 0;
  const quad = (q: C3[], n: C3, { s, c }: Tone) => {
    const i0 = out.n;
    for (const [x, y, z] of q) put(x, y, z, n[0], n[1], n[2], (Math.abs(n[1]) > 0.5 ? x : x + z) * s.su, (Math.abs(n[1]) > 0.5 ? -z : y) * s.sv, c[0], c[1], c[2], s.glow, s.layer);
    const e1 = q[1].map((v, j) => v - q[0][j]), e2 = q[2].map((v, j) => v - q[0][j]);
    const facing = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
    if (facing > 0) out.ix.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else out.ix.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
  };
  const grey: Tone = { s: plain(), c: [0.3, 0.29, 0.27], area: 0 };
  const toneOf = (r: number, k: 'floor' | 'ceil' | 'wall') => tones[r]?.[k] ?? tones.find((t) => t[k])?.[k] ?? grey;
  for (const f of F) {
    const at = (a: number, y: number, d: number): C3 => { const [x, z] = pointOf(f, a, d); return [x, y, z]; };
    const a0 = f.o0 - 0.25, a1 = f.o1 + 0.25, d0 = -f.out - 0.25, d1 = f.wall + 0.4, top = lift(f.ceiling) + 0.03;
    const r = plan.roomAt(...pointOf(f, (f.a0 + f.a1) / 2, f.wall + 0.5)), own = r >= 0 ? r : f.rooms[0];
    quad([at(a0, -0.03, d0), at(a1, -0.03, d0), at(a1, -0.03, d1), at(a0, -0.03, d1)], [0, 1, 0], toneOf(own, 'floor'));
    quad([at(a0, top, d0), at(a1, top, d0), at(a1, top, d1), at(a0, top, d1)], [0, -1, 0], toneOf(own, 'ceil'));
  }
  yield;
  for (const l of [...linings(plan, F).filter((q) => built.has(q.room)), ...plugs(plan, built)]) {
    const t = toneOf(l.room, 'wall'), h = lift(plan.rooms[l.room].h) + 0.05;
    quad([[l.a[0], -0.05, l.a[1]], [l.b[0], -0.05, l.b[1]], [l.b[0], h, l.b[1]], [l.a[0], h, l.a[1]]], [l.nx, 0, l.nz], { ...t, c: t.c.map((v) => v * 0.8) as C3 });
  }

  const looks = new Map<THREE.Material, Skin>(), byImage = new Map<object, { layer: number; mean: C3 }>();
  const lookOf = (m: THREE.MeshStandardMaterial): Skin => {
    let s = looks.get(m);
    if (s) return s;
    const c = m.color ?? new THREE.Color(1, 1, 1), e = m.emissive, lit = !!m.emissiveMap || m.name.startsWith('emissive_') || (!!e && Math.max(e.r, e.g, e.b) * (m.emissiveIntensity ?? 1) > 0.5);
    const metal = 1 - 0.3 * (m.metalness ?? 0) * (m.metalnessMap ? 0.5 : 1);
    const tint: C3 = [c.r * metal, c.g * metal, c.b * metal];
    if (lit && !m.map && e && Math.max(e.r, e.g, e.b) > 0.05) { tint[0] = e.r; tint[1] = e.g; tint[2] = e.b; }
    const tex = (lit && m.emissiveMap) || m.map, img = tex?.image as ImageBitmap | undefined, had = img && pixelsOf(img);
    s = plain(tint, lit ? (m.emissiveMap ? 0.7 : 1) : 0);
    if (img && (had || (img.width && !(tex as THREE.CompressedTexture).isCompressedTexture && !(img as unknown as { data?: unknown }).data))) {
      let t = byImage.get(img);
      if (!t) {
        const p = had ? had.slice() : L.read(img), mean = meanOf(p);
        if (!(m.alphaTest > 0)) for (let i = 3; i < p.length; i += 4) p[i] = 255;
        byImage.set(img, (t = { layer: L.full ? 0 : L.add(p), mean }));
      }
      s.layer = t.layer;
      if (!t.layer) s.tint = tint.map((v, j) => v * t!.mean[j]) as C3;
    }
    looks.set(m, s);
    return s;
  };
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), NM = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), sc = new THREE.Vector3();
  const start = out.ix.length;
  for (const it of items.filter((i) => i.model).sort((a, b) => worth(F, a) - worth(F, b))) {
    const m = lib.models.get(it.model!);
    if (!m) continue;
    let size = 0;
    for (const { geo } of m.lods[m.lods.length - 1].parts) size += (geo.index ?? geo.attributes.position).count / 3;
    if (size > MOST_PIECE || (out.ix.length - start) / 3 + size > MOST_FURNITURE) continue;
    const [w, h, d] = m.c.def.size, y = it.y > 1.9 ? lift(it.y + it.h) - it.h : it.y;
    M.compose(p.set(it.x, y, it.z), q.setFromAxisAngle(up, it.yaw), sc.set(it.w / w, it.h / h, it.d / d));
    for (const part of m.lods[m.lods.length - 1].parts) {
      W.multiplyMatrices(M, part.m); NM.getNormalMatrix(W);
      const g = part.geo, P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, I = g.index, count = I ? I.count : P.count, flip = W.determinant() < 0;
      const groups = Array.isArray(part.mat) ? g.groups : [{ start: 0, count, materialIndex: 0 }];
      for (const gr of groups) {
        const mat = (Array.isArray(part.mat) ? part.mat[gr.materialIndex ?? 0] : part.mat) as THREE.MeshStandardMaterial;
        if (!mat || mat.transparent || ((mat as THREE.MeshPhysicalMaterial).transmission ?? 0) > 0) continue;
        if (!looks.has(mat)) yield;
        const s = lookOf(mat), tex = mat.map, vc = mat.vertexColors && C;
        if (tex?.matrixAutoUpdate) tex.updateMatrix();
        const te = tex?.matrix.elements, map = new Int32Array(P.count).fill(-1);
        const vert = (v: number) => {
          let o2 = map[v];
          if (o2 >= 0) return o2;
          p.fromBufferAttribute(P, v).applyMatrix4(W);
          if (Nn) n.fromBufferAttribute(Nn, v).applyMatrix3(NM).normalize(); else n.set(0, 1, 0);
          let u = U ? U.getX(v) : 0, t = U ? U.getY(v) : 0;
          if (te) [u, t] = [te[0] * u + te[3] * t + te[6], te[1] * u + te[4] * t + te[7]];
          if (tex?.flipY) t = 1 - t;
          const k = s.glow ? 1 : 0.65 + 0.35 * Math.min(1, Math.max(0, p.y) / 0.6);
          o2 = put(p.x, p.y, p.z, n.x, n.y, n.z, u, t, s.tint[0] * k * (vc ? C.getX(v) : 1), s.tint[1] * k * (vc ? C.getY(v) : 1), s.tint[2] * k * (vc ? C.getZ(v) : 1), s.glow, s.layer);
          out.v[o2 * STRIDE + 12] = s.glow ? 4 : 2;
          map[v] = o2;
          return o2;
        };
        for (let i = gr.start; i + 2 < Math.min(count, gr.start + gr.count); i += 3) {
          if ((i - gr.start) % 1500 === 1497) yield;
          const a = vert(I ? I.getX(i) : i), b = vert(I ? I.getX(i + 1) : i + 1), c = vert(I ? I.getX(i + 2) : i + 2);
          if (flip) out.ix.push(a, c, b); else out.ix.push(a, b, c);
          if (mat.side === THREE.DoubleSide) { if (flip) out.ix.push(a, b, c); else out.ix.push(a, c, b); }
        }
      }
    }
    yield;
  }
  out.albedo = weight ? sum / weight : 0.4;
  return out;
}

const LOOK = { dayLamp: 0.032, nightLamp: 0.15, sky: 0.07, dayGlow: 0.38, nightGlow: 1.1, dayKnee: 0.34, nightKnee: 0.8 };
const knob = Object.fromEntries(Object.entries(LOOK).map(([k, v]) => [k, T.uniform(v).setGroup(T.renderGroup)])) as Record<keyof typeof LOOK, N>;
const dusk: N = T.uniform(0).setGroup(T.renderGroup), daylight: N = T.uniform(new THREE.Color(1, 1, 1)).setGroup(T.renderGroup);

export function followDay(ctx: Ctx) {
  const env = ctx.services.env;
  if (!env) return;
  dusk.value = THREE.MathUtils.smoothstep(env.night ?? 0, 0.05, 0.6);
  if (env.daylight) daylight.value.copy(env.daylight.color); else daylight.value.setScalar(1 - (env.night ?? 0));
}

const liftNode = (): N => T.floor(T.attribute('roomKey', 'vec2').y.add(0.5).div(2)).mul(0.06);

let graph: N = null;
function roomGraph(): N {
  if (graph) return graph;
  const A = T.attribute('roomUv', 'vec4'), C = T.attribute('roomCol', 'vec4'), K = T.attribute('roomKey', 'vec2'), own = T.materialReference('roomGain', 'vec2');
  const tex = T.materialReference('roomTex', 'texture').sample(A.xy).depth(T.int(K.x.add(0.5)));
  const lamps = T.materialReference('roomLamps', 'texture').sample(A.zw).level(0).rgb.mul(LIGHT_RANGE);
  const more = T.materialReference('roomMore', 'texture').sample(A.zw).level(0);
  const base = tex.rgb.mul(C.rgb), open = T.mix(1, more.g, T.mod(T.floor(K.y.add(0.5)), 2));
  const lamp = T.mix(knob.dayLamp, knob.nightLamp, dusk).mul(own.y);
  const light = lamps.mul(lamp).mul(more.b).add(T.vec3(daylight).mul(more.r.mul(knob.sky))).mul(open).mul(own.x);
  const rise = T.mix(0.75, 1.1, T.smoothstep(0, 2.4, T.positionLocal.y));
  const seen = base.mul(light).mul(rise), top = T.max(seen.r, T.max(seen.g, seen.b)), knee = T.mix(knob.dayKnee, knob.nightKnee, dusk);
  const glow = T.min(base, 1.5).mul(T.mix(knob.dayGlow, knob.nightGlow, dusk)).mul(own.y);
  return (graph = T.vec4(T.mix(seen.div(top.div(knee).add(1)), glow, C.a), tex.a));
}

class RoomMaterial extends THREE.MeshBasicNodeMaterial {
  roomTex: THREE.Texture; roomLamps: THREE.Texture; roomMore: THREE.Texture; roomGain = new THREE.Vector2(1, 1); portal = new THREE.Vector2();
  constructor(tex: THREE.Texture, lamps: THREE.Texture, more: THREE.Texture) {
    super({ name: 'shop_room' });
    this.roomTex = tex; this.roomLamps = lamps; this.roomMore = more;
    this.colorNode = roomGraph(); this.alphaTest = 0.4;
    const p = portalGraph(liftNode()); this.maskNode = p.mask; this.depthNode = p.depth;
    this.userData.ownLight = true; this.userData.weather = false;
  }
}

function geometryOf(v: Float32Array, ix: number[]) {
  const buf = new THREE.InterleavedBuffer(v, STRIDE), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  g.setAttribute('roomUv', new THREE.InterleavedBufferAttribute(buf, 4, 3));
  g.setAttribute('roomCol', new THREE.InterleavedBufferAttribute(buf, 4, 7));
  g.setAttribute('roomKey', new THREE.InterleavedBufferAttribute(buf, 2, 11));
  g.setIndex(v.length / STRIDE > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export function blankRoom() {
  const one = () => lightTexture(new Uint8Array(4), 1, 1);
  const m = new THREE.Mesh(geometryOf(new Float32Array(STRIDE * 3), [0, 1, 2]), new RoomMaterial(new Layers().texture(), one(), one()));
  m.name = 'shop-room';
  return m;
}

function finish(out: Out, L: Layers, light: Light, o: BakeOpts): Baked {
  const g = geometryOf(out.v.slice(0, out.n * STRIDE), out.ix);
  let l = 0, n = 0;
  for (let i = 0; i < light.lamps.length; i += 4) if (light.more[i] > 60) { l += ((light.lamps[i] * 0.21 + light.lamps[i + 1] * 0.72 + light.lamps[i + 2] * 0.07) / 255) * LIGHT_RANGE; n++; }
  const alb = Math.max(0.1, out.albedo), level = Math.max(0.3, n ? l / n : 1), fix = (1.1 / level) ** 0.7 / 1.1;
  for (let i = 0; i < light.lamps.length; i += 4) for (let c = 0; c < 3; c++) light.lamps[i + c] = Math.min(255, light.lamps[i + c] * fix);
  const tex = L.texture(), lamps = lightTexture(light.lamps, light.G.w, light.G.h), more = lightTexture(light.more, light.G.w, light.G.h);
  const mat = new RoomMaterial(tex, lamps, more);
  mat.roomGain.x = (1 / alb) ** 0.7 * 2.5 ** 0.3;
  const mesh = new THREE.Mesh(g, mat), fr = o.plan.frame;
  mesh.name = 'shop-room'; mesh.position.set(fr.ox, o.y, fr.oz); mesh.rotation.y = fr.angle;
  mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; mesh.userData.noOcclude = true;
  return {
    mesh, triangles: out.ix.length / 3, mb: (out.n * STRIDE * 4 + out.ix.length * 4 + L.px.length * EDGE * EDGE * 5.3 + light.lamps.length * 2) / 1048576,
    lamps: (k) => { mat.roomGain.y = k; },
    through: (slot) => { mat.portal.x = slot; },
    dispose: () => { mesh.removeFromParent(); g.dispose(); mat.dispose(); tex.dispose(); lamps.dispose(); more.dispose(); },
  };
}
