import type * as THREE from 'three/webgpu';
import type { Assets, AssetEntry } from '../../../core/assets.ts';
import type { MaterialLookup } from '../../materials/api.ts';
import { SURF, moreBrick } from '../mesh.ts';
import { recipe, type Texels } from '../texels.ts';
import { brickwork } from './brickwork.ts';
import { Pool, type Masks, type Rows } from './pack.ts';
import { facadeLikes } from './surfaces.ts';
import type { ReliefJob } from './brickwork-relief.ts';

export interface Relief { pool: Pool; table: Rows; range: number; steps: number;   changed?: () => void }

const ORDER: [number, number][] = [
  [SURF.brick, 0.012], [SURF.stone, 0.014], [SURF.brick3, 0.012], [SURF.brick2, 0.012], [SURF.brick_painted, 0.014], [SURF.sandstone, 0.03],
  [SURF.terracotta, 0.012], [SURF.brick_deep_red, 0.012], [SURF.brick_orange, 0.012], [SURF.stone_rough, 0.04], [SURF.brick_diaper, 0.012], [SURF.stone_granite, 0.012], [SURF.brick_charcoal, 0.012],
];
const LIMIT = { high: { M: 1024, n: 6, range: 26, steps: 12 }, ultra: { M: 1024, n: 8, range: 34, steps: 16 } };

let current: Relief | undefined;
export const relief = () => current;
export const masonryOn = () => brickwork.level > 0;

function mapsAt(e: AssetEntry, M: number) {
  const lods = (e.lods ?? []).filter((l) => l.maps && (l.resolution ?? 0) >= M).sort((a, b) => (a.resolution ?? 0) - (b.resolution ?? 0));
  for (const m of [...lods.map((l) => l.maps!), e.maps]) {
    const base = m?.basecolor ?? m?.albedo, normal = m?.normal ?? m?.normal_gl, height = m?.height ?? m?.displacement;
    if (base && normal && height) return { base, normal, height };
  }
  return undefined;
}

async function decode(assets: Assets, path: string, M: number): Promise<Uint8Array> {
  const r = await assets.fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(M, M), g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.setTransform(1, 0, 0, -1, 0, M);
  g.drawImage(img, 0, 0, M, M);
  img.close();
  const d = g.getImageData(0, 0, M, M).data;
  return new Uint8Array(d.buffer);
}

function baker() {
  const w = new Worker(new URL('./brickwork-worker.ts', import.meta.url), { type: 'module' });
  return {
    run: (j: ReliefJob) => new Promise<Uint8Array | null>((done) => {
      w.onmessage = (e: MessageEvent<Uint8Array | null>) => done(e.data);
      w.onerror = (e) => { e.preventDefault(); done(null); };
      w.postMessage(j, [j.alb.buffer, j.det.buffer, ...(j.raw ? [j.raw.base.buffer, j.raw.normal.buffer, j.raw.height.buffer] : [])] as ArrayBuffer[]);
    }),
    close: () => w.terminate(),
  };
}

const unread = new WeakMap<Texels, () => void>();
export const keepMasonryTexels = (t: Texels) => { unread.get(t)?.(); unread.delete(t); };

export function prepareMasonry(quality: string, t: Texels, lib?: MaterialLookup, assets?: Assets, used?: Set<number>, scoped: { d: { surf: { s: number } }; asset: string }[] = [], renderer?: THREE.WebGPURenderer, masks?: Masks) {
  brickwork.level = quality === 'high' || quality === 'ultra' ? 2 : quality === 'medium' ? 1 : 0;
  current = undefined;
  const Q = LIMIT[quality as keyof typeof LIMIT];
  if (!Q || !renderer || t.N < 256) return Promise.resolve();
  const count = t.table.length / 4, stride = t.N * t.N * 4, own = new Map(scoped.map((x) => [x.d.surf.s, x]));
  const list: { s: number; depth: number; slot: number; asset?: AssetEntry }[] = [];
  const varied = facadeLikes(), depthOf = new Map(ORDER), lead = new Set<string>(), firsts: [number, number][] = [], seconds: [number, number][] = [];
  for (const [s, v] of varied) {
    const d = depthOf.get(v.like), g = v.info.group;
    if (d === undefined) continue;
    (lead.has(g) ? seconds : firsts).push([s, d]); lead.add(g);
  }
  const fixed = (l: [number, number][]) => l.filter(([s]) => !varied.has(s));
  const cands: [number, number][] = [...firsts.slice(0, 3), ...fixed(ORDER.slice(0, 1)), ...firsts.slice(3), ...fixed(ORDER.slice(1, 4)), ...scoped.filter((x) => moreBrick.has(x.d.surf.s)).map((x): [number, number] => [x.d.surf.s, 0.012]), ...seconds, ...fixed(ORDER.slice(4))];
  for (const [s, depth] of cands) {
    if (list.length >= Q.n || s >= count) continue;
    const r = recipe(s), slot = t.table[s * 4 + 2], v = varied.get(s);
    if (!v && r.extra && (!used?.has(s) || slot === t.table[(r.like ?? 0) * 4 + 2])) continue;
    if (list.some((x) => x.slot === slot)) continue;
    const id = v ? v.info.asset : own.get(s)?.asset ?? (lib && r.key && (!r.need || lib.info(r.key).asset === r.need) ? lib.info(r.key).asset : undefined);
    const asset = id ? assets?.entries?.get(id) : undefined, d = asset?.extra?.height_depth_m;
    list.push({ s, slot, asset, depth: typeof d === 'number' && d > 0 ? Math.min(0.04, Math.max(depth * 0.7, Math.min(depth * 1.3, d))) : depth });
  }
  const M = Q.M, guest = masks?.n === M ? masks : undefined;
  const pool = new Pool(renderer, M, list.length + (guest?.layers ?? 0), 8);
  if (guest) {
    const sz = M * M * 4;
    for (let i = 0; i < guest.layers; i++) pool.put(list.length + i, guest.data.subarray(i * sz, (i + 1) * sz));
    guest.host((i, uv, dx, dy) => pool.node.sample(uv).depth(list.length + i).grad(dx, dy));
  }
  const rows = new Float32Array(count * 4);
  const filled = () => R.changed?.();
  const cut = (slot: number) => ({ alb: t.alb.slice(slot * stride, (slot + 1) * stride), det: t.det.slice(slot * stride, (slot + 1) * stride) });
  const kept = new Map<number, ReturnType<typeof cut>>();
  let next = 0;
  unread.set(t, () => { for (const x of list.slice(next)) kept.set(x.slot, cut(x.slot)); });
  const ready = (async () => {
    const B = baker(), slots = new Map<number, [number, number]>();
    let n = 0;
    try {
      for (const x of list) {
        next++;
        const job: ReliefJob = { N: t.N, M, ...(kept.get(x.slot) ?? cut(x.slot)), ...(x.depth > 0.02 ? { broad: 0.5 } : {}) };
        kept.delete(x.slot);
        const p = x.asset ? mapsAt(x.asset, M) : undefined;
        if (p) {
          try {
            const [base, normal, height] = await Promise.all([p.base, p.normal, p.height].map((f) => decode(assets!, f, M)));
            job.raw = { base, normal, height, flipG: /directx|dx/i.test(String(x.asset!.extra?.normal_convention ?? '')) };
          } catch {   }
        }
        const out = await B.run(job);
        n++;
        if (!out) continue;
        const k = slots.size;
        pool.put(k, out); slots.set(x.slot, [x.depth, k]);
        for (let s = 0; s < count; s++) if (t.table[s * 4 + 2] === x.slot) { rows[s * 4] = x.depth; rows[s * 4 + 1] = k; }
        if (n % 3 === 0) filled();
      }
    } finally {
      unread.delete(t); kept.clear();
      B.close();
      filled();
    }
  })().catch((err) => console.warn('buildings: masonry relief', err));
  const R: Relief = (current = { pool, table: { data: rows, count, rows: 1 }, range: Q.range, steps: Q.steps });
  return ready;
}
