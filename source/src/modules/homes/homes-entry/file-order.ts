
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';


type Any = any;

export const RANK = { head: 0, middle: 1, geometry: 2, exterior: 3, entry: 4, storey: 5 } as const;
const NEAR = 8;

export interface Entry {
  storeys: string[];
  at: readonly number[];
  extra: { file: string; storey?: string }[];
}

export const resolveFile = (model: string, uri: string) => decodeURIComponent(new URL(uri, `http://x/${model}`).pathname.slice(1));
const linked = (d: Any) => typeof d?.uri === 'string' && !!d.uri && !d.uri.startsWith('data:');
const list = (v: Any): Any[] => (Array.isArray(v) ? v : []);

function textures(o: Any, out: number[], k = '') {
  if (!o || typeof o !== 'object') return;
  if (/Texture$/.test(k) && typeof o.index === 'number') { out.push(o.index); return; }
  for (const j in o) if (j !== 'extras') textures(o[j], out, j);
}
const sourceOf = (t: Any) => t?.extensions?.KHR_texture_basisu?.source ?? t?.extensions?.EXT_texture_webp?.source ?? t?.extensions?.EXT_texture_avif?.source ?? t?.source;

export function namedBy(path: string, g: Any): string[] {
  return [...new Set([...list(g?.buffers), ...list(g?.images)].filter(linked).map((d) => resolveFile(path, d.uri)))];
}

export function fileRanks(path: string, g: Any, e: Entry): Map<string, number> {
  const out = new Map<string, number>([[path, RANK.head]]);
  const put = (f: string, r: number) => { if (r < (out.get(f) ?? Infinity)) out.set(f, r); };
  const shapes = new Map<string, Map<number, number>>();
  const shape = (k: number, r: number) => {
    const v = views[acc[k]?.bufferView], b = buffers[v?.buffer];
    if (!linked(b)) return;
    const f = resolveFile(path, b.uri), m = shapes.get(f) ?? new Map<number, number>();
    m.set(r, (m.get(r) ?? 0) + (v.byteLength ?? 1));
    shapes.set(f, m);
  };
  const nodes = list(g?.nodes), meshes = list(g?.meshes), mats = list(g?.materials), tex = list(g?.textures), images = list(g?.images);
  const views = list(g?.bufferViews), acc = list(g?.accessors), buffers = list(g?.buffers);
  const ofMat = mats.map((m) => {
    const l: number[] = [];
    textures(m, l);
    const colour = sourceOf(tex[m?.pbrMetallicRoughness?.baseColorTexture?.index]);
    return l.map((t) => sourceOf(tex[t])).filter((s) => linked(images[s])).map((s) => ({ f: resolveFile(path, images[s].uri), colour: s === colour }));
  });
  const storey = new Map(e.storeys.map((n, i) => [n, i]));
  const at = new Vector3(e.at[0], e.at[1], e.at[2]), mid = new Vector3(), m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3();
  const walk = (i: number, parent: Matrix4, inside: boolean, floor: number, depth: number) => {
    const n = nodes[i];
    if (!n || depth > 64) return;
    const w = new Matrix4().multiplyMatrices(parent, n.matrix?.length === 16 ? m.fromArray(n.matrix)
      : m.compose(p.fromArray(n.translation ?? [0, 0, 0]), q.fromArray(n.rotation ?? [0, 0, 0, 1]), s.fromArray(n.scale ?? [1, 1, 1])));
    inside ||= n.name === 'interior';
    floor = storey.get(n.name) ?? floor;
    const base = !inside ? RANK.exterior : RANK.storey + floor;
    for (const prim of list(meshes[n.mesh]?.primitives)) {
      const a = acc[prim.attributes?.POSITION];
      let rank = base;
      if (inside && !floor && a?.min && a?.max) {
        let d = 0;
        mid.set(0, 0, 0);
        for (let k = 0; k < 3; k++) mid.setComponent(k, (a.min[k] + a.max[k]) / 2);
        mid.applyMatrix4(w);
        for (let k = 0; k < 3; k += 2) d = Math.hypot(d, Math.max(0, Math.abs(mid.getComponent(k) - at.getComponent(k)) - (a.max[k] - a.min[k]) / 2));
        if (d < NEAR) rank = RANK.entry;
      }
      for (const k of [...Object.values<number>(prim.attributes ?? {}), ...(prim.indices === undefined ? [] : [prim.indices])]) {
        shape(k, rank);
      }
      for (const t of ofMat[prim.material] ?? []) put(t.f, rank + (t.colour ? 0 : 0.5));
    }
    for (const k of Object.values<number>(n.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})) shape(k, base);
    for (const c of list(n.children)) walk(c, w, inside, floor, depth + 1);
  };
  for (const i of list(g?.scenes?.[g?.scene ?? 0]?.nodes)) walk(i, new Matrix4(), false, 0, 0);
  const outside = [...shapes.values()].some((m) => m.has(RANK.exterior));
  for (const b of buffers) {
    if (!linked(b)) continue;
    const f = resolveFile(path, b.uri), m = shapes.get(f) ?? new Map([[RANK.exterior, 1]]), lo = Math.min(...m.keys());

    let own = 0, all = 0;
    for (const [r, n] of m) { all += n; if (Math.max(r, RANK.storey) === Math.max(lo, RANK.storey)) own += n; }
    const later = lo > RANK.exterior && (own >= all * 0.9 || (outside && lo > RANK.storey));
    out.set(f, !later ? RANK.geometry + Math.min(lo, 20) / 100 : lo <= RANK.storey ? lo - 0.1 : RANK.storey + 0.6 + Math.min(lo, 20) / 100);
  }
  for (const x of e.extra) put(x.file, x.storey === undefined ? RANK.geometry + 0.6 : RANK.exterior - 0.2 + (storey.get(x.storey) ?? 0) * 0.01);
  for (const f of namedBy(path, g)) put(f, RANK.storey + e.storeys.length);
  return out;
}

export function storeysFrom(floors: readonly { level: number; node: string }[], level: number) {
  return floors.filter((f) => f.node).slice().sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level) || a.level - b.level).map((f) => f.node);
}

export function inOrder(files: readonly string[], ranks: ReadonlyMap<string, number>): string[] {
  const of = (f: string) => ranks.get(f) ?? Infinity;
  return files.slice().sort((a, b) => (of(a) === of(b) ? 0 : of(a) < of(b) ? -1 : 1));
}
