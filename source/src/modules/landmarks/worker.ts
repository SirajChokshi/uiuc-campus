import type { TerrainGrid } from '../../core/data.ts';
import { sampleTerrain } from '../../core/geo.ts';
import type { Request } from './builder.ts';
import { buffers, pack } from './pack.ts';
import { ALL } from './registry.ts';
import { buildModel, place, type Placement } from './site.ts';
import { strays } from './strays.ts';
import { bakeLayer } from './textures.ts';

let terrain: TerrainGrid, scale: [number, number][];
const placed = new Map<number, Placement>();
const post = (m: unknown, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = (e: MessageEvent<Request>) => {
  const r = e.data;
  switch (r.kind) {
    case 'init':
      terrain = r.terrain; scale = r.scale; post({ ready: ALL.length });
      if (r.copy) fetch(self.location.href).then((q) => (q.ok && /script/.test(q.headers.get('content-type') ?? '') ? q.arrayBuffer() : null)).then((script) => { if (script) post({ script }, [script]); }).catch(() => {});
      return;
    case 'bake': { const out = bakeLayer(r.job); post({ out }, [out.a.buffer as ArrayBuffer, out.b.buffer as ArrayBuffer]); return; }
    case 'build':
      try {
        const ground = (x: number, z: number) => sampleTerrain(terrain, x, z);
        let pl = placed.get(r.site);
        if (!pl) {
          const a = r.args!;
          placed.set(r.site, (pl = place(ALL[r.model], a.poly, a.at, a.baseY, a.entrances, ground, a.building, a.props)));
        }
        const out = pack(buildModel(pl, r.lod), scale, pl.origin);
        if (r.lod === 2) out.strays = strays(pl, ground);
        post({ out }, buffers(out));
      } catch (err) { post({ err: String(err) }); }
      return;
    default: { const never: never = r; throw new Error(`unknown request ${never}`); }
  }
};
