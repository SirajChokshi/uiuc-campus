import type { Clipped, InsetCut } from '../../../core/insets.ts';
import { calibrateStyles } from '../fixes/brick-albedo.ts';
import { cutPacked, cutSteps } from '../inset.ts';
import type { MeshBuf } from '../mesh.ts';
import { handCores, packVertices, roomFor } from '../realism/shadow-core-cast.ts';
import { fitOf } from '../realism/weathering.ts';
import { FLAG, STRIDE } from '../realism/weathering-fit.ts';
import { readyMesh, type Packed, type Ready } from '../scene.ts';
import { growInPieces, inPieces, VERTS } from './pieces.ts';

type Table = Parameters<typeof calibrateStyles>[1];
export interface Assembled { packed: Packed; ready?: Ready; wear?: Int16Array }

const held = new WeakMap<MeshBuf, Assembled>();

const SMALL = 30_000;

function* copy<T extends Float32Array | Uint8Array | Uint32Array | Int16Array>(src: T, n: number, size: number, out: T = new (src.constructor as new (n: number) => T)(n)): Generator<void, T> {
  yield* inPieces(n, size, (a, b) => out.set(src.subarray(a, b), a));
  return out;
}

function* readyWear(buf: MeshBuf, cut?: Clipped): Generator<void, Int16Array | undefined> {
  const fit = fitOf(buf);
  if (!fit) return undefined;
  const was = fit.data.subarray(0, (cut ? cut.base : buf.nv) * STRIDE);
  if (!cut) return yield* copy(was, was.length, VERTS * 16);
  const d = yield* growInPieces(was, STRIDE, cut, 1 << 6);
  for (let i = 0; i * 5 < cut.adds.length; i++) { const a = cut.adds[i * 5] * STRIDE; if (was[a + 6] & FLAG.drip) d[(cut.base + i) * STRIDE + 5] = was[a + 5]; }
  return d;
}

export function* assembleSteps(buf: MeshBuf, spans: Packed['spans'], cuts: readonly InsetCut[], table: Table, lod: number, shadows: boolean): Generator<void, Assembled> {
  const f = yield* copy(buf.f, buf.nv * 10, VERTS * 20, roomFor(buf));
  const c = yield* copy(buf.c, buf.nv * 4, VERTS * 16), idx = yield* copy(buf.idx, buf.ni, VERTS * 8);
  yield;
  const packed = yield* cutSteps({ f, c, idx, spans }, cuts);
  yield;
  yield* inPieces(packed.c.length / 4, VERTS, (a, b) => calibrateStyles({ f: packed.f.subarray(a * 10, b * 10), c: packed.c.subarray(a * 4, b * 4) }, table));
  if (lod >= 2) return { packed };
  handCores(buf, packed);
  yield;
  const ready = yield* readyMesh(packed, lod, shadows);
  yield;
  return { packed, ready, wear: yield* readyWear(buf, packed.clipped) };
}

export function* prepare(buf: MeshBuf, spans: Packed['spans'], cuts: readonly InsetCut[], table: Table, lod: number, shadows: boolean): Generator<void> {
  if (buf.ni < SMALL && !(cuts.length && buf.ni)) return;
  held.set(buf, yield* assembleSteps(buf, spans, cuts, table, lod, shadows));
  yield;
}

export function takeReady(buf: MeshBuf, spans: Packed['spans'], cuts: () => readonly InsetCut[], table: Table): Assembled {
  const a = held.get(buf);
  if (a) { held.delete(buf); return a; }
  const packed = cutPacked({ f: packVertices(buf), c: buf.c.slice(0, buf.nv * 4), idx: buf.idx.slice(0, buf.ni), spans }, cuts());
  calibrateStyles(packed, table);
  handCores(buf, packed);
  return { packed };
}
