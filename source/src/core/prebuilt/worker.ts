import { buffersIn, decodeCell } from './cells.ts';
import type { Stored } from './format.ts';
import { unpack } from './unpack.ts';

const scope = self as unknown as Worker;
scope.onmessage = async ({ data }: MessageEvent<Stored & { id: number; tree?: boolean }>) => {
  try {
    const out = await unpack(data);
    if (data.tree) { const tree = decodeCell(out); scope.postMessage({ id: data.id, out: tree }, [...buffersIn(tree)]); }
    else scope.postMessage({ id: data.id, out }, [out]);
  } catch (e) { scope.postMessage({ id: data.id, error: String((e as Error)?.message ?? e) }); }
};
