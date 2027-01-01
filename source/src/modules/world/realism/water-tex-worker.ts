import { answer, Packer, type Ask } from './water-tex-pack.ts';

const ctx = self as unknown as Worker, packer = new Packer();
ctx.onmessage = async (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data;
  try {
    const out = await answer(packer, ask);
    ctx.postMessage({ id, out }, out && typeof out === 'object' ? [out.A.buffer as ArrayBuffer, out.B.buffer as ArrayBuffer] : []);
  } catch (err) { ctx.postMessage({ id, err: String(err) }); }
};
