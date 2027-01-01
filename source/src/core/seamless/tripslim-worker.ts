import type { Stored } from '../prebuilt/format.ts';
import { unpackSlim } from './tripslim-mesh.ts';

const scope = self as unknown as Worker;
scope.onmessage = async ({ data: { id, pieces } }: MessageEvent<{ id: number; pieces: Stored[] }>) => {
  try {
    const out = await unpackSlim(pieces);
    scope.postMessage({ id, out }, [out]);
  } catch (e) { scope.postMessage({ id, error: String((e as Error)?.message ?? e) }); }
};
