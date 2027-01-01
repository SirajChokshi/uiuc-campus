import type { PoolAsk, PoolTell } from './walkin-read-pool.ts';

const scope = self as unknown as Worker;
const line: { id: number; blob: Blob; o: ImageBitmapOptions }[] = [];
let most = 4, running = 0;

function pump() {
  while (running < most && line.length) {
    const { id, blob, o } = line.shift()!;
    running++;
    new Promise<ImageBitmap>((ok) => ok(createImageBitmap(blob, o))).then((img) => scope.postMessage({ id, img } satisfies PoolTell, [img]), () => scope.postMessage({ id } satisfies PoolTell))
      .finally(() => { running--; pump(); });
  }
}

scope.onmessage = ({ data }: MessageEvent<PoolAsk>) => {
  if (data.most !== undefined) most = data.most;
  if (data.drop) for (let i = line.length - 1; i >= 0; i--) if (data.drop.includes(line[i].id)) line.splice(i, 1);
  if (data.jobs) line.push(...data.jobs);
  pump();
};
