
import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { deferUntil, laterDone, usedEarly, watching } from '../../../core/hillclimb/load/ldmods-later.ts';
import { startupFor } from '../../../core/startup.ts';
import { PATIENCE, Stalled, Watch, keepTrying } from '../../../core/texture-retry.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MaterialInfo } from '../api.ts';
import { isIndoor, maxResOf, pickMaps, streamPaths, tileOf, type Slot } from '../authored.ts';
import { ormSize } from '../budget.ts';
import type { Finished, Job } from '../finish.ts';
import { toLinear, type Baked, type RGB } from '../gen.ts';
import type { TexSet } from '../shader.ts';
import { shelveLate } from '../shelved.ts';
import type { Surface } from '../surface.ts';
import { unfilled } from './ldmods-unfilled.ts';
import type { LateJob } from './ldmods-worker.ts';

const KEPT = new Set(['wall_paint', 'wood_slat', 'floor_tile', 'floor_terrazzo']);
const CREW = 4;

interface Img { data: Uint8Array; width: number; height: number }
interface Held { id: string; surface: Surface; set: TexSet; natural: THREE.Color }
interface Piece<E> { s: Slot; size: number; e: E; p?: Promise<void> }

export function waitsForIndoors(s: Slot, surface: Surface, size: number) {
  const e: AssetEntry = s.asset, x = e.extra ?? {};
  return isIndoor(e) === true && !!surface.dry && !surface.kind && !KEPT.has(s.name) && x.alpha_mode !== 'blend'
    && typeof x.avg_color === 'string' && typeof x.avg_roughness === 'number' && typeof x.avg_metalness === 'number'
    && !!tileOf(e) && maxResOf(e) >= size && !!pickMaps(e, size);
}

const flat = (n: number, px: number[]) => { const d = new Uint8Array(n * n * 4), one = new Uint32Array(Uint8Array.from(px).buffer)[0]; new Uint32Array(d.buffer).fill(one); return d; };
const plain = (img: Img, value: Uint8Array) => Object.defineProperty(img, 'data', { value, writable: true, enumerable: true, configurable: true });

function withhold(t: THREE.Texture, n: number, px: number[], asked: () => void) {
  const img = t.image as Img;
  img.width = img.height = n;
  let d: Uint8Array | undefined;
  unfilled.add(img);
  Object.defineProperty(img, 'data', {
    enumerable: true, configurable: true,
    get() { asked(); return (d ??= flat(n, px)); },
    set(v: Uint8Array) { unfilled.delete(img); plain(img, v); },
  });
}

const srgb = (v: number) => Math.round(255 * (v >= 1 ? 1 : v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

function enlarge(d: Uint8Array, n: number, lut?: (Uint8Array | undefined)[]) {
  const s = Math.sqrt(d.length / 4), out = new Uint8Array(n * n * 4);
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (Math.floor((y * s) / n) * s + Math.floor((x * s) / n)) * 4;
    for (let c = 0; c < 4; c++) out[o++] = lut?.[c] ? lut[c]![d[i + c]] : d[i + c];
  }
  return out;
}
const table = (f: (v: number) => number) => Uint8Array.from({ length: 256 }, (_, v) => Math.max(0, Math.min(255, Math.round(f(v)))));

function standFor(b: Baked, like: TexSet, n: number): Baked {
  const tint = b.mean.map((m, c) => table((v) => srgb((toLinear(v / 255) * like.mean[c]) / Math.max(m, 1e-3))));
  const rough = table((v) => (v * like.meanRough) / Math.max(b.meanRough, 0.02)), metal = table(() => like.meanMetal * 255);
  return { size: n, albedo: enlarge(b.albedo, n, tint), normal: enlarge(b.normal, n), orm: enlarge(b.orm, ormSize(n), [undefined, rough, metal]), mean: like.mean, meanRough: like.meanRough, meanMetal: like.meanMetal };
}

const maps = (e: Held) => [e.set.map, e.set.normalMap, e.set.ormMap];

function crew() {
  const idle: Worker[] = [], queue: { job: LateJob; done: (f: Finished | null) => void }[] = [];
  let count = 0, broken = typeof Worker === 'undefined', rest: ReturnType<typeof setTimeout> | undefined;
  const pump = () => {
    clearTimeout(rest);
    while (queue.length) {
      if (broken) { queue.shift()!.done(null); continue; }
      let w = idle.pop();
      if (!w) {
        if (count >= CREW) return;
        try { w = new Worker(new URL('./ldmods-worker.ts', import.meta.url), { type: 'module' }); count++; } catch { broken = true; continue; }
      }
      const { job, done } = queue.shift()!, me = w;
      me.onmessage = (e: MessageEvent<Finished | null>) => { idle.push(me); done(e.data); pump(); };
      me.onerror = (e) => { e.preventDefault(); me.terminate(); count--; broken = true; done(null); pump(); };
      me.postMessage(job, job.files.map((f) => f[1]));
    }
    if (idle.length) rest = setTimeout(() => { for (const w of idle.splice(0)) { w.terminate(); count--; } }, 5000);
  };
  return (job: LateJob) => new Promise<Finished | null>((done) => { queue.push({ job, done }); pump(); });
}

export function filesFor(e: AssetEntry, size: number) {
  const { height, ...rest } = streamPaths(e, size) ?? { height: undefined };
  return [...Object.values(rest), e.extra?.scanned === true ? height : undefined].filter((p): p is string => !!p);
}

const read = (assets: Assets, paths: string[]) => Promise.all(paths.map(async (p): Promise<[string, ArrayBuffer]> => {
  const r = await assets.fetch(p);
  if (!r.ok) throw new Error(`${r.status} ${p}`);
  return [p, await r.arrayBuffer()];
}));

export interface IndoorHost<E extends Held> {
  surface(s: Slot): Surface;
  add(s: Slot, f: Finished, tile: [number, number], surface: Surface): E;
  fetch(s: Slot, size: number): Promise<E | undefined>;
  generate(j: Job): Promise<Finished>;
  find(name: string, variant?: string): E | undefined;
}

export function holdIndoors<E extends Held>(ctx: Ctx, plan: { slot?: Slot; size: number }[], host: IndoorHost<E>, keep: (s: Slot, e: E) => void) {
  let late: THREE.Texture[] = [];
  const held = new Map<E, Piece<E>>(), all = new Set<E>(), work = crew(), vary = ctx.config.quality !== 'low';
  const watch = new Watch();
  const load = async ({ s, size, e }: Piece<E>) => {
    const job: LateJob['job'] = { name: s.name, key: s.base, layout: vary ? e.surface.layout : undefined, mode: s.asset.extra?.scanned === true ? 'scan' : undefined };
    try {
      const f = await work({ entry: s.asset, size, files: await read(ctx.assets, filesFor(s.asset, size)), job });
      if (f) return host.add(s, f, e.set.size, e.surface);
    } catch {   }
    return host.fetch(s, size).catch(() => undefined);
  };
  const put = (e: E, got: E) => {
    const from = maps(got);
    maps(e).forEach((t, i) => {
      const src = from[i].image as Img, img = t.image as Img;
      if (src.width !== img.width) t.dispose();
      img.width = src.width; img.height = src.height; img.data = src.data;
      t.needsUpdate = true;
    });
    Object.assign(e.set, { mean: got.set.mean, meanRough: got.set.meanRough, meanMetal: got.set.meanMetal, layout: got.set.layout });
    e.natural.copy(got.natural);
  };
  const fill = async (h: Piece<E>) => {
    const { s, size, e } = h;
    let got = await watch.guard(load(h), e.id, PATIENCE.wait).catch((err) => { if (err instanceof Stalled) console.warn(`[materials] ${e.id}`, err.message); return undefined; });
    if (!got) {
      const made = await host.generate({ name: s.base, key: s.base, size: Math.min(size, 256) });
      got = host.add(s, { baked: standFor(made.baked, e.set, size) }, e.set.size, e.surface);
      e.set.normalMap.userData.standIn = true;
      keepTrying(() => load(h), (real) => { put(e, real); delete e.set.normalMap.userData.standIn; }, undefined, watch);
    }
    put(e, got);
    held.delete(e);
    if (!held.size) laterDone(ctx.assets, 'indoors');
    if (!late.length) setTimeout(() => { shelveLate(late); late = []; }, 10000);
    late.push(...maps(e));
  };
  const start = (h: Piece<E>) => (h.p ??= fill(h).catch((err) => { held.delete(h.e); console.warn(`[materials] ${h.e.id}`, err); }));
  const early = (h: Piece<E>) => {
    const fresh = !h.p, p = start(h);
    if (!usedEarly(ctx.assets, p) && fresh) console.warn(`[materials] ${h.e.id} was used before an interior asked for it`);
    return p;
  };
  const now = !startupFor(ctx.assets).pending ? plan : plan.filter(({ slot, size }) => {
    if (!slot || !size) return true;
    const surface = host.surface(slot);
    if (!waitsForIndoors(slot, surface, size)) return true;
    const x = slot.asset.extra!, c = new THREE.Color(x.avg_color as string), h = c.getHex();
    const none = new Uint8Array(4), baked: Baked = { size, albedo: none, normal: none, orm: none, mean: [c.r, c.g, c.b] as RGB, meanRough: x.avg_roughness as number, meanMetal: x.avg_metalness as number };
    const e = host.add(slot, { baked }, tileOf(slot.asset)!, surface), piece: Piece<E> = { s: slot, size, e };
    const ask = () => { early(piece); };
    withhold(e.set.map, size, [h >> 16, (h >> 8) & 255, h & 255, 255], ask);
    withhold(e.set.normalMap, size, [128, 128, 255, 255], ask);
    withhold(e.set.ormMap, ormSize(size), [255, baked.meanRough * 255, baked.meanMetal * 255, 128], ask);
    held.set(e, piece); all.add(e);
    keep(slot, e);
    return false;
  });
  if (held.size) deferUntil(ctx.assets, 'indoors', (names) => {
    const due = new Set<Promise<void>>();
    for (const n of names) { const e = typeof n === 'string' ? host.find(n) : host.find(n.name, n.variant), h = e && held.get(e); if (h) due.add(start(h)); }
    return due.size ? Promise.all(due).then(() => {}) : undefined;
  });
  return {
    now,
    bytes: (e: E) => (all.has(e) ? 0 : maps(e).reduce((n, t) => n + (t.image as Img).data.byteLength, 0)),
    touch(e: E): Promise<void> | undefined { const h = held.size ? held.get(e) : undefined; return h && early(h); },
    waits: (e: E) => held.has(e),
    info(e: E, i: MaterialInfo): MaterialInfo {
      const h = held.size && watching(ctx.assets) ? held.get(e) : undefined;
      if (h) for (const k of ['color', 'roughness', 'metalness'] as const) { const v = i[k]; Object.defineProperty(i, k, { enumerable: true, configurable: true, get: () => { if (held.has(e)) early(h); return v; } }); }
      return i;
    },
  };
}

export function mend(m: THREE.MeshStandardNodeMaterial, now: THREE.MeshStandardNodeMaterial) {
  m.color.copy(now.color);
  m.roughness = now.roughness; m.metalness = now.metalness; m.metalnessMap = now.metalnessMap;
  m.colorNode = now.colorNode; m.roughnessNode = now.roughnessNode; m.metalnessNode = now.metalnessNode; m.normalNode = now.normalNode; m.aoNode = now.aoNode;
  m.needsUpdate = true;
}
