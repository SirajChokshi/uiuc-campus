import { unpack } from './decode-mesh.ts';

const scope = self as unknown as Worker;
scope.onmessage = async ({ data: { id, bytes } }: MessageEvent<{ id: number; bytes: ArrayBuffer }>) => {
  try {
    const out = await unpack(new Uint8Array(bytes));
    scope.postMessage({ id, out }, [out]);
  } catch (e) { scope.postMessage({ id, error: String((e as Error)?.message ?? e) }); }
};
