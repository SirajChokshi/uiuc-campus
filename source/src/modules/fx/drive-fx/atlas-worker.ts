import { makeAtlas } from '../atlas.ts';

const scope = self as unknown as Worker;
scope.onmessage = (e: MessageEvent<number>) => {
  const atlas = makeAtlas(e.data);
  scope.postMessage(atlas, [atlas.data.buffer]);
};
