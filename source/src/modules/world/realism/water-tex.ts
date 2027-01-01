import * as THREE from 'three/webgpu';
import { compressFinal } from '../../../core/slim/compress-final.ts';
import * as TSL from 'three/tsl';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { nearbyFor, type NearTest } from '../../../core/hillclimb/load/ldmods-near.ts';
import { holdOnGpu } from '../sparse-layers.ts';
import { answer, level, Packer, pixels, put, SKINS, type Answer, type Ask, type Level, type Px, type Stored } from './water-tex-pack.ts';

export { SKINS };

type N = any;
const T = TSL as N;

export const SKIN = { mud: 0, pebbles: 1, silt: 2, stone: 3, concrete: 4 };

const IDLE = 4, COARSE = 512;
const SHARP = 80;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function read(assets: Assets, path: string | undefined): Promise<Blob | null> {
  if (!path) return null;
  try {
    const r = await assets.fetch(path);
    return r.ok ? await r.blob() : null;
  } catch { return null; }
}

function mapsFor(e: AssetEntry, n: number) {
  const lods = (e.lods ?? []).filter((l) => l.maps?.basecolor).sort((a, b) => (a.resolution ?? 0) - (b.resolution ?? 0));
  return (lods.find((l) => (l.resolution ?? 0) >= n) ?? lods[lods.length - 1])?.maps ?? e.maps!;
}

function stored(t: THREE.Texture | null | undefined, n: number): Stored {
  const img = t?.image as { data?: Px; width: number; height: number } | undefined;
  if (!img?.width) return null;
  if (!img.data) {
    try { const d = pixels(img as never, n); return d && { data: d, width: n, height: n }; } catch { return null; }
  }
  if (img.data.length !== img.width * img.height * 4) return null;
  return { data: img.data, width: img.width, height: img.height };
}

interface Bench { ask(a: Ask): Promise<Answer>; close(): void }

function here(): Bench {
  const p = new Packer();
  return { ask: async (a) => { const out = await answer(p, a); await tick(); return out; }, close() {} };
}

function away(): Bench | null {
  let w: Worker;
  try { w = new Worker(new URL('./water-tex-worker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
  const waiting = new Map<number, { ok: (a: Answer) => void; no: (e: Error) => void }>();
  let next = 0, dead: Error | null = null;
  const stop = (why: string) => {
    dead ??= new Error(why);
    w.terminate();
    for (const j of waiting.values()) j.no(dead);
    waiting.clear();
  };
  w.onmessage = (e: MessageEvent<{ id: number; out: Answer; err?: string }>) => {
    if (e.data.err) { stop(e.data.err); return; }
    waiting.get(e.data.id)?.ok(e.data.out); waiting.delete(e.data.id);
  };
  w.onerror = (e) => { e.preventDefault(); stop(e.message || 'worker failed'); };
  w.onmessageerror = () => stop('unreadable answer');
  return {
    ask: (ask) => new Promise((ok, no) => {
      if (dead) { no(dead); return; }
      const id = next++;
      waiting.set(id, { ok, no });
      try { w.postMessage({ id, ask }); } catch (e) { stop(String(e)); }
    }),
    close: () => stop('closed'),
  };
}

export class WaterSkins {
  private scale: THREE.Vector4[];
  private scaleU: N;
  private lib: MaterialsService | undefined;
  private assets: Assets;
  private scans: (AssetEntry | undefined)[];
  private full: number; private coarse: number; private aniso: number;
  private root: N[];
  private gen = 0;
  private bench: Bench | null = null;
  private callOff: (() => void) | null = null;
  ready: Promise<void> | null = null;
  around: NearTest | null = null;

  constructor(lib: MaterialsService | undefined, assets: Assets, n: number, aniso: number) {
    this.lib = lib; this.assets = assets; this.aniso = aniso;
    this.scans = SKINS.map((s) => {
      const e = assets.get(`mat_waterside_${s.id}`) ?? assets.find('materials', 'waterside').find((a) => a.extra?.waterside === s.id);
      return e?.maps?.basecolor ? e : undefined;
    });
    this.coarse = Math.min(n, COARSE);
    this.full = this.scans.some(Boolean) ? n : this.coarse;
    this.scale = SKINS.map(() => new THREE.Vector4(0.4, 0.4, 2.5, 0));
    this.scaleU = T.uniformArray(this.scale, 'vec4');
    const L = this.idle();
    this.root = [T.texture(this.make(L.A, IDLE, true)), T.texture(this.make(L.B, IDLE, false))];
    for (const r of this.root) r.mergeable = false;
  }

  want() {
    if (this.ready) return this.ready;
    const gen = ++this.gen, live = () => gen === this.gen;
    let bench: Bench = (this.bench = away() ?? here());
    const close = () => { bench.close(); if (this.bench === bench) this.bench = null; };
    const build = async (n: number, from?: Level, only?: boolean[]) => {
      try { return await this.fill(bench, n, live, from, only); } catch (e) {
        if (!live()) return null;
        console.warn('[water] packing scans here:', e);
        bench.close();
        bench = this.bench = here();
        return this.fill(bench, n, live, from, only);
      }
    };
    const got = build(this.coarse).then((r) => {
      if (!live() || !r) { close(); return null; }
      this.show(r.L); return r;
    }, (e) => { close(); throw e; });
    this.ready = got.then(() => {});
    void got.then(async (r) => {
      if (!r?.ok.some(Boolean) || this.full === this.coarse) return;
      const late = this.around && nearbyFor(this.assets)?.hold(SHARP, this.around);
      if (late) {
        close();
        this.callOff = late.end;
        await late.due; if (!live()) return late.end();
        this.callOff = null;
        bench = this.bench = away() ?? here();
      }
      const f = await build(this.full, r.L, r.ok).catch((e) => { late?.end(); throw e; });
      if (live() && f && f.ok.every((v, i) => v || !r.ok[i])) { this.show(f.L); compressFinal(this.root[0].value, { packed: true }); for (const t of this.root) holdOnGpu(t.value); }
      late?.end();
    }).catch((e) => console.warn('[water] scans', e)).finally(close);
    return this.ready;
  }

  drop() {
    if (!this.ready) return;
    this.gen++; this.ready = null;
    this.bench?.close(); this.bench = null;
    this.callOff?.(); this.callOff = null;
    this.show(this.idle());
  }

  private async fill(bench: Bench, n: number, live: () => boolean, from?: Level, only?: boolean[]) {
    const opened = bench.ask({ do: 'open', n, from, only });
    opened.catch(() => {});
    const ok = await Promise.all(SKINS.map(async (_s, i) => {
      const e = this.scans[i];
      const maps = e && (!only || only[i]) ? mapsFor(e, n) : null;
      const files = maps ? await Promise.all(['basecolor', 'normal', 'orm', 'height'].map((k) => read(this.assets, maps[k]))) : null;
      if (!live()) return false;
      const c = files?.[0] ? await bench.ask({ do: 'scan', i, files }) as boolean : false;
      if (!live()) return false;
      if (c && e) {
        const [w, hh] = e.scale?.tile_size_m ?? [2, 2];
        this.scale[i].set(1 / w, 1 / hh, w, 1);
      } else if (!only) {
        const m = this.lib?.get(SKINS[i].alt), [w, hh] = this.lib?.info?.(SKINS[i].alt)?.tileSize ?? [2.5, 2.5];
        const px = (t?: THREE.Texture | null) => stored(t, n);
        await bench.ask({ do: 'standIn', i, maps: [px(m?.map), px(m?.normalMap), px(m?.roughnessMap)] });
        if (!live()) return false;
        this.scale[i].set(1 / w, 1 / hh, w, 0);
      }
      return c;
    }));
    await opened;
    if (!live()) return null;
    return { L: await bench.ask({ do: 'take' }) as Level, ok };
  }

  private idle() {
    const L = level(IDLE);
    SKINS.forEach((_, i) => put(L, i, null, null, null, null, 0));
    return L;
  }

  private make(d: Uint8Array, n: number, srgb: boolean) {
    const t = new THREE.DataArrayTexture(d, n, n, SKINS.length);
    t.name = srgb ? 'water.skin.color' : 'water.skin.detail';
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = this.aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  private show(L: Level) {
    [L.A, L.B].forEach((d, k) => { const old = this.root[k].value as THREE.Texture; this.root[k].value = this.make(d, L.n, k === 0); old.dispose(); });
  }

  inv(i: number): N { return this.scaleU.element(i).xy; }
  color(i: number | N, st: N, dx?: N, dy?: N): N { return this.at(0, i, st, dx, dy); }
  detail(i: number | N, st: N, dx?: N, dy?: N): N { return this.at(1, i, st, dx, dy); }
  private at(k: number, i: number | N, st: N, dx?: N, dy?: N): N { const t = this.root[k].sample(st).depth(T.int(i)); return dx ? t.grad(dx, dy) : t; }
}
