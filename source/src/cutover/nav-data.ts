import type { Road, RoadKind, XZ } from '../core/data.ts';
import { Graph, RANK, type Edge } from '../modules/world/graph.ts';
import { walkRouter } from '../modules/world/hillclimb/fzdrive-walk-net.ts';
import type { WalkNet } from '../modules/world/hillclimb/fzdrive-walk-pack.ts';
import type { Router } from '../modules/world/route.ts';
import { Signals, type Controller } from '../modules/world/signals.ts';
import { Line } from '../modules/world/util.ts';
import type { Any } from './api.ts';
import type { Control, NavData } from './nav-serve.ts';

export const NAV_VERSION = 1;
export const CONTROLS: Control[] = ['none', 'stop', 'signal'];
export const CLASSES = ['drive', 'walk', 'rail'] as const;

export interface Columns {
    at: Float64Array;
    edge: Int32Array;
    size: Float64Array;
  pts: Float64Array;
}

export interface Head {
  ids: string[];
  kinds: RoadKind[];
  roads: [string, string | null, string | null, Record<string, string> | 0][];
  alias: [string, number][];
  within: [number, number, number][];
  byRoad: [string, ...number[]][];
  cuts: [number, number, number][];
  signals: { x: number; z: number; nodes: number[]; green: number[]; cycle: number; offset: number; phase: [number, number][]; inner: number[] }[];
  walkRoads: [string, string | null][];
  compSize: number[]; minCost: number;
}

const KINDS: Record<string, Any> = { Float64Array, Int32Array, Uint8Array };

export function pack(head: Head, arrays: Record<string, ArrayBufferView>): Uint8Array {
  const list: [string, string, number, number][] = [];
  let n = 0;
  for (const [k, a] of Object.entries(arrays)) { list.push([k, a.constructor.name, n, a.byteLength]); n += Math.ceil(a.byteLength / 8) * 8; }
  const json = new TextEncoder().encode(JSON.stringify({ v: NAV_VERSION, head, list })), start = Math.ceil((4 + json.length) / 8) * 8;
  const out = new Uint8Array(start + n);
  new DataView(out.buffer).setUint32(0, json.length, true);
  out.set(json, 4);
  for (const [k, , o, l] of list) out.set(new Uint8Array(arrays[k].buffer, arrays[k].byteOffset, l), start + o);
  return out;
}

export function unpack(buf: ArrayBuffer) {
  const len = new DataView(buf).getUint32(0, true), start = Math.ceil((4 + len) / 8) * 8;
  const { v = 1, head, list } = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len)));
  if (v !== NAV_VERSION) throw new Error(`navigation data version ${v}`);
  const arrays: Record<string, Any> = {};
  for (const [k, t, o, l] of list) arrays[k] = new KINDS[t](buf, start + o, l / KINDS[t].BYTES_PER_ELEMENT);
  return { head: head as Head, arrays };
}

export const EDGE = 6, SIZE = 8;
const CURB_W = 0.3;

export function restore({ head: H, arrays: A }: ReturnType<typeof unpack>): NavData {
  const { at, edge: E, size: S, pts: P } = A as Columns;
  const g = new Graph([]), N = at.length / 2, M = H.roads.length, none = {};
  for (let i = 0; i < N; i++) g.nodes.push({ i, id: H.ids[i], x: at[i * 2], z: at[i * 2 + 1], edges: [] });
  for (let i = 0; i < M; i++) {
    const o = i * EDGE, [id, name, sidewalk, tags] = H.roads[i], p: XZ[] = [];
    for (let k = E[o + 2]; k < E[o + EDGE + 2]; k++) p.push([P[k * 2], P[k * 2 + 1]]);
    const kind = H.kinds[E[o + 4]], f = E[o + 5], t = tags || none;
    const road = { id, name: name ?? undefined, kind, sidewalk: sidewalk ?? undefined, tags: t } as unknown as Road;
    const e: Edge = { i, road, kind, cls: CLASSES[E[o + 3]], rank: RANK[kind], a: g.nodes[E[o]], b: g.nodes[E[o + 1]], line: new Line(p), hw: S[i * SIZE], lanes: 0, oneway: !!(f & 1), speed: S[i * SIZE + 1], layer: 0, bridge: false, hidden: false, tags: t };
    g.edges.push(e); e.a.edges.push(e); if (e.b !== e.a) e.b.edges.push(e);
    for (let k = 0; k < p.length - 1; k++) g.segs.add({ e, k }, p[k][0], p[k][1], p[k + 1][0], p[k + 1][1]);
  }
  for (const [id, i] of H.alias) g.byId.set(id, g.nodes[i]);
  for (const [n, e, s] of H.within) g.within.set(g.nodes[n], { e: g.edges[e], s });
  for (const [id, ...l] of H.byRoad) g.byRoad.set(id, l.map((i) => g.edges[i]));
  const sig: Signals = Object.assign(Object.create(Signals.prototype), { g, list: [], byNode: new Map() });
  H.signals.forEach((c, i) => {
    const C: Controller = { i, x: c.x, z: c.z, nodes: new Set(c.nodes.map((n) => g.nodes[n])), green: [...c.green], cycle: c.cycle, offset: c.offset, phase: new Map(c.phase.map(([e, k]) => [g.edges[e], k])), inner: new Set(c.inner.map((e) => g.edges[e])), inferred: false };
    sig.list.push(C);
    for (const n of C.nodes) sig.byNode.set(n, C);
  });
  const net: Any = { compSize: H.compSize, minCost: H.minCost };
  for (const k in A) if (k.startsWith('w.')) net[k.slice(2)] = A[k].slice();
  const walkRoads = H.walkRoads.map(([id, sidewalk]) => ({ id, sidewalk: sidewalk ?? undefined }) as Road), flags = new Uint8Array(M), more = new Float64Array(M * 6);
  for (let i = 0; i < M; i++) { flags[i] = E[i * EDGE + 5] >> 1; for (let k = 0; k < 6; k++) more[i * 6 + k] = S[i * SIZE + 2 + k]; }
  return {
    g, sig,
    cuts: new Map(H.cuts.map(([e, a, b]) => [g.edges[e], [a, b]])),
    end: (e, k) => ({ kind: CONTROLS[(flags[e] >> (2 * k)) & 3], stopDistance: more[e * 6 + k] }),
    walk: (hw, e, k) => { const o = e * 6 + 2 + k * 2; return more[o + 1] ? hw + CURB_W + more[o] + more[o + 1] / 2 : NaN; },
    walker: (): Router => walkRouter(net as WalkNet, walkRoads),
  };
}

export async function unzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf);
  return b[0] === 0x1f && b[1] === 0x8b ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
}
