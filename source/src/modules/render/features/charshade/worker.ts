import { prepare, type Piece } from './dress.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = ({ data: { id, pieces, head } }: MessageEvent<{ id: number; pieces: Piece[]; head: { x: number; y: number; z: number } }>) => {
  const out = prepare(pieces, head);
  ctx.postMessage({ id, out }, out.map((o) => o.D.buffer as ArrayBuffer));
};
