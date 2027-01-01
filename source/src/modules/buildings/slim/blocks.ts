

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { earlyOn, lendEarly } from '../../../core/hillclimb/start/stpeak-early.ts';
import { canLend, type Lent } from '../../../core/slim/compress.ts';
import { FAITHFUL, bytesOf, type Shape, type Use } from '../../../core/slim/compress-gpu.ts';
import { awayOf } from '../realism/texels-away.ts';
import type { Texels } from '../texels.ts';
import { BlockWork, GAIN, MOST_FIXES, type Stored } from './blocks-gpu.ts';


type N = any;
const T: N = TSL;

const USE: Use = { mask: 15, apart: 0, covered: false };
const LAYERS_MAX = 256;
const DEEP = 3;
const PROBES = 64, STRAY = 12;

export const blockStats = { layers: 0, fixed: 0, saved: 0, worst: 99, refused: 0, failed: 0 };

export type Work = Pick<BlockWork, 'judge' | 'lose' | 'unpack' | 'make' | 'copy' | 'guarded'>;
export interface Packed { texture: N; layers: number; fixes: Map<number, number[]>; worst: number }

export interface Rule { top: number; most: number }

export async function pack(lent: Lent, work: Work, raw: N, shape: Shape, rules: Rule[], label: string): Promise<Packed | null> {
  const count = shape.layers, room = Math.min(Math.ceil(count / 4) + 2 * MOST_FIXES, LAYERS_MAX - count);
  const encode = async (src: N, layers: number) => {
    const got = await lent.encode(src, { ...shape, layers }, USE, label);
    if (!got) throw new Error('encoding stopped');
    return got.texture;
  };
  const base = await encode(raw, count), fixes = new Map<number, number[]>();
  let spare: N = null, used = 0, out: N = null;
  const at = (i: number): Stored => ({ blocks: base, layer: i, fixes: spare ?? undefined, fix: fixes.get(i) ?? [] });
  const judge = (list: number[], deeper = 0) => work.judge(raw, list.map((i) => ({ s: at(i), of: i, level: Math.min(rules[i].top + deeper, shape.levels - 1) })));
  try {
    const all = rules.map((_, i) => i), db = await judge(all);
    for (let round = 0; round < MOST_FIXES; round++) {
      const want = all.filter((i) => db[i] < FAITHFUL);
      if (want.some((i) => round >= rules[i].most)) return null;
      const more = all.filter((i) => round > 0 && round < rules[i].most && fixes.has(i) && db[i] >= FAITHFUL);
      const low = new Set<number>();
      for (let d = 1; d < DEEP && more.length; d++) (await judge(more, d)).forEach((v, k) => { if (v < FAITHFUL) low.add(more[k]); });
      want.push(...low);
      if (!want.length) break;
      if (used + want.length > room) return null;
      spare ??= await work.guarded(() => work.make(room));
      const lost = await work.guarded(() => work.lose(raw, want.map((i) => ({ s: at(i), of: i }))));
      let got: N;
      try { got = await encode(lost, want.length); } finally { lost.destroy(); }
      const from = used;
      try { await work.guarded(() => work.copy(got, spare, from, want.length)); } finally { got.destroy(); }
      want.forEach((i, k) => fixes.set(i, [...(fixes.get(i) ?? []), from + k]));
      used += want.length;
      (await judge(want)).forEach((v, k) => { db[want[k]] = v; });
    }
    const worst = Math.min(...db);
    if (worst < FAITHFUL) return null;
    if (!used) { out = base; return { texture: out, layers: count, fixes, worst }; }
    out = await work.guarded(() => { const t = work.make(count + used, label); work.copy(base, t, 0, count); work.copy(spare, t, count, used); return t; });
    for (const [i, f] of fixes) fixes.set(i, f.map((k) => count + k));
    return { texture: out, layers: count + used, fixes, worst };
  } finally {
    spare?.destroy();
    if (out !== base) base.destroy();
  }
}

const back = (r: N): N => r.sub(128 / 255).mul(1 / GAIN);

export class Fixes {
  private t: THREE.Texture;
  private rows: THREE.Vector4[];
  private table: N;
  private tiles: { v: THREE.Vector4; u: N }[];
  readonly slices: number;

  constructor(t: THREE.Texture, slices: number, tiles: number) {
    this.t = t; this.slices = slices;
    this.rows = Array.from({ length: slices }, () => new THREE.Vector4());
    this.table = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup);
    this.tiles = Array.from({ length: tiles }, () => { const v = new THREE.Vector4(); return { v, u: T.uniform(v).setGroup(T.renderGroup) }; });
  }

  place(fixes: Map<number, number[]>) {
    for (const [i, f] of fixes) {
      if (i < this.slices) this.rows[i].x = f[0];
      else if (i < 2 * this.slices) this.rows[i - this.slices].y = f[0];
      else this.tiles[i - 2 * this.slices].v.set(f[0], f[1] ?? 0, 0, 0);
    }
  }

  slice(slice: N, g0: N, g1: N) {
    const row = this.table.element(slice).toVar();
    const mend = (k: N) => (v: N, uv: N): N => {
      T.If(k.greaterThan(0.5), () => { v.assign(T.saturate(v.add(back(T.texture(this.t, uv).depth(T.int(k.add(0.5))).grad(g0, g1))))); });
      return v;
    };
    return { albedo: mend(row.x), detail: mend(row.y) };
  }

  noise(i: number, layer: number) {
    const u = this.tiles[i].u;
    return (uv: N, level: N): N => T.Fn(() => {
      const p = T.vec2(uv).toVar(), l = T.float(level).toVar(), tap = (d: N): N => T.texture(this.t, p).depth(d).level(l);
      const v = tap(T.int(layer)).toVar();
      T.If(u.x.greaterThan(0.5), () => {
        v.addAssign(back(tap(T.int(u.x.add(0.5)))));
        T.If(u.y.greaterThan(0.5), () => { v.addAssign(back(tap(T.int(u.y.add(0.5))))); });
        v.assign(T.saturate(v));
      });
      return v;
    })();
  }
}

const planned = new WeakMap<THREE.Texture, { fixes: Fixes; rules: Rule[] }>();
export const fixesOf = (t: THREE.Texture) => planned.get(t)?.fixes;

interface Layers { surfaces: THREE.DataArrayTexture; shift: number; noise: ((uv: N, level: N) => N)[] }

export function planBlocks<X extends Layers>(x: X, n: number, tiles: readonly { n: number }[]): X {
  if (!canLend() || !x.shift || n < 512) return x;
  const first = 2 * x.shift, fixes = new Fixes(x.surfaces, x.shift, tiles.length);
  const rules: Rule[] = Array.from({ length: first }, () => ({ top: 0, most: 1 }));
  tiles.forEach((tile, i) => {
    const top = Math.log2(n / tile.n);
    rules.push({ top, most: MOST_FIXES });
    const read = fixes.noise(i, first + i);
    x.noise[i] = (uv, level) => read(uv, T.max(T.float(level), 0).add(top));
  });
  planned.set(x.surfaces, { fixes, rules });
  return x;
}

const probe = (n: number, i: number) => Math.floor(((i * 0.618034) % 1) * n * n) * 4 + 1;
export function probesOf(alb: Uint8Array, n: number, slices: number) {
  const out = new Uint8Array(slices * PROBES);
  for (let s = 0; s < slices; s++) for (let i = 0; i < PROBES; i++) out[s * PROBES + i] = alb[s * n * n * 4 + probe(n, i)];
  return out;
}
export function resembles(probes: Uint8Array, slice: number, alb: Uint8Array, n: number) {
  let d = 0;
  for (let i = 0; i < PROBES; i++) d += Math.abs(alb[probe(n, i)] - probes[slice * PROBES + i]);
  return d / PROBES <= STRAY;
}

export async function sendPackedAfter(read: Promise<unknown>, keep: () => void, t: Texels, x: Layers, send: () => void) {
  if (earlyOn() && planned.has(x.surfaces)) keep(); else await read;
  await sendPacked(t, x, send);
}

export function sendPacked(t: Texels, x: Layers, send: () => void, open: (dev: N, s: Shape) => Promise<Work> = BlockWork.open): Promise<void> {
  const plan = planned.get(x.surfaces), n = t.N, L = t.layers;
  if (!plan || awayOf(t) || !t.alb.length) { send(); return Promise.resolve(); }
  const probes = probesOf(t.alb, n, L);
  send();
  const away = awayOf(t);
  if (!away) return Promise.resolve();
  return lendEarly(async (lent) => {
    const held = lent?.plain(x.surfaces);
    if (!lent || !held || held.shape.layers !== plan.rules.length) return;
    const work = await open(lent.device, held.shape);
    const got = await pack(lent, work, held.raw, held.shape, plan.rules, x.surfaces.name);
    if (!got) { blockStats.refused++; return; }
    const shape = { ...held.shape, layers: got.layers }, saved = bytesOf(held.shape, false) - bytesOf(shape, true);
    if (!lent.keep(x.surfaces, held.raw, got.texture, shape, saved, got.worst)) { got.texture.destroy(); return; }
    plan.fixes.place(got.fixes);
    const read = (layer: number) => work.unpack({ blocks: got.texture, layer, fix: got.fixes.get(layer) ?? [] });
    away.read = async (slice) => {
      const [alb, det] = await Promise.all([read(slice), read(slice + L)]);
      if (!resembles(probes, slice, alb, n)) throw new Error('buildings: texels read back differ');
      return { alb, det };
    };
    Object.assign(blockStats, { layers: got.layers, fixed: got.fixes.size, saved, worst: got.worst });
  }).catch((err) => { blockStats.failed++; console.warn('[buildings] surfaces left plain:', err); });
}
