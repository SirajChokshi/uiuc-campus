import { buildModel } from './build.ts';

const scope = self as unknown as Worker;
scope.onmessage = (e: MessageEvent<number>) => {
  const b = buildModel(e.data);
  scope.postMessage(b, b.parts.flatMap((p) => [p.data.buffer, p.index.buffer]) as ArrayBuffer[]);
};
