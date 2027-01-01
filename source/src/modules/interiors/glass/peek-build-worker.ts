import type { Ctx } from '../../../core/types.ts';
import { askBaked } from './peek-baked-source.ts';
import { offerBaked } from './peek-large-away.ts';
import { lapses, type Answer, type BuildJob, type FromBuilder, type Stamped } from './peek-build-away.ts';
import { preparePeekShell, type Built } from './peek-stopgap.ts';
import { Store, buffersOf, keyOf, openShelf } from './peek-store.ts';

const scope = self as unknown as Worker;
const asked = new Map<number, (a: never) => void>();
let next = 0;
const send = (m: FromBuilder, move: Transferable[] = []) => scope.postMessage(m, move);
const ask = <T>(m: (ask: number) => FromBuilder) => new Promise<T>((ok) => { asked.set(++next, ok as (a: never) => void); send(m(next)); });

let deps: Map<string, string> | null = null;
let store: Store | null | undefined;

async function read(path: string) {
  const a = await ask<Answer>((n) => ({ ask: n, path }));
  if (deps) {
    const was = deps.get(path);
    if (a.stamp === undefined || (a.status !== 200 && !(a.status === 404 && a.stamp === '')) || (a.status === 200 && !a.stamp) || (was !== undefined && was !== a.stamp)) deps = null;
    else deps.set(path, a.stamp);
  }
  if (!a.status) throw new Error(`${path}: unreadable`);
  return new Response(a.bytes, { status: a.status });
}

let able: Promise<void> | undefined;
async function probe() {
  const c = new OffscreenCanvas(4, 4), g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillRect(0, 0, 4, 4);
  const img = await createImageBitmap(await c.convertToBlob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: 2, resizeHeight: 2, resizeQuality: 'medium' });
  g.drawImage(img, 0, 0, 2, 2); img.close();
  if (g.getImageData(0, 0, 2, 2).data[3] !== 255) throw new Error('cannot read images');
}

if (typeof createImageBitmap === 'function') {
  const make = createImageBitmap;
  globalThis.createImageBitmap = ((...a: Parameters<typeof createImageBitmap>) => make(...a).catch((err) => { lapses.n++; throw err; })) as typeof createImageBitmap;
}

function shelf() {
  if (store !== undefined) return store;
  try { store = typeof indexedDB !== 'undefined' && typeof CompressionStream !== 'undefined' && crypto.subtle ? new Store(() => openShelf()) : null; } catch { store = null; }
  return store;
}

async function build({ req, assets, ground, keep }: BuildJob) {
  try {
    await (able ??= probe());
    const kept = keep === undefined ? null : shelf();
    const key = kept ? await keyOf([keep || self.location.pathname.split('/').pop(), { ...req, look: undefined }, assets, ground]).catch(() => '') : '';
    if (kept && key) {
      const hit = await kept.find<Built>(key, async (stamps) => (await ask<Stamped>((n) => ({ ask: n, stamps }))).stamps).catch(() => undefined);
      if (hit) { send({ done: hit }, [...buffersOf(hit)]); return; }
    }
    deps = kept && key ? new Map() : null;
    const lapsed = lapses.n;
    const by = new Map(assets.map((e) => [e.id, e])), heights = new Map(ground?.map(([x, z, h]) => [`${x},${z}`, h]));
    const height = (x: number, z: number) => { const h = heights.get(`${x},${z}`); if (h === undefined) throw new Error('no ground height'); return h; };
    const ctx = { config: { capture: true }, services: {}, assets: { get: (id: string) => by.get(id), fetch: read }, geo: ground && { height } } as unknown as Ctx;
    offerBaked(askBaked(scope));
    const b = await preparePeekShell(ctx, { ...req, signal: new AbortController().signal }).finally(() => offerBaked(null));
    const all = b ? [b.faces.v, b.faces.i, b.colors.data, b.lamps.px, b.sky?.px, b.night?.map.px, ...b.signs.flatMap((s) => [s.faces.v, s.faces.i, s.img.px])] : [];
    const used = deps as Map<string, string> | null;
    deps = null;
    if (b && kept && used?.size && lapses.n === lapsed) void kept.keep(key, b, [...used]);
    send({ done: b }, [...new Set(all.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])))]);
  } catch (err) { send({ failed: String(err) }); }
}

scope.onmessage = ({ data }: MessageEvent<BuildJob | Answer | Stamped>) => {
  if ('ask' in data) { asked.get(data.ask)?.(data as never); asked.delete(data.ask); } else if ('req' in data) void build(data);
};
