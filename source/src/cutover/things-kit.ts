import type { Ctx } from '../core/types.ts';
import { baked, cut, type Any } from './api.ts';
import { unpack } from './things-codec.ts';
import { gunzipNow, prompt, promptIn } from './glplay-prompt.ts';
import { Detail, type Cell } from './things-detail.ts';

export interface ThingsData {
  detail?: Detail;
  buildings?: Any;
  nature?: Any;
  heroes?: Any;
  landmarks?: Any;
  signage?: Any;
  streetlife?: Any;
  dressing?: Any;
  materials?: Any;
}

const NEAR = 400;

let loading: Promise<ThingsData> | undefined;

const inflate = async (b: Uint8Array) => prompt.on ? unpack(gunzipNow(b)) : unpack(new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
const SOURCES = ['data', 'survey', 'inferred'];

export async function readPack(buf: ArrayBuffer, get: ConstructorParameters<typeof Detail>[4]): Promise<ThingsData> {
  const all = new Uint8Array(buf), n = new DataView(buf).getUint32(0, true);
  const index = JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))), base = 4 + n;
  if (index.v !== 3) throw new Error(`things data version ${index.v}`);
  const [w, cells] = await Promise.all([inflate(all.subarray(base, base + index.world)), inflate(all.subarray(base + index.world, base + index.world + index.boot))]);
  const B = w.buildings, L = w.landmarks, H = w.heroes;
  const trees: Any[] = [], beds = new Map<string, Any[]>(), street: Any[] = [];
  for (const c of cells) {
    const kinds = c.kinds.map(([species, name, e]: Any[]) => ({ species, name, evergreen: !!e }));
    c.trees.n.forEach(([x, y, z, k, height, radius, trunk, src]: number[], i: number) => trees.push({ id: c.trees.id[i], x, y, z, ...kinds[k], height, radius, trunk, source: SOURCES[src] }));
    for (const [id, l] of c.beds) beds.set(id, l.map(([x, z, yaw, sx, sy, sz]: number[]) => ({ kind: 'hedge', x, z, yaw, sx, sy, sz })));
    const s = c.street;
    s.n.forEach(([x, y, z, yaw, radius]: number[], i: number) => street.push({ kind: s.kind[i], x, y, z, yaw, radius, ...(s.host[i] && { host: s.host[i] }), ...(s.model[i] && { model: s.model[i] }) }));
  }
  const names: Any = {}, buildings: Any = {}, origin: Any = {};
  for (const [k, key, ids, o] of L.names) { names[k] = key; buildings[k] = ids; if (o) origin[k] = o; }
  return {
    detail: new Detail(index.cell, index.cells, cells, index.detail, get),
    buildings: { ...B, entrances: Object.fromEntries(B.entrances), drives: Object.fromEntries(B.drives) },
    nature: { ...w.nature, trees, beds },
    heroes: { ...H, by: Object.fromEntries(H.by) },
    landmarks: { list: L.list, names, buildings, origin, raised: L.raised.n.map(([x, z, yaw, y]: number[], i: number) => ({ x, z, yaw, y, tag: L.raised.tag[i] })) },
    signage: w.signage,
    streetlife: { items: street },
    dressing: w.dressing,
    materials: { info: Object.fromEntries(w.materials.info) },
  };
}

export function madeOf(D: Detail | undefined, c: Cell): Any {
  const b = D?.body(c);
  if (!b) return undefined;
  if (c.made) return c.made;
  const d = b.dressing, l = b.loose, k = b.clutter;
  return (c.made = {
    recs: b.buildings,
    shrubs: new Grid<Any>(b.shrubs.map(([x, y, z, r, h]: number[]) => ({ x, y, z, r, h })), 8),
    dressing: d.n.map(([x, y, z, r, solid]: number[], i: number) => ({ zone: d.zone[i], kind: d.kind[i], x, y, z, r, solid: !!solid })),
    loose: l.n.map(([x, y, z, yaw, hx, hy, hz, ox, oz]: number[], i: number) => ({ key: l.key[i], origin: [ox, y, oz], type: l.type[i], material: l.material[i] || undefined, id: l.id[i], x, y, z, yaw, half: [hx, hy, hz], colliders: l.cols[i] })),
    clutter: k.n.map(([x, y, z, yaw, w, h, d]: number[], i: number) => ({ key: k.key[i], kind: k.kind[i], x, y, z, yaw, w, h, d })),
  });
}

export const warmNear = (D: Detail, x: number, z: number) => void D.warm(x, z, 120, inflate);

export function thingsData(ctx: Ctx): Promise<ThingsData> {
  const t0 = performance.now();
  return (loading ??= (async () => {
    promptIn(ctx);
    const buf = await (await baked(ctx, 'things/things.pak')).arrayBuffer();
    const d = await readPack(buf, async (from, to) => {
      const r = await fetch(ctx.asset('cutover/things/detail.pak'), { headers: { Range: `bytes=${from}-${to - 1}` } });
      if (!r.ok) throw new Error(`cutover/things/detail.pak: ${r.status}`);
      return { buf: await r.arrayBuffer(), whole: r.status !== 206 };
    });
    const D = d.detail!, back = ctx.state?.position, at = ctx.config.params.get('at')?.split(',').map(Number), [x, z] = at && Number.isFinite(at[0] + at[1]) ? at : back ? [back.x, back.z] : ctx.data.manifest.spawn.at;
    await D.load(x, z, prompt.on ? Infinity : NEAR);
    ctx.chunks.alongside.push(async (sx, sz) => { await D.load(sx, sz, NEAR); await D.warm(sx, sz, 100, inflate, 8); });
    ctx.events.on('game:ready', () => void D.fill(x, z));
    cut.notes.things = { loaded: true, bytes: buf.byteLength + D.stats.fetched, cells: D.cells.length, loadMs: Math.round(performance.now() - t0), setupMs: 0, detail: D.stats };
    return d;
  })().catch((e) => {
    cut.notes.things = { loaded: false, why: String(e?.message ?? e) };
    return {};
  }));
}

export function miss(key: string) {
  const m = (cut.notes.missing ??= {});
  m[key] = (m[key] ?? 0) + 1;
}

export const stub = <T>(key: string, v: T) => (..._a: Any[]): T => { miss(key); return v; };
export const none = (key: string) => (..._a: Any[]): Any[] => { miss(key); return []; };
export const noop = () => {};

export class Grid<T extends { x: number; z: number }> {
  private cells = new Map<number, T[]>();
  private size: number;
  constructor(list: Iterable<T>, size = 16) {
    this.size = size;
    for (const p of list) {
      const k = this.key(Math.floor(p.x / size), Math.floor(p.z / size)), c = this.cells.get(k);
      if (c) c.push(p); else this.cells.set(k, [p]);
    }
  }
  private key(i: number, j: number) { return (i + 32768) * 65536 + (j + 32768); }
  each(x: number, z: number, r: number, f: (p: T) => void) {
    const s = this.size, i1 = Math.floor((x + r) / s), j1 = Math.floor((z + r) / s);
    for (let i = Math.floor((x - r) / s); i <= i1; i++) for (let j = Math.floor((z - r) / s); j <= j1; j++) {
      const c = this.cells.get(this.key(i, j));
      if (c) for (let n = 0; n < c.length; n++) f(c[n]);
    }
  }
  near(x: number, z: number, r: number): T[] {
    const out: T[] = [];
    this.each(x, z, r, (p) => { if ((p.x - x) ** 2 + (p.z - z) ** 2 <= r * r) out.push(p); });
    return out;
  }
}
