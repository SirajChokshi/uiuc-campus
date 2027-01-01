import { texels } from './spray-texels.ts';

const self_ = self as unknown as Worker;
self_.onmessage = (e: MessageEvent<number>) => {
  const t = texels(e.data);
  self_.postMessage(t, Object.values(t).flatMap((c) => c.levels.map((l: Uint8Array) => l.buffer as ArrayBuffer)));
};
