import { patientFetch } from '../../core/net.ts';
import { FIT } from './fit.ts';
import type { Layout, Tree, TreeSource } from './layout.ts';
import { pickModel, scaleOf, type DressArgs, type Dressed, type Kind, type Late, type Worn } from './roadside.ts';
import { SPECIES } from './species.ts';

const MAGIC = 0x31524354;
const SOURCES: TreeSource[] = ['data', 'survey', 'inferred'];
const ROW = 11;

interface Head { stamp: string; quality: string; seed: number; count: number; fitted: number; models: { name: string; height: number; radius: number }[]; species: string[]; ids: string[]; taxa: string[] }

export interface BakedTrees { head: Head; rows: Float32Array; ints: Int32Array; at: Int32Array; fits: Float32Array }

export const bakedPath = (quality: string) => `modules/nature/trees-${quality}.bin`;

type Named = Kind & { authored?: Kind['authored'] & { id?: string } };
export function namesOf(models: readonly Named[], bySpecies: number[][]) {
  const out = models.map((m, i) => m.authored?.id ?? `?${i}`);
  bySpecies.forEach((l, sp) => l.forEach((k, v) => { if (!models[k].authored) out[k] = `${SPECIES[sp].id}#${v}`; }));
  return out;
}

export function encode(a: DressArgs, d: Pick<Dressed, 'worn' | 'fits'>, meta: { stamp: string; quality: string; seed: number }): Uint8Array {
  const T = a.L.trees, n = T.length, names = namesOf(a.models, a.bySpecies), taxa = new Map<string, number>();
  const rows = new Float32Array(n * ROW), ints = new Int32Array(n * 3), at = new Int32Array(n).fill(-1), fits: number[] = [];
  T.forEach((t, i) => {
    const w = d.worn[i];
    rows.set([t.x, t.y, t.z, t.height, t.radius, t.trunk, t.yaw, t.seed, w.wide, w.tall, w.lift], i * ROW);
    let tx = -1;
    if (t.taxon) { tx = taxa.get(t.taxon) ?? taxa.size; taxa.set(t.taxon, tx); }
    ints.set([w.model | (t.sp << 16) | (t.variant << 24) | (SOURCES.indexOf(t.source) << 26) | ((w.shaped ? 1 : 0) << 28), t.roll, tx], i * 3);
    const f = d.fits.subarray(i * FIT, (i + 1) * FIT);
    if (f.some((v) => v !== 0)) { at[i] = fits.length / FIT; fits.push(...f); }
  });
  const head: Head = { ...meta, count: n, fitted: fits.length / FIT, models: a.models.map((m, i) => ({ name: names[i], height: m.height, radius: m.radius })), species: SPECIES.map((s) => s.id), ids: T.map((t) => t.id), taxa: [...taxa.keys()] };
  const text = new TextEncoder().encode(JSON.stringify(head)), pad = (text.length + 3) & ~3;
  const parts = [rows, ints, at, Float32Array.from(fits)], out = new Uint8Array(8 + pad + parts.reduce((s, p) => s + p.byteLength, 0));
  new Uint32Array(out.buffer, 0, 2).set([MAGIC, text.length]);
  out.set(text, 8);
  let o = 8 + pad;
  for (const p of parts) { out.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), o); o += p.byteLength; }
  return out;
}

export function decode(buf: ArrayBuffer): BakedTrees | null {
  if (buf.byteLength < 8) return null;
  const [magic, len] = new Uint32Array(buf, 0, 2);
  if (magic !== MAGIC) return null;
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))) as Head, n = head.count;
  let o = 8 + ((len + 3) & ~3);
  const take = <A extends Float32Array | Int32Array>(C: new (b: ArrayBuffer, o: number, n: number) => A, k: number) => { const a = new C(buf, o, k); o += k * 4; return a; };
  return { head, rows: take(Float32Array, n * ROW), ints: take(Int32Array, n * 3), at: take(Int32Array, n), fits: take(Float32Array, head.fitted * FIT) };
}

export async function loadBaked(url: string): Promise<BakedTrees | null> {
  try {
    const r = await patientFetch(url);
    if (!r.ok) return null;
    let buf = await r.arrayBuffer();
    const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return decode(buf);
  } catch (err) { console.warn('nature: baked trees unreadable', err); return null; }
}

const fitsHere = (b: BakedTrees) => b.head.species.join() === SPECIES.map((s) => s.id).join();

export function plantBaked(b: BakedTrees, L: Layout) {
  if (!fitsHere(b)) return false;
  const { head, rows, ints } = b, old = new Map(L.trees.map((t) => [t.id, t]));
  L.trees.length = 0;
  for (let i = 0; i < head.count; i++) {
    const o = i * ROW, k = ints[i * 3], id = head.ids[i], tx = ints[i * 3 + 2];
    const t = (old.get(id) ?? { id }) as { -readonly [K in keyof Tree]: Tree[K] };
    t.x = rows[o]; t.y = rows[o + 1]; t.z = rows[o + 2]; t.height = rows[o + 3]; t.radius = rows[o + 4]; t.trunk = rows[o + 5]; t.yaw = rows[o + 6]; t.seed = rows[o + 7];
    t.sp = (k >> 16) & 255; t.variant = (k >> 24) & 3; t.source = SOURCES[(k >> 26) & 3]; t.roll = ints[i * 3 + 1]; t.i = i;
    if (tx >= 0) t.taxon = head.taxa[tx];
    L.trees.push(t);
  }
  L.resettle(new Set());
  return true;
}

export function applyBaked(b: BakedTrees, { L, models, bySpecies }: DressArgs): Dressed | null {
  const { head, rows, ints, at } = b, n = head.count;
  if (!fitsHere(b)) return null;
  const index = new Map(namesOf(models, bySpecies).map((s, i) => [s, i])), map = head.models.map((m) => index.get(m.name) ?? -1);
  let missing = 0;
  for (let i = 0; i < n; i++) if (map[ints[i * 3] & 0xffff] < 0) missing++;
  if (missing > n * 0.05) { console.warn(`nature: ${missing} baked trees lack their models`); return null; }
  plantBaked(b, L);
  const worn: Worn[] = new Array(n), fits = new Float32Array(n * FIT);
  for (let i = 0; i < n; i++) {
    const o = i * ROW, k = ints[i * 3], t = L.trees[i], was = k & 0xffff;
    let model = map[was], wide = rows[o + 8], tall = rows[o + 9];
    if (model < 0) {
      const list = bySpecies[t.sp]?.length ? bySpecies[t.sp] : bySpecies.find((l) => l.length)!, m = head.models[was];
      model = pickModel(t, list, models);
      [wide, tall] = scaleOf({ height: m.height * tall, radius: m.radius * wide }, models[model]);
    }
    worn[i] = { model, wide, tall, lift: rows[o + 10], shaped: !!((k >> 28) & 1) };
    if (at[i] >= 0) fits.set(b.fits.subarray(at[i] * FIT, (at[i] + 1) * FIT), i * FIT);
  }
  const late: Late = (i) => worn[i];
  return { worn, fits, tally: { raised: 0, trimmed: 0, retyped: 0, moved: 0, dropped: 0, changed: 0 }, late, felled: new Set() };
}
