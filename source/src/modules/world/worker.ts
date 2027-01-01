import { Builder, drain } from './build-chunk.ts';
import { releaseWorker } from './hillclimb/mem-wheap.ts';
import { packModel, shareInput } from './hillclimb/mem-wpack.ts';
import { weldChunk } from './hillclimb/mem-wgeo-weld.ts';
import { buffersOf } from './infra/build.ts';
import { Model, type WorldInput } from './model.ts';
import { reseat } from './terrainfix/props/baked.ts';

let b: Builder;
const ctx = self as unknown as Worker;
ctx.onmessage = (e: MessageEvent<{ input?: WorldInput; skip?: number[]; off?: number[]; id: number; i: number; j: number; lod: number }>) => {
  const m = e.data;
  if (m.input) { b = new Builder(new Model(m.input), m.skip, m.off); reseat(b.M, m.input.seated); releaseWorker(b); packModel(b.M); shareInput(b.M); ctx.postMessage({ id: -1 }); return; }
  try {
    const d = weldChunk(drain(b.build(m.i, m.j, m.lod))), tr: ArrayBuffer[] = buffersOf(d.infra);
    for (const g of [d.ground, d.solid, d.water, ...Object.values(d.trails ?? {})]) if (g) for (const a of Object.values(g) as { buffer: ArrayBufferLike }[]) tr.push(a.buffer as ArrayBuffer);
    ctx.postMessage({ id: m.id, d }, tr);
  } catch (err) { ctx.postMessage({ id: m.id, err: String((err as Error).stack ?? err) }); }
};
