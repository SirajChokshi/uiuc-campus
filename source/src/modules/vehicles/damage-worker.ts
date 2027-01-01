import { unpackSheets } from './damage-unpack.ts';

self.onmessage = (e: MessageEvent<{ file: Blob; size: number; blocks: boolean }>) => {
  const post = self as unknown as Worker;
  unpackSheets(e.data.file, e.data.size, e.data.blocks).then((d) => post.postMessage(d, d.map((l) => l.data.buffer)), () => post.postMessage(null));
};
