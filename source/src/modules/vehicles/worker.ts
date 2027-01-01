import { READABLE } from '../../core/hillclimb/load/stall-canvas.ts';
import type { VehicleKind } from './api.ts';
import { drawn, resume, type Layout } from './decals.ts';
import { buildModel, pack } from './model.ts';
import type { Answer } from './standins.ts';

self.onmessage = (e: MessageEvent<{ kinds: VehicleKind[]; from: Layout }>) => {
  const post = self as unknown as Worker;
  try {
    if (typeof OffscreenCanvas === 'undefined' || !new OffscreenCanvas(1, 1).getContext('2d', READABLE)) throw new Error('no canvas');
    resume(e.data.from);
    const a: Answer = { models: e.data.kinds.map((k) => pack(buildModel(k))), decals: drawn() };
    post.postMessage(a, [...a.models.flatMap((m) => m.lods.flat().flatMap((q) => [q.buf.buffer, q.idx.buffer] as ArrayBuffer[])), ...a.decals.tiles.map((t) => t.pixels.data.buffer as ArrayBuffer)]);
  } catch { post.postMessage(null); }
};
