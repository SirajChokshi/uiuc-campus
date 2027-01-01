

import { type Physics, type RAPIER, type Tag } from '../../../core/physics.ts';
import { readShape, type Shape, type Soup } from '../shape.ts';

type Read = (path: string) => Promise<ArrayBuffer>;
interface GNode { name?: string; mesh?: number; children?: number[] }
interface Doc { scene?: number; scenes?: { nodes?: number[] }[]; nodes?: GNode[] }

export const isHedge = (name = '') => /^(collider_)?(hedge|shrub)/i.test(name);

const planted = new WeakMap<Soup, Set<string>>();
const key = (idx: ArrayLike<number>, t: number) => `${idx[t]},${idx[t + 1]},${idx[t + 2]}`;

const GLB = 0x46546c67, JSON_CHUNK = 0x4e4f534a;

function parse(data: ArrayBuffer): { doc: Doc; rest: Uint8Array | null } | null {
  const head = new DataView(data), glb = data.byteLength >= 20 && head.getUint32(0, true) === GLB;
  const len = glb ? head.getUint32(12, true) : data.byteLength;
  const text = new TextDecoder().decode(glb ? new Uint8Array(data, 20, len) : data);
  if (!/hedge|shrub/i.test(text)) return null;
  return { doc: JSON.parse(text), rest: glb ? new Uint8Array(data, 20 + len) : null };
}

function write(doc: Doc, rest: Uint8Array | null): ArrayBuffer {
  const json = new TextEncoder().encode(JSON.stringify(doc));
  if (!rest) return json.buffer as ArrayBuffer;
  const len = Math.ceil(json.length / 4) * 4, out = new Uint8Array(20 + len + rest.length), head = new DataView(out.buffer);
  head.setUint32(0, GLB, true); head.setUint32(4, 2, true); head.setUint32(8, out.length, true);
  head.setUint32(12, len, true); head.setUint32(16, JSON_CHUNK, true);
  out.fill(0x20, 20, 20 + len); out.set(json, 20); out.set(rest, 20 + len);
  return out.buffer;
}

export async function readCollider(file: string, read: Read): Promise<Shape | null> {
  const data = await read(file), shape = await readShape(file, (p) => (p === file ? Promise.resolve(data) : read(p)), 'solid');
  const found = shape?.idx.length ? parse(data) : null;
  if (!shape || !found) return shape;
  const { doc, rest } = found;
  const half = (keep: boolean) => {
    const d: Doc = structuredClone(doc), nodes = d.nodes ?? [];
    const mark = (i: number, under: boolean) => {
      const n = nodes[i];
      if (!n) return;
      under ||= isHedge(n.name);
      if (under !== keep) delete n.mesh;
      for (const c of n.children ?? []) mark(c, under);
    };
    for (const i of d.scenes?.[d.scene ?? 0]?.nodes ?? []) mark(i, false);
    const only = write(d, rest);
    return readShape(file, (p) => (p === file ? Promise.resolve(only) : read(p)), 'solid');
  };
  const soft = await half(true), hard = soft?.idx.length ? await half(false) : null;
  if (!soft || !hard) return shape;

  const same = (s: Soup, a: number, t: number) => {
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) if (s.pos[s.idx[a + k] * 3 + c] !== shape.pos[shape.idx[t + k] * 3 + c]) return false;
    return true;
  };
  const keys = new Set<string>();
  let a = 0, b = 0;
  for (let t = 0; t < shape.idx.length; t += 3) {
    if (b < hard.idx.length && same(hard, b, t)) b += 3;
    else if (a < soft.idx.length && same(soft, a, t)) { keys.add(key(shape.idx, t)); a += 3; }
    else return shape;
  }
  planted.set(shape, keys);
  return shape;
}

function part(s: Soup, take: (t: number) => boolean): Soup {
  const map = new Int32Array(s.pos.length / 3).fill(-1), idx: number[] = [], pos: number[] = [];
  for (let t = 0; t < s.idx.length; t += 3) {
    if (!take(t)) continue;
    for (let k = t; k < t + 3; k++) {
      const v = s.idx[k];
      if (map[v] < 0) { map[v] = pos.length / 3; pos.push(s.pos[v * 3], s.pos[v * 3 + 1], s.pos[v * 3 + 2]); }
      idx.push(map[v]);
    }
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}

const tied = new WeakMap<Physics, Map<number, RAPIER.Collider>>();

function tie(ph: Physics, host: RAPIER.Collider, hedge: RAPIER.Collider) {
  const enable = host.setEnabled.bind(host);
  host.setEnabled = (on) => { enable(on); if (hedge.isValid()) hedge.setEnabled(on); };
  let all = tied.get(ph);
  if (!all) {
    const mine = (all = new Map<number, RAPIER.Collider>());
    tied.set(ph, mine);
    const remove = ph.remove.bind(ph);
    ph.remove = (c) => {
      const h = mine.get(c.handle);
      if (h) { mine.delete(c.handle); remove(h); }
      remove(c);
    };
  }
  all.set(host.handle, hedge);
}

export function addCollider(ph: Physics, authored: Soup | null, world: Soup, tag: Tag): RAPIER.Collider {
  const keys = authored && planted.get(authored);
  if (!keys) return ph.addTrimesh(world.pos, world.idx, tag);
  const soft = (t: number) => keys.has(key(world.idx, t));
  const hard = part(world, (t) => !soft(t)), hedge = part(world, soft);
  if (!hard.idx.length || !hedge.idx.length) return ph.addTrimesh(world.pos, world.idx, tag);
  const host = ph.addTrimesh(hard.pos, hard.idx, tag);
  try { tie(ph, host, ph.addTrimesh(hedge.pos, hedge.idx, { kind: 'hedge', ...(tag.id && { id: tag.id }) })); }
  catch (err) { ph.remove(host); throw err; }
  return host;
}
