
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { HeroLightmap } from '../api.ts';
import type { Steps } from '../hero-pace.ts';
import { WHOLE, modelsFor, wingedParts, type Cut } from '../hero-parts-plan.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import type { PeekLarge } from './peek-api.ts';

export interface Pixels { w: number; h: number; px: Uint8ClampedArray }
export interface Source { id: string; path: string; levels: number[]; lightmaps: HeroLightmap[] }
export interface Plan { files: Record<string, string>; sources: Source[];   levels: Set<number>; split: boolean;   finer?: Record<string, Source> }

const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const mapped = (l: HeroLightmap, files: Record<string, string>) => !!l.map && !l.vertex && !!files[l.map];
const lit = (c: Cut, l: HeroLightmap, files: Record<string, string>) => (!!c.wing && !!l.vertex) || mapped(l, files);

const alike = (list: HeroLightmap[], a: Record<string, string>, b: Record<string, string>) =>
  list.map((l) => (l.vertex || a[l.map!] === b[l.map!] && (!l.daylight?.map || a[l.daylight.map] === b[l.daylight.map]) && (!l.night?.map || a[l.night.map] === b[l.night.map]) ? l : { ...l, map: undefined }));

export function plan(e: AssetEntry, spec: HeroSpec, level: HeroLevel, tune: PeekLarge = {}): Plan {
  const levels = new Set([level.level, ...(tune.levels ?? level.sees ?? [])]);
  const listed = { parts: wingedParts(spec), lightmaps: spec.lightmaps, lightmapsLod: spec.lightmapsLod };
  const cuts = spec.parts ? modelsFor(e, listed, 'medium') : null;
  if (cuts) {
    const shared = cuts.main.lightmaps.filter((l) => mapped(l, cuts.files));
    const parts = cuts.parts.filter((c) => c.path && c.levels.some((l) => levels.has(l)));
    const sources = [{ id: '', path: cuts.main.path, levels: [], lightmaps: shared },
      ...parts.map((c) => ({ id: c.id, path: c.path, levels: c.levels, lightmaps: [...shared, ...c.lightmaps.filter((l) => lit(c, l, cuts.files))] }))];
    const best = modelsFor(e, listed, 'high'), finer: Record<string, Source> = {};
    if (best) {
      const top = best.main.lightmaps.filter((l) => mapped(l, best.files));
      for (const s of sources) {
        const c = s.id ? best.parts.find((q) => q.id === s.id) : best.main;
        if (c?.path && c.path !== s.path) finer[s.id] = { ...s, path: c.path, lightmaps: alike(s.id ? [...top, ...c.lightmaps.filter((l) => lit(c, l, best.files))] : top, best.files, cuts.files) };
      }
    }
    return { files: cuts.files, levels, split: true, sources, finer };
  }
  const lods = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level), lod = lods.at(-1), files: Record<string, string> = { ...e.maps, ...lod?.maps };
  const list = (lod?.level && spec.lightmapsLod[lod.level]) || spec.lightmaps;
  const top = lods[0], topFiles: Record<string, string> = { ...e.maps, ...top?.maps }, topList = (top?.level && spec.lightmapsLod[top.level]) || spec.lightmaps;
  const finer: Plan['finer'] = top && lod && top.path !== lod.path ? { '': { id: '', path: top.path!, levels: [], lightmaps: alike(topList.filter((l) => mapped(l, topFiles)), topFiles, files) } } : undefined;
  return { files, levels, split: false, sources: [{ id: '', path: lod?.path ?? e.path, levels: [], lightmaps: list.filter((l) => mapped(l, files)) }], ...(finer ? { finer } : {}) };
}

export function rootOf(src: Source, scene: THREE.Object3D, spec: HeroSpec) {
  if (!src.id) return scene;
  const root = new THREE.Group();
  root.name = WHOLE;
  const only = src.levels.length === 1 && !spec.levels.some((l) => find(scene, l.node)) ? spec.levels.find((l) => l.level === src.levels[0]) : undefined;
  if (only) { const n = new THREE.Group(); n.name = only.node; n.add(scene); root.add(n); } else root.add(scene);
  return root;
}

export function bind<B>(root: THREE.Object3D, list: { l: HeroLightmap; b: B }[]) {
  const over = new Map<THREE.Object3D, B>();
  for (const { l, b } of list) for (const n of l.nodes) { const o = find(root, n); if (o) over.set(o, b); }
  return (o: THREE.Object3D | null) => { for (; o; o = o.parent) { const b = over.get(o); if (b) return b; } return undefined; };
}

export function copyLight(e: AssetEntry) {
  const raw = ((e.extra?.interior as { instanceLight?: { scale?: number; daylightScale?: number } } | undefined)?.instanceLight) ?? {};
  const ok = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d), k = ok(raw.scale, 1), kd = ok(raw.daylightScale, k);
  type A = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  const read = (a: A, i: number, j: number) => (a.itemSize > 2 ? a.getComponent(i, j) : a.getX(i));
  return (m: THREE.Mesh, i: number): number[] | undefined => {
    const im = m as THREE.InstancedMesh, L = m.geometry.attributes._LAMPS, D = m.geometry.attributes._DAYLIGHT;
    if (!im.isInstancedMesh || !L || L.count < im.count) return undefined;
    const d = D && D.count >= im.count ? (read(D, i, 0) * 0.21 + read(D, i, 1) * 0.72 + read(D, i, 2) * 0.07) * kd : 0;
    return [read(L, i, 0) * k, read(L, i, 1) * k, read(L, i, 2) * k, d];
  };
}

export interface Use { u0: number; v0: number; u1: number; v1: number; area: number }
export const unused = (): Use => ({ u0: 1, v0: 1, u1: 0, v1: 0, area: 0 });

export function* measureUse(pieces: { g: THREE.BufferGeometry; M: THREE.Matrix4; lm: string | null; ix?: Uint32Array; use?: Use }[]): Steps {
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  let work = 0;
  for (const { g, M, lm, ix: kept, use } of pieces) {
    if (!lm || !use) continue;
    const P = g.attributes.position, L = g.attributes[lm], ix = kept ?? g.index?.array, n = ix ? ix.length : P.count;
    for (let t = 0; t + 2 < n; t += 3) {
      if (++work % 3000 === 0) yield;
      const a = ix ? ix[t] : t, b = ix ? ix[t + 1] : t + 1, c = ix ? ix[t + 2] : t + 2;
      for (let k = 0; k < 3; k++) {
        const i = k === 0 ? a : k === 1 ? b : c, u = L.getX(i), v = L.getY(i);
        if (u < use.u0) use.u0 = u; if (u > use.u1) use.u1 = u; if (v < use.v0) use.v0 = v; if (v > use.v1) use.v1 = v;
      }
      A.fromBufferAttribute(P, a).applyMatrix4(M); B.fromBufferAttribute(P, b).applyMatrix4(M); C.fromBufferAttribute(P, c).applyMatrix4(M);
      use.area += C.sub(B).cross(B.sub(A)).length() / 2;
    }
  }
}

export interface Slot { x: number; y: number; w: number; h: number; u0: number; v0: number; du: number; dv: number }
const PAD = 2, EDGE = 0.004, MOST = 1536;

export function layout(uses: Use[], texels: number) {
  const total = uses.reduce((s, u) => s + Math.max(1, u.area), 0) || 1;
  const crops = uses.map((u) => {
    const u0 = Math.max(0, u.u0 - EDGE), v0 = Math.max(0, u.v0 - EDGE), du = Math.max(0.01, Math.min(1, u.u1 + EDGE) - u0), dv = Math.max(0.01, Math.min(1, u.v1 + EDGE) - v0);
    return { u0: Math.min(u0, 1 - du), v0: Math.min(v0, 1 - dv), du, dv };
  });
  const even = (v: number) => Math.max(8, Math.round(v / 2) * 2);
  for (let k = 1; ; k *= 0.9) {
    const slots: Slot[] = crops.map((c, i) => {
      const full = Math.min(MOST, Math.max(64, Math.sqrt(((texels * k * Math.max(1, uses[i].area)) / total) / (c.du * c.dv))));
      return { ...c, x: 0, y: 0, w: even(full * c.du), h: even(full * c.dv) };
    });
    const widest = Math.max(...slots.map((s) => s.w + 2 * PAD)), W = Math.max(widest, even(Math.sqrt(texels * k * 1.15)));
    let x = 0, y = 0, row = 0;
    for (const s of [...slots].sort((a, b) => b.h - a.h)) {
      const w = s.w + 2 * PAD, h = s.h + 2 * PAD;
      if (x + w > W) { x = 0; y += row; row = 0; }
      s.x = x + PAD; s.y = y + PAD; x += w; row = Math.max(row, h);
    }
    const H = y + row;
    if (W * H <= texels * 1.1 || k < 0.05) return { W, H, slots };
  }
}

export function tileOf(s: Slot, W: number, H: number) {
  const su = s.w / s.du / W, sv = s.h / s.dv / H;
  return [s.x / W - s.u0 * su, s.y / H - s.v0 * sv, su, sv];
}
export const decodeEdge = (s: Slot) => Math.min(2048, Math.ceil(Math.max(s.w / s.du, s.h / s.dv)));

const ENC = Uint8Array.from({ length: 4096 }, (_, i) => { const x = i / 4095; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); });
export const blank = (w: number, h: number): Pixels => ({ w, h, px: new Uint8ClampedArray(w * h * 4) });

export function* place(into: Pixels, s: Slot, src: Pixels, lut: Float32Array, k: number, f = 1): Steps {
  const map = Uint8Array.from(lut, (v) => ENC[Math.round(Math.min(1, v * k) * 4095)]);
  const x0 = s.x * f, y0 = s.y * f, w = s.w * f, h = s.h * f, pad = PAD * f;
  for (let y = -pad; y < h + pad; y++) {
    if ((y & 63) === 0) yield;
    const sy = Math.min(src.h - 1, Math.max(0, Math.floor((s.v0 + ((Math.min(h - 1, Math.max(0, y)) + 0.5) / h) * s.dv) * src.h)));
    for (let x = -pad; x < w + pad; x++) {
      const sx = Math.min(src.w - 1, Math.max(0, Math.floor((s.u0 + ((Math.min(w - 1, Math.max(0, x)) + 0.5) / w) * s.du) * src.w)));
      const i = (sy * src.w + sx) * 4, o = ((y0 + y) * into.w + x0 + x) * 4;
      into.px[o] = map[src.px[i]]; into.px[o + 1] = map[src.px[i + 1]]; into.px[o + 2] = map[src.px[i + 2]]; into.px[o + 3] = 255;
    }
  }
}

export function share(mb: number, vertices: number, triangles: number, images: number, finest: number) {
  const left = Math.max(2 * 1048576, mb * 0.96 * 1048576 - (vertices + 2000) * 64 - (triangles + 1000) * 12);
  const per = (side: number) => (side * side * 16) / 3;
  const side = images * per(finest) > left * 0.55 && finest > 128 ? 160 : finest;
  const layers = Math.max(1, Math.min(images, 96, Math.floor((left * 0.55) / per(side))));
  const texels = Math.min(2.4e6, (left - (layers + 1) * per(side)) / 5.5);
  return { side, layers, texels };
}

export function verticesOf(pieces: { g: THREE.BufferGeometry; ix?: Uint32Array }[]) {
  let n = 0;
  const seen = new Map<THREE.BufferGeometry, Int32Array>();
  pieces.forEach((p, i) => {
    let m = seen.get(p.g);
    if (!m) seen.set(p.g, (m = new Int32Array(p.g.attributes.position.count)));
    for (const v of p.ix ?? []) if (m[v] !== i + 1) { m[v] = i + 1; n++; }
  });
  return n;
}

const FIXTURE = 0.8;
export function tameGlow(c: [number, number, number], scale = 1): [number, number, number] {
  const top = Math.max(...c);
  if (top <= 0) return c;
  const k = (scale * FIXTURE * (1 - Math.exp(-top / FIXTURE))) / top;
  return [c[0] * k, c[1] * k, c[2] * k];
}
