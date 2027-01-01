import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { WorldMaterials } from '../material.ts';
import type { MeshData } from '../mesh.ts';
import type { Model } from '../model.ts';
import { L, LAYERS, SLAB, type LayerId } from '../surfaces.ts';
import type { Disc } from './ground-field.ts';
import { noiseTexture } from './ground-noise.ts';
import { meanOf } from './ground-pack.ts';
import { COLS, KIND, MODE, ROWS, T, groundMaterial } from './ground-shader.ts';
import { Scans, canCompress, pick, SLICES, type Slice } from './ground-textures.ts';
import type { RoadWear } from './roadwear.ts';
import { groundField } from '../slim/ground-field-away.ts';

interface Look {
  slice: string; mode: number; kind: number;
    slab?: number;
  grime?: number; relief?: number; depth?: number;
    match?: number; color?: number;
    over?: [string, string?];
}
const { loose, fixed, slab } = MODE;
const soil = (slice: string, grime: number, relief = 1.2): Look => ({ slice, mode: loose, kind: KIND.loose, grime, relief, over: ['grass'] });
const LOOK: Partial<Record<LayerId, Look>> = {
  grass: { slice: 'grass', mode: loose, kind: KIND.grass, relief: 1.1, depth: 0.6, match: 1, over: ['grass_patchy', 'dirt'] },
  asphalt: { slice: 'asphalt', mode: loose, kind: KIND.asphalt, relief: 1.0, match: 0.8 },
  concrete: { slice: 'concrete', mode: loose, kind: KIND.concrete, grime: 0.8, relief: 0.9, depth: 0.6, match: 0.7 },
  sidewalk: { slice: 'concrete', mode: slab, kind: KIND.concrete, slab: SLAB, grime: 0.8, relief: 0.9, depth: 2.5, match: 0.7 },
  pavers: { slice: 'pavers', mode: fixed, kind: KIND.paving, relief: 1.1, match: 0.5 },
  pavers_grey: { slice: 'pavers_grey', mode: fixed, kind: KIND.paving, relief: 1.2, match: 0.5 },
  gravel: { ...soil('gravel', 1), color: 0x8f887c },
  dirt: soil('dirt', 1), mulch: soil('mulch', 0.25), sand: soil('sand', 0.6, 1),
};
const ROAD: Partial<Record<LayerId, Look>> = { concrete: { ...LOOK.concrete!, grime: 0.4, relief: 0.6, depth: 0.3 }, pavers: { slice: 'street_brick', mode: fixed, kind: KIND.paving, relief: 1.3, match: 0.3 } };

const FIELD: Record<string, [number, number]> = { medium: [256, 0.25], high: [384, 0.25], ultra: [512, 0.25] };

export interface Ground {
  material: THREE.MeshStandardNodeMaterial;
  add(d: MeshData): () => void;
  update(): void;
}

export function makeGround(ctx: Ctx, M: Model, mats: WorldMaterials, wear: RoadWear | null = null): Ground | null {
  const q = ctx.config.quality, lib = ctx.services.materials, legacy = mats.plain;
  if (q === 'low' || !legacy || ctx.config.params.get('ground') === 'plain' || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  if (!SLICES.slice(0, 3).every((s) => pick(s, ctx.assets, lib))) return null;
  const bc3 = canCompress(ctx.renderer) && !ctx.config.params.has('groundraw');
  const aniso = Math.min(q === 'medium' ? 4 : 16, ctx.renderer.getMaxAnisotropy?.() ?? 4);
  const scans = new Scans(ctx.assets, lib, q, bc3, aniso);
  const has = (id: string) => scans.slices.some((s) => s.spec.id === id);

  const table = Array.from({ length: COLS * ROWS }, () => new THREE.Vector4());
  const set = (c: number, r: number, ...v: number[]) => table[r * COLS + c].fromArray(v);
  const img = legacy.tex.image as { data: Uint8Array; width: number }, px = img.width * img.width * 4;
  const plain = LAYERS.map((_, i) => meanOf(img.data, i * px, px));
  const looks: (Look | undefined)[] = [], tones: number[][] = [];
  LAYERS.forEach((l, i) => {
    for (const road of [0, 1]) {
      const c = i + road * LAYERS.length, r = road ? ROAD[l.id] : undefined;
      looks[c] = r && has(r.slice) ? r : LOOK[l.id];
      const p = legacy.params[i];
      set(c, 0, -1, 0, 0, 0); set(c, 1, 0, 1, 0, 0); set(c, 4, p.x, p.y, p.z, p.w);
    }
  });
  const fill = () => {
    looks.forEach((k, c) => {
      const s = k && scans.get(k.slice);
      if (!k || !s) return;
      const mean = [s.mean.r, s.mean.g, s.mean.b], target = k.color !== undefined ? new THREE.Color(k.color).toArray() : plain[c % LAYERS.length], f = k.color !== undefined ? 1 : k.match ?? 0;
      const gain = mean.map((v, i) => Math.min(2.5, Math.max(0.4, Math.pow(target[i] / v, f))) * 1.04);
      set(c, 0, s.index, 1 / s.tile[0], 1 / s.tile[1], s.depth * (k.depth ?? 1));
      set(c, 1, k.mode, k.slab ?? Math.max(s.mean.g, 0.01), k.grime ?? 1, k.kind);
      set(c, 2, ...gain, k.relief ?? 1);
      const o = (j: number): [number, number] => { const id = k.over?.[j], t: Slice | undefined = id ? scans.get(id) : undefined; return t ? [t.index, 1 / t.tile[0]] : [-1, 1]; };
      set(c, 3, ...o(0), ...o(1));
      tones[c] = mean.map((v, i) => v * gain[i] * 0.96);
    });
    if (wear) {
      const tone = (l: number, k: number, tint = 0xffffff) => {
        const t = tones[l + LAYERS.length] ?? plain[l].map((v) => v * 0.96);
        return new THREE.Color(tint).multiply(new THREE.Color().setRGB(t[0] * k, t[1] * k, t[2] * k, THREE.LinearSRGBColorSpace));
      };
      wear.tone({ asphalt: tone(L.asphalt, 1.12), concrete: tone(L.concrete, 0.97, 0xc6c8cf), brick: tone(L.pavers, 1) });
    }
  };
  fill();
  scans.onSlice = fill;

  const chunks = new Map<object, { x: number; z: number; cols: number[] }>();
  let running = false;
  const stream = (x: number, z: number) => {
    if (!running) return;
    for (const ch of chunks.values()) if (Math.abs(ch.x - x) < 400 && Math.abs(ch.z - z) < 400) for (const c of ch.cols) {
      const k = looks[c];
      if (!k) continue;
      scans.want(k.slice);
      for (const id of k.over ?? []) if (id) scans.want(id);
    }
  };

  const trees = (x: number, z: number, r: number): Disc[] => (ctx.services.nature?.treesNear(x, z, r) ?? []).filter((t) => t.trunk > 0.12).map((t) => ({ x: t.x, z: t.z, r: Math.min(4, 0.8 + t.trunk * 5), k: 1 }));
  const [fn, fc] = FIELD[q] ?? FIELD.high, field = groundField(ctx, fn, fc, (x, z) => M.t.at(x, z), trees);
  const ftex = new THREE.DataTexture(field.data, fn, fn);
  ftex.minFilter = ftex.magFilter = THREE.LinearFilter; ftex.needsUpdate = true;
  const fieldAt = T.uniform(new THREE.Vector4(1e6, 1e6, 1 / field.span, 0)).setGroup(T.renderGroup);
  const publish = () => { ftex.needsUpdate = true; fieldAt.value.set(field.x0, field.z0, 1 / field.span, 0); };

  const make = () => groundMaterial({ q, table, scans: scans.tex, noise: noiseTexture(), legacy: legacy.tex, field: ftex, fieldAt, worn: wear?.reach });
  const material = wear ? wear.inlay(make) : make();
  material.vertexNode = (mats.ground as THREE.MeshStandardNodeMaterial).vertexNode;
  material.userData.ground = () => ({ busy: scans.busy || !running || (!!wear && !ctx.scene.getObjectByName('world.roadwear.tone')?.userData.ready), ready: scans.slices.filter((s) => s.state === 'ready').length, slices: scans.slices.length, downloaded: scans.loaded, gpuBytes: scans.bytes, size: scans.size, bc3, layers: scans.slices.filter((s) => s.state !== 'idle').map((s) => ({ id: s.spec.id, state: s.state })) });

  ctx.events.on('game:ready', () => { running = true; stream(ctx.camera.position.x, ctx.camera.position.z); });
  const dir = new THREE.Vector3();
  let job: Generator<void, void> | null = null, cx = 1e9, cz = 1e9, wait = 0;
  return {
    material,
    add(d) {
      const seen = new Set<number>();
      for (let i = 3; i < d.col.length; i += 4) seen.add(d.col[i]);
      const cols = [...new Set([...seen].map((v) => (v >> 3) + ((v & 7) >= 4 ? LAYERS.length : 0)))];
      const key = {};
      chunks.set(key, { x: d.pos[0], z: d.pos[2], cols });
      stream(ctx.camera.position.x, ctx.camera.position.z);
      const drop = field.add(d);
      return () => { chunks.delete(key); drop(); };
    },
    update() {
      const p = ctx.camera.position, moved = Math.hypot(p.x - cx, p.z - cz);
      wait--;
      if (moved > 40 || (!job && ((moved > field.span * 0.15) || (field.dirty && wait <= 0)))) {
        ctx.camera.getWorldDirection(dir);
        cx = p.x; cz = p.z; wait = 30;
        stream(p.x, p.z);
        job = field.steps(p.x + dir.x * field.span * 0.2, p.z + dir.z * field.span * 0.2, moved > 40);
              }
      if (!job) return;
      const end = ctx.config.capture || moved > 40 ? Infinity : performance.now() + 1.5;
      do { if (job.next().done) { job = null; publish(); } } while (job && !field.waiting && performance.now() < end);
    },
  };
}
