import { blankAtlas, buildBody, painter } from '../modules/nature/birds/model.ts';

const scope = self as unknown as Worker;
scope.onmessage = (e: MessageEvent<boolean>) => {
  const fine = e.data, body = buildBody(fine), atlas = blankAtlas(fine ? 256 : 128);
  painter(atlas)();
  scope.postMessage({ body, atlas }, [body.data.buffer, body.index.buffer, ...atlas.levels.map((l) => l.data.buffer)] as ArrayBuffer[]);
};
