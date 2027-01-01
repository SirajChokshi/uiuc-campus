import type { PoolAsk, PoolTell } from './tripload-decode.ts';

const ctx = self as unknown as Worker;
const line: NonNullable<PoolAsk['jobs']> = [];
let most = 4, busy = 0;

function next() {
  while (busy < most && line.length) {
    const { id, blob, o } = line.shift()!;
    busy++;
    createImageBitmap(blob, o).then(
      (img) => ctx.postMessage({ id, img } satisfies PoolTell, [img]),
      () => ctx.postMessage({ id } satisfies PoolTell),
    ).finally(() => { busy--; next(); });
  }
}

ctx.onmessage = ({ data }: MessageEvent<PoolAsk>) => {
  if (data.most) { most = data.most; ctx.postMessage({ id: 0, up: true } satisfies PoolTell); }
  if (data.jobs) { if (data.first) line.unshift(...data.jobs); else line.push(...data.jobs); }
  next();
};
