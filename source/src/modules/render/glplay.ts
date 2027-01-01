import { cut } from '../../cutover/api.ts';
import type { Host } from './features.ts';
import { INDOOR_ORDER, loadFeatures, loadIndoorFeatures } from './load-features.ts';
import { cullLikeGame } from './slim.ts';
import type { N } from './tsl.ts';



export function loadGlFeatures(h: Host): ReturnType<typeof loadFeatures> {
  const { ctx } = h, q = ctx.config.params;
  if (cut.ctx !== ctx || h.webgpu) return loadFeatures(h);
  const pipe: N = (ctx.renderer as N).drawingPipeline;
  if (pipe && !pipe.gllight) { cullLikeGame(ctx.renderer, ctx.scene); pipe.gllight = true; }
  const spec = (q.get('fx') ?? '').split(',');
  if (q.get('inlight') === 'off' || spec[0]?.startsWith('only:') || (q.get('cutkeep') ?? '').split(',').includes('render')) return loadFeatures(h);
  const base = loadFeatures(h), more = loadIndoorFeatures(h, (n) => !base.names.includes(n));
  const all = [...base.names.map((n, i) => [n, base.features[i]] as const), ...more.names.map((n, i) => [n, more.features[i]] as const)]
    .sort((a, b) => (INDOOR_ORDER[a[0]] ?? 0) - (INDOOR_ORDER[b[0]] ?? 0));
  const out = { features: all.map((x) => x[1]), names: all.map((x) => x[0]), needs: new Set([...base.needs, ...more.needs]) };
  (cut.notes as N).glfx = out.names;
  return out;
}
