import { petalRef } from '../climb/shrub-b/index.ts';
import { settleSets } from '../exterior/planting-grow.ts';
import { settleBroad } from './seams-plants-broad.ts';
import { bakeAtlas, type Order } from './planting-bake.ts';

const scope = self as unknown as Worker;
scope.onmessage = async (e: MessageEvent<Order>) => {
  try {
    const [r, move] = await bakeAtlas(e.data);
    for (const m of r.models) m.ref *= petalRef(m.kind);
    settleSets(r.models);
    settleBroad(r.models);
    scope.postMessage({ r }, move);
  } catch (err) { scope.postMessage({ err: String(err) }); }
};
